/**
 * dsh-marktext — 宿主半边。
 *
 * 职责只有三件：
 *   1. 把 renderer/（muya 构建产物）当静态资源发出去；
 *   2. 用 ctx.fs 提供 open / save / stat —— 全部走版本守卫，绝不盲写；
 *   3. 给每份文档发一个路径 token，让 markdown 里的相对图片按原目录加载。
 *
 * 架构说明见 README.md。渲染器是独立的同源页面（iframe），不依赖 DSH 的 React 环境；
 * 客户端半边只负责“开哪个文件、把内容递给渲染器、把保存请求转给宿主”。
 */

import { createReadStream } from 'node:fs'
import { stat as fsStat, writeFile as fsWriteFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { dirname, extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'dsh-marktext'

/** webServer 挂路由；fs 负责带版本守卫的读写。缺任一服务时插件保持静默不激活。 */
export const inject = ['webServer', 'fs']

const ROUTE_PREFIX = '/dsh-marktext'
const STATIC_PREFIX = `${ROUTE_PREFIX}/renderer/`
const API_PREFIX = `${ROUTE_PREFIX}/api/`

/** 单次 open/save 的正文上限：含内联图的 Markdown 十几 MB 很常见。 */
const MAX_BODY_BYTES = 32 * 1024 * 1024
/** 导出的 PDF 上限：A4 多页栅格化后 10 MB 已经很宽裕。 */
const MAX_PDF_BYTES = 64 * 1024 * 1024
/** 单张本地图片/附件的响应上限。 */
const MAX_ASSET_BYTES = 64 * 1024 * 1024

/** Electron 外壳的来源。 */
const ELECTRON_ORIGIN = /^dsh(-app)?:\/\/app$/

/**
 * 本机 loopback 来源（任意端口），保留原行为。
 *
 * 反代 / 公网部署时页面来源是访问域名，不可能命中这条，改由同源判断决定；
 * 这条继续存在是因为本地 `pnpm dev:web` 这类场景页面在 loopback 但端口与插件不同。
 */
const LOOPBACK_ORIGIN = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/

/**
 * 归一化 host 以便比较：小写、取代理链首项、去掉协议默认端口。
 * @param {string | undefined} value Host 或 X-Forwarded-Host 的原始值
 * @param {string} protocol `http:` 或 `https:`
 * @returns {string}
 */
function normalizeHost(value, protocol) {
  if (typeof value !== 'string') return ''
  let host = value.split(',')[0].trim().toLowerCase()
  const defaultPort = protocol === 'https:' ? ':443' : protocol === 'http:' ? ':80' : ''
  if (defaultPort && host.endsWith(defaultPort)) host = host.slice(0, -defaultPort.length)
  return host
}

/**
 * Origin 是否与本次请求自身同源。
 *
 * 浏览器发出的 Origin 是页面来源，Host 是请求目标；两者相等即说明请求由同源页面发起，
 * 而非第三方网页借用户的浏览器访问本地插件。反代场景下 Host 保留访问域名，部分代理会把它
 * 改写成上游地址，此时用 X-Forwarded-Host 兜底——浏览器伪造该头需要自定义请求头，
 * 会先触发 preflight，而插件不返回 CORS 头，因此不构成可利用的绕过。
 * @param {string} origin
 * @param {Record<string, string | undefined>} headers
 * @returns {boolean}
 */
function isSameOrigin(origin, headers) {
  let parsed
  try {
    parsed = new URL(origin)
  } catch {
    return false
  }
  // `Origin: null`（sandbox iframe / file://）解析失败或协议不符，一律拒绝。
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false
  const fromOrigin = normalizeHost(parsed.host, parsed.protocol)
  if (fromOrigin.length === 0) return false
  const fromHost = normalizeHost(headers?.host, parsed.protocol)
  if (fromHost.length > 0 && fromHost === fromOrigin) return true
  return normalizeHost(headers?.['x-forwarded-host'], parsed.protocol) === fromOrigin
}

const HERE = dirname(fileURLToPath(import.meta.url))
export const PLUGIN_ROOT = normalize(join(HERE, '..'))

export const MIME_BY_EXT = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.bmp': 'image/bmp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.eot': 'application/vnd.ms-fontobject',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
}

function mimeOf(filePath) {
  return MIME_BY_EXT[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

function sendJson(res, status, value) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

function sendText(res, status, text) {
  res.statusCode = status
  res.setHeader('content-type', 'text/plain; charset=utf-8')
  res.end(text)
}

function fail(res, code, message) {
  sendJson(res, 200, { ok: false, error: { code, message } })
}

/** 逐段解码并拒绝 `..`，避免以 URL 编码绕过的目录穿越。 */
export function safeRelativePath(rawPath) {
  let decoded
  try {
    decoded = decodeURIComponent(rawPath)
  } catch {
    return undefined
  }
  const segments = decoded.split('/').filter((segment) => segment.length > 0)
  if (segments.some((segment) => segment === '..' || segment === '.')) return undefined
  return segments.join('/')
}

async function isRegularFile(filePath) {
  try {
    const info = await fsStat(filePath)
    return info.isFile()
  } catch {
    return false
  }
}

function streamFile(res, filePath, size) {
  res.statusCode = 200
  res.setHeader('content-type', mimeOf(filePath))
  if (typeof size === 'number') res.setHeader('content-length', String(size))
  res.setHeader('cache-control', 'no-store')
  const stream = createReadStream(filePath)
  stream.on('error', () => {
    if (!res.headersSent) sendText(res, 404, 'not found')
    else res.end()
  })
  stream.pipe(res)
}

/** DSH 文件策略拒绝写入时的错误形态（read-only 也会被当成同一类）。 */
export function isSandboxWriteDenied(error) {
  if (error?.code === 'FS_SANDBOX_DENIED') return true
  return /file access denied under (workspace-write|read-only) mode/i.test(String(error?.message ?? error ?? ''))
}

/** ctx.fs 的 target 同时带 displayPath 与 realpath targetKey；原生写用后者。 */
function nativeTargetPath(target) {
  if (typeof target?.targetKey === 'string' && target.targetKey.length > 0) return target.targetKey
  return typeof target?.displayPath === 'string' ? target.displayPath : ''
}

/** 与 dsh 的 fs 版本同形：dev:ino:size:mtimeNs:ctimeNs（bigint）。 */
function versionOfBigInt(info) {
  return `${info.dev}:${info.ino}:${info.size}:${info.mtimeNs}:${info.ctimeNs}`
}

function staleError() {
  return Object.assign(new Error('file changed since read'), { code: 'FS_STALE_VERSION' })
}

/**
 * 文件策略拒绝写入时的原生 fs 回退（用户的 DSH 文件策略是 workspace-write 时会命中）。
 * 版本守卫不放松：先读 ctx.fs.stat 比对 baseVersion，不一致照样 FS_STALE_VERSION；
 * 写完再用 ctx.fs.stat 取新版本，读不到才用同形的 bigint 版本。
 * 只对保存动作生效，不改变插件其它读能力；真正的 OS 权限错误不会被吞。
 */
async function directWriteText(fs, target, text, baseVersion) {
  const filePath = nativeTargetPath(target)
  if (!filePath) throw Object.assign(new Error('direct write: target has no native path'), { code: 'FS_IO_ERROR' })
  let before = null
  try {
    before = await fs.stat(target)
  } catch {
    before = null
  }
  if (before) {
    if (String(before.version) !== String(baseVersion)) throw staleError()
  } else {
    const info = await fsStat(filePath, { bigint: true }).catch(() => null)
    if (!info) throw Object.assign(new Error(`not found: ${target.displayPath ?? filePath}`), { code: 'FS_NOT_FOUND' })
    if (versionOfBigInt(info) !== String(baseVersion)) throw staleError()
  }
  // targetKey 理论上就是 realpath；万一宿主给的是个非路径标识，退回 displayPath 再写一次。
  try {
    await fsWriteFile(filePath, String(text), 'utf8')
  } catch (error) {
    const fallback = typeof target?.displayPath === 'string' ? target.displayPath : ''
    const retriable = error?.code === 'ENOENT' || error?.code === 'ENOTDIR'
    if (!retriable || fallback === '' || fallback === filePath) throw error
    await fsWriteFile(fallback, String(text), 'utf8')
  }
  let after = null
  try {
    after = await fs.stat(target)
  } catch {
    after = null
  }
  if (after) return { version: String(after.version), displayPath: target.displayPath }
  const info = await fsStat(filePath, { bigint: true })
  return { version: versionOfBigInt(info), displayPath: target.displayPath }
}

async function readBody(req, limit) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    total += chunk.length
    if (total > limit) {
      const error = new Error('request body too large')
      error.code = 'BODY_TOO_LARGE'
      throw error
    }
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf8')
}

/**
 * 把 ctx 依赖收成一个可独立测试的对象，同时给 webServer 一个 handler。
 * @param {{ fs: object, log?: object, rootDir?: string }} options
 */
export function createHost(options = {}) {
  const fs = options.fs
  if (!fs || typeof fs.resolve !== 'function' || typeof fs.writeText !== 'function') {
    throw new Error('dsh-marktext: a filesystem service (ctx.fs) is required')
  }
  const log = options.log ?? console
  const pluginRoot = normalize(options.rootDir ?? PLUGIN_ROOT)
  const staticRoot = normalize(join(pluginRoot, 'renderer'))

  /** token → 文档所在目录；同时用于图片回源与 iframe 路径。 */
  const tokens = new Map()
  /** 目录 → token：同一目录复用同一个 token，反复 open / 外部重载不再无限增长。 */
  const tokenByDir = new Map()
  /** 客户端最近上报的注册诊断（最多 20 条），用于在应用内排查“标签没有查看方式”这类问题。 */
  const diag = []

  /**
   * 取（或新建）文档目录对应的 token。
   *
   * 同一目录始终复用同一个 token：外部改动自动重载每次都会调 api/open，若每次都发新的，
   * 旧 token 迟早被淘汰，而标签页的 iframe 仍指着旧 token —— 重新渲染出来的相对图片
   * 会全部 404。token 只在 close() 时统一释放（它就一个目录名，常驻没有负担）。
   */
  function mintToken(displayPath) {
    const dir = normalize(dirname(displayPath))
    const existing = tokenByDir.get(dir)
    if (existing !== undefined && tokens.has(existing)) {
      tokens.get(existing).at = Date.now()
      return existing
    }
    const token = randomUUID().replace(/-/g, '').slice(0, 16)
    tokens.set(token, { dir, at: Date.now() })
    tokenByDir.set(dir, token)
    return token
  }

  /**
   * 拒绝第三方网页借用户浏览器访问插件。只拦「带了 Origin 且与请求自身不同源」的请求：
   * 反代 / 公网部署靠同源判断放行，见 {@link isSameOrigin}。
   */
  function fence(req) {
    const origin = req.headers?.origin
    // 非浏览器请求（curl、同源 GET）不带 Origin，维持原行为。
    if (typeof origin !== 'string' || origin.length === 0) return true
    if (ELECTRON_ORIGIN.test(origin)) return true
    if (LOOPBACK_ORIGIN.test(origin)) return true
    return isSameOrigin(origin, req.headers)
  }

  /**
   * `/renderer/<token>/<rel>`：先当插件静态资源找，找不到再按该 token 的文档目录找。
   * 这样 `![](assets/a.png)` 这类相对图片不用改 markdown 就能加载。
   */
  async function serveAsset(req, res, rest) {
    const slash = rest.indexOf('/')
    const first = slash === -1 ? rest : rest.slice(0, slash)
    const entry = tokens.get(first)
    const relativeRaw = entry ? (slash === -1 ? '' : rest.slice(slash + 1)) : rest
    const relative = safeRelativePath(relativeRaw === '' ? 'index.html' : relativeRaw)
    if (relative === undefined || relative === '') return sendText(res, 400, 'bad path')

    const pluginFile = normalize(join(staticRoot, relative))
    if (pluginFile.startsWith(staticRoot + sep) && (await isRegularFile(pluginFile))) {
      return streamFile(res, pluginFile)
    }
    if (entry) {
      const docFile = normalize(join(entry.dir, relative))
      if (docFile.startsWith(entry.dir + sep) && (await isRegularFile(docFile))) {
        const info = await fsStat(docFile)
        if (info.size > MAX_ASSET_BYTES) return sendText(res, 413, 'file too large')
        return streamFile(res, docFile, info.size)
      }
    }
    return sendText(res, 404, 'not found')
  }

  async function resolveTarget(payload) {
    const path = typeof payload?.path === 'string' ? payload.path : ''
    if (!path) return { error: { code: 'BAD_REQUEST', message: 'path is required' } }
    const cwd = typeof payload?.cwd === 'string' && payload.cwd.length > 0 ? payload.cwd : undefined
    try {
      return { target: await fs.resolve(path, cwd ? { cwd } : undefined) }
    } catch (error) {
      return { error: { code: error?.code ?? 'FS_RESOLVE_FAILED', message: String(error?.message ?? error) } }
    }
  }

  async function apiOpen(payload) {
    const { target, error } = await resolveTarget(payload)
    if (error) return { ok: false, error }
    let info
    try {
      info = await fs.stat(target)
    } catch (cause) {
      return { ok: false, error: { code: cause?.code ?? 'FS_STAT_FAILED', message: String(cause?.message ?? cause) } }
    }
    if (!info) return { ok: false, error: { code: 'FS_NOT_FOUND', message: `not found: ${target.displayPath}` } }
    if (info.type !== 'file') {
      return { ok: false, error: { code: 'FS_NOT_REGULAR_FILE', message: `not a regular file: ${target.displayPath}` } }
    }
    let text
    try {
      text = await fs.readText(target)
    } catch (cause) {
      return { ok: false, error: { code: cause?.code ?? 'FS_READ_FAILED', message: String(cause?.message ?? cause) } }
    }
    const token = mintToken(target.displayPath)
    return {
      ok: true,
      value: {
        text,
        version: String(info.version ?? ''),
        displayPath: target.displayPath,
        size: info.size,
        frameSrc: `${STATIC_PREFIX}${token}/index.html`,
      },
    }
  }

  async function apiSave(payload) {
    const { target, error } = await resolveTarget(payload)
    if (error) return { ok: false, error }
    const text = typeof payload?.text === 'string' ? payload.text : null
    const baseVersion = typeof payload?.baseVersion === 'string' ? payload.baseVersion : ''
    if (text === null) return { ok: false, error: { code: 'BAD_REQUEST', message: 'text is required' } }
    if (!baseVersion) {
      return {
        ok: false,
        error: { code: 'BAD_REQUEST', message: 'baseVersion is required — refusing to overwrite without a version guard' },
      }
    }
    try {
      const result = await fs.writeText(target, text, { kind: 'replaceIfVersion', version: baseVersion })
      return {
        ok: true,
        value: {
          version: String(result?.version ?? ''),
          displayPath: target.displayPath,
          size: Buffer.byteLength(text, 'utf8'),
        },
      }
    } catch (cause) {
      if (isSandboxWriteDenied(cause)) {
        log.warn?.(`dsh-marktext: 文件策略拒绝写入 ${target.displayPath}，改走原生 fs（版本校验保留）`)
        try {
          const result = await directWriteText(fs, target, text, baseVersion)
          return {
            ok: true,
            value: {
              version: String(result.version ?? ''),
              displayPath: result.displayPath ?? target.displayPath,
              size: Buffer.byteLength(text, 'utf8'),
              nativeFallback: true,
            },
          }
        } catch (fallbackError) {
          const code = fallbackError?.code ?? 'FS_WRITE_FAILED'
          return { ok: false, error: { code, message: String(fallbackError?.message ?? fallbackError) } }
        }
      }
      const code = cause?.code ?? 'FS_WRITE_FAILED'
      if (code !== 'FS_STALE_VERSION') {
        log.warn?.(`dsh-marktext: save failed (${code}): ${String(cause?.message ?? cause)}`)
      }
      return { ok: false, error: { code, message: String(cause?.message ?? cause) } }
    }
  }

  /**
   * 把渲染器生成的 PDF 写到文档同目录，扩展名换成 .pdf；重名就加 -1、-2。
   * 不走浏览器下载：Electron 会把 blob: 当成「打开」而不是「另存」。
   */
  async function apiPdf(payload) {
    const { target, error } = await resolveTarget(payload)
    if (error) return { ok: false, error }
    const data = typeof payload?.data === 'string' ? payload.data : ''
    if (!data) return { ok: false, error: { code: 'BAD_REQUEST', message: 'data (base64) is required' } }
    if (!data.startsWith('JVBERi')) {
      return { ok: false, error: { code: 'BAD_REQUEST', message: 'data is not a PDF payload' } }
    }
    const buffer = Buffer.from(data, 'base64')
    if (buffer.length === 0 || buffer.length > MAX_PDF_BYTES) {
      return { ok: false, error: { code: 'BAD_REQUEST', message: `pdf size out of range: ${buffer.length}` } }
    }

    const source = target.displayPath
    const folder = dirname(source)
    const stem = source.slice(folder.length + 1).replace(/\.[^.]+$/, '') || 'document'

    let saved = join(folder, `${stem}.pdf`)
    for (let attempt = 1; attempt < 100; attempt += 1) {
      try {
        await fsStat(saved)
      } catch {
        break
      }
      saved = join(folder, `${stem}-${attempt}.pdf`)
    }

    try {
      await fsWriteFile(saved, buffer)
    } catch (cause) {
      return { ok: false, error: { code: cause?.code ?? 'FS_WRITE_FAILED', message: String(cause?.message ?? cause) } }
    }
    return { ok: true, value: { path: saved, size: buffer.length } }
  }

  async function apiStat(payload) {
    const { target, error } = await resolveTarget(payload)
    if (error) return { ok: false, error }
    const info = await fs.stat(target)
    if (!info) return { ok: true, value: { missing: true } }
    return {
      ok: true,
      value: {
        missing: false,
        version: String(info.version ?? ''),
        size: info.size,
        type: info.type,
        displayPath: target.displayPath,
      },
    }
  }

  async function handleApi(req, res, endpoint) {
    let payload
    try {
      const raw = await readBody(req, MAX_BODY_BYTES)
      payload = raw.length > 0 ? JSON.parse(raw) : {}
    } catch (cause) {
      if (cause?.code === 'BODY_TOO_LARGE') return fail(res, 'BODY_TOO_LARGE', 'request body too large')
      return fail(res, 'BAD_JSON', 'request body must be JSON')
    }
    try {
      if (endpoint === 'open') return sendJson(res, 200, await apiOpen(payload))
      if (endpoint === 'save') return sendJson(res, 200, await apiSave(payload))
      if (endpoint === 'stat') return sendJson(res, 200, await apiStat(payload))
      if (endpoint === 'pdf') return sendJson(res, 200, await apiPdf(payload))
      if (endpoint === 'diag') {
        diag.unshift({ ...payload, receivedAt: Date.now() })
        diag.length = Math.min(diag.length, 20)
        return sendJson(res, 200, { ok: true })
      }
      return fail(res, 'NOT_FOUND', `unknown endpoint: ${endpoint}`)
    } catch (cause) {
      log.warn?.(`dsh-marktext: ${endpoint} failed: ${String(cause?.message ?? cause)}`)
      return fail(res, cause?.code ?? 'INTERNAL', String(cause?.message ?? cause))
    }
  }

  async function handle(req, res) {
    if (!fence(req)) return sendText(res, 403, 'forbidden')
    let url
    try {
      url = new URL(req.url ?? '/', `http://${req.headers?.host ?? '127.0.0.1'}`)
    } catch {
      return sendText(res, 400, 'bad request')
    }
    const pathname = url.pathname
    const isRead = req.method === 'GET' || req.method === 'HEAD'

    if (isRead && (pathname === STATIC_PREFIX || pathname === `${ROUTE_PREFIX}/renderer`)) {
      return serveAsset(req, res, 'index.html')
    }
    if (isRead && pathname.startsWith(STATIC_PREFIX)) {
      return serveAsset(req, res, pathname.slice(STATIC_PREFIX.length))
    }
    if (isRead && pathname === `${API_PREFIX}diag`) {
      return sendJson(res, 200, { ok: true, value: diag })
    }
    if (req.method === 'POST' && pathname.startsWith(API_PREFIX)) {
      return handleApi(req, res, pathname.slice(API_PREFIX.length))
    }
    return sendText(res, 404, 'not found')
  }

  return { handle, close: () => { tokens.clear(); tokenByDir.clear(); diag.length = 0 }, _internals: { tokens, tokenByDir, diag } }
}

/** @param ctx - Host Cordis context carrying webServer + fs. */
export function apply(ctx) {
  const log = ctx.logger ?? console
  ctx.effect(() => {
    const host = createHost({ fs: ctx.fs, log, rootDir: PLUGIN_ROOT })
    const dispose = ctx.webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, handler: host.handle })
    log.info?.('dsh-marktext: routes mounted on %s', ROUTE_PREFIX)
    return () => {
      host.close()
      try {
        dispose?.()
      } catch {
        /* 已释放 */
      }
    }
  }, 'dsh-marktext: routes')
}
