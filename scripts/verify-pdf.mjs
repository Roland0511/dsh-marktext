/**
 * PDF 导出端到端冒烟：真 renderer + 真 muya + 真 html2canvas/jsPDF + 真宿主落盘。
 *
 * 走的是用户点按钮的那条路：点 #pdf → 渲染器生成字节 → postMessage 交给「客户端」
 * → 客户端 POST /dsh-marktext/api/pdf → 宿主写到文档旁边。
 * 断言：合法 PDF（%PDF- 开头、EOF 结尾），而且是**文字版**——内嵌字体与 ToUnicode、
 * 文字可从内容流里还原出来（可选中/可搜索），公式等复杂元素作为图片存在。
 *
 * 用法：node scripts/verify-pdf.mjs
 * 环境变量：
 *   PDF_LINES=N   塞 N 段文本，用来验证多页分页；
 *   PDF_MODE=raster 强制走光栅兜底，验证文字版失败时仍能出图。
 */

import { createServer } from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtemp, mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import { inflateSync } from 'node:zlib'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHost } from '../lib/index.js'

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
const MODE = process.env.PDF_MODE === 'raster' ? 'raster' : 'text'

const workspace = await mkdtemp(join(tmpdir(), 'dsh-marktext-pdf-'))
const docDir = join(workspace, 'notes')
await mkdir(docDir, { recursive: true })
const docPath = join(docDir, 'smoke.md')
const original = [
  '# 导出测试',
  '',
  '一段中文正文，验证 CJK 字体会被正确栅格化进 PDF。',
  '',
  '| 项 | 值 |',
  '|---|---|',
  '| PDF | 真文件 |',
  '| 页数 | >1 |',
  '',
  '```js',
  'const a = 1',
  '```',
  '',
  '公式 $E = mc^2$ 也应该在。',
  '',
  ...Array.from({ length: Number(process.env.PDF_LINES || 0) }, (_, i) =>
    `第 ${i + 1} 段填充文本，用来把文档撑到多页，验证分页切片没有丢内容。`,
  ),
].join('\n')
await writeFile(docPath, original, 'utf8')

const fsAdapter = {
  async resolve(path) {
    return { displayPath: path, targetKey: path }
  },
  async stat(target) {
    try {
      const info = await stat(target.displayPath)
      return {
        type: info.isDirectory() ? 'directory' : 'file',
        version: `${info.mtimeMs}-${info.size}`,
        size: info.size,
      }
    } catch {
      return undefined
    }
  },
  async readText(target) {
    return readFile(target.displayPath, 'utf8')
  },
  async writeText(target, text) {
    await writeFile(target.displayPath, text, 'utf8')
    return { version: '1' }
  },
}

const host = createHost({ fs: fsAdapter, log: { warn: () => {} } })

const harness = `<!doctype html>
<meta charset="utf-8">
<body style="margin:0">
<iframe id="f" style="width:800px;height:900px;border:0"></iframe>
<pre id="result">pending</pre>
<script>
const frame = document.getElementById('f')
const result = document.getElementById('result')
const docPath = ${JSON.stringify(docPath)}
function post(type, content) {
  frame.contentWindow.postMessage({ __dshmkt: true, dir: 'down', type, content }, '*')
}
function done(value) { result.textContent = JSON.stringify(value); document.title = 'DONE' }

async function openDoc() {
  const res = await fetch('/dsh-marktext/api/open', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ path: docPath }),
  })
  const body = await res.json()
  if (!body.ok) return done({ step: 'open', error: body.error })
  window.__doc = { path: body.value.displayPath }
  frame.src = body.value.frameSrc
}

window.addEventListener('message', async (event) => {
  const data = event.data
  if (!data || data.__dshmkt !== true || data.dir !== 'up') return

  if (data.type === 'ready') {
    const res = await fetch('/dsh-marktext/api/open', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: window.__doc.path }),
    })
    const body = await res.json()
    post('doc', {
      path: body.value.displayPath, displayPath: body.value.displayPath,
      text: body.value.text, version: body.value.version, dark: false, locale: 'zh',
    })
    // 等 muya 把表格 / 代码块 / 公式渲染完，再真实地点按钮
    setTimeout(() => {
      const button = frame.contentDocument && frame.contentDocument.getElementById('pdf')
      if (!button) return done({ step: 'button-missing' })
      window.__startedAt = Date.now()
      try {
        frame.contentWindow.__dshmktForceRasterPdf = ${MODE === 'raster'}
      } catch (error) {}
      button.click()
    }, 1800)
    return
  }

  if (data.type === 'save-pdf') {
    const payload = data.content && data.content.data ? data.content.data : ''
    const res = await fetch('/dsh-marktext/api/pdf', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ path: window.__doc.path, data: payload }),
    })
    const body = await res.json()
    if (!body.ok) return done({ step: 'save-error', error: body.error })
    done({ step: 'ok', saved: body.value, ms: Date.now() - window.__startedAt, payloadBytes: payload.length })
    return
  }
})
openDoc()
</script>`

const server = createServer((req, res) => {
  const pathname = new URL(req.url || '/', 'http://local').pathname
  if (pathname === '/') {
    res.setHeader('content-type', 'text/html; charset=utf-8')
    res.end(harness)
    return
  }
  void host.handle(req, res).catch((error) => {
    if (!res.headersSent) res.statusCode = 500
    res.end(String(error?.message ?? error))
  })
})

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const url = `http://127.0.0.1:${server.address().port}/`

const profile = await mkdtemp(join(tmpdir(), 'dsh-marktext-pdf-chrome-'))
const chrome = spawn(
  CHROME,
  ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${profile}`, '--virtual-time-budget=30000', '--dump-dom', url],
  { stdio: ['ignore', 'pipe', 'ignore'] },
)

let dom = ''
chrome.stdout.on('data', (chunk) => {
  dom += chunk
})
const code = await new Promise((resolve) => chrome.on('close', resolve))
server.close()


/* ── 一个够用的 PDF 文字检查器（不引依赖）───────────────────────
 * jsPDF 把文字写成十六进制 CID（`<...> Tj`），并用 ToUnicode CMap 记录
 * CID→Unicode 的映射。这里解出字体资源、ToUnicode 和内容流，把文字还原出来，
 * 用来断言“导出的 PDF 里真的是文字而不是整页图片”。
 */
function inflateStreams(bytes) {
  const latin = bytes.toString('latin1')
  const streams = []
  const re = /stream\r?\n/g
  let match
  while ((match = re.exec(latin))) {
    const start = match.index + match[0].length
    const end = latin.indexOf('endstream', start)
    if (end === -1) break
    try {
      streams.push(inflateSync(bytes.subarray(start, end)))
    } catch {
      /* 不是 Flate 流就跳过 */
    }
    re.lastIndex = end + 'endstream'.length
  }
  return streams
}

function parseCMap(text) {
  const map = new Map()
  for (const block of text.matchAll(/beginbfchar([\s\S]*?)endbfchar/g)) {
    for (const pair of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      map.set(parseInt(pair[1], 16), String.fromCodePoint(parseInt(pair[2], 16)))
    }
  }
  for (const block of text.matchAll(/beginbfrange([\s\S]*?)endbfrange/g)) {
    for (const range of block[1].matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
      const from = parseInt(range[1], 16)
      const to = parseInt(range[2], 16)
      const base = parseInt(range[3], 16)
      for (let code = from; code <= to && code - from < 65536; code += 1) {
        map.set(code, String.fromCodePoint(base + (code - from)))
      }
    }
  }
  return map
}

function extractPdfText(bytes) {
  const latin = bytes.toString('latin1')
  const streams = inflateStreams(bytes)
  const toUnicode = new Map()
  for (const stream of streams) {
    const text = stream.toString('latin1')
    if (text.includes('beginbfchar') || text.includes('beginbfrange')) {
      toUnicode.set(text, parseCMap(text))
    }
  }
  // 对象号 → ToUnicode 映射；再按资源名（/F15）找到对应对象
  const objectToCmap = new Map()
  const objectRe = /(\d+) 0 obj\b/g
  let objectMatch
  while ((objectMatch = objectRe.exec(latin))) {
    const number = Number(objectMatch[1])
    const endobj = latin.indexOf('endobj', objectMatch.index)
    const streamAt = latin.indexOf('stream', objectMatch.index)
    if (streamAt === -1 || (endobj !== -1 && streamAt > endobj)) continue
    let start = streamAt + 'stream'.length
    if (latin[start] === '\r') start += 1
    if (latin[start] === '\n') start += 1
    const end = latin.indexOf('endstream', start)
    if (end === -1) continue
    try {
      const decoded = inflateSync(bytes.subarray(start, end)).toString('latin1')
      const cmap = toUnicode.get(decoded)
      if (cmap) objectToCmap.set(number, cmap)
    } catch {
      /* 非 Flate 流 */
    }
  }
  // 字体对象 → ToUnicode 对象 → CMap；资源名 /F15 → 字体对象
  const fontObjectToCmap = new Map()
  for (const match of latin.matchAll(/(\d+) 0 obj\b([\s\S]*?)endobj/g)) {
    const link = /\/ToUnicode\s+(\d+) 0 R/.exec(match[2])
    if (!link) continue
    const cmap = objectToCmap.get(Number(link[1]))
    if (cmap) fontObjectToCmap.set(Number(match[1]), cmap)
  }
  const fontByName = new Map()
  for (const match of latin.matchAll(/\/(F\d+)\s+(\d+) 0 R/g)) {
    const cmap = fontObjectToCmap.get(Number(match[2]))
    if (cmap && !fontByName.has(match[1])) fontByName.set(match[1], cmap)
  }
  if (process.env.DEBUG_PDF) {
    console.error('[pdf] streams', streams.length, 'cmaps', toUnicode.size, 'objectToCmap', objectToCmap.size, 'fontByName', fontByName.size)
  }
  const parts = []
  for (const stream of streams) {
    const text = stream.toString('latin1')
    if (!text.includes('BT') || !text.includes('Tj')) continue
    let current = null
    for (const token of text.matchAll(/\/(F\d+)\s+[\d.]+\s+Tf|<([0-9a-fA-F]+)>\s*Tj|ET/g)) {
      if (token[1]) current = fontByName.get(token[1]) ?? null
      else if (token[2]) {
        if (!current) continue
        let line = ''
        for (let index = 0; index + 4 <= token[2].length; index += 4) {
          line += current.get(parseInt(token[2].slice(index, index + 4), 16)) ?? ''
        }
        if (line) parts.push(line)
      } else {
        parts.push('\n')
      }
    }
  }
  return parts.join('')
}

const match = /<pre id="result">([\s\S]*?)<\/pre>/.exec(dom)
let report = null
try {
  report = JSON.parse(match?.[1] ?? 'null')
} catch {
  report = null
}

let head = ''
let tail = ''
let size = 0
let bytes = Buffer.alloc(0)
if (report?.step === 'ok' && report.saved?.path) {
  bytes = await readFile(report.saved.path)
  size = bytes.length
  head = bytes.subarray(0, 5).toString('latin1')
  tail = bytes.subarray(Math.max(0, bytes.length - 6)).toString('latin1')
  // 留一份给人工看
  await writeFile('/tmp/dsh-marktext-smoke.pdf', bytes)
}

let pdfText = ''
let hasEmbeddedFont = false
let imageCount = 0
if (size > 0) {
  pdfText = extractPdfText(bytes)
  hasEmbeddedFont = /\/Subtype\s*\/Type0/.test(bytes.toString('latin1')) && /\/ToUnicode/.test(bytes.toString('latin1'))
  imageCount = (bytes.toString('latin1').match(/\/Subtype\s*\/Image/g) || []).length
}

// verify-pdf 的测试文档里同时有中文标题/正文/表格/代码和行内公式。
const expectedWords = ['导出测试', 'PDF', '真文件', '公式']
const missingWords = MODE === 'text' ? expectedWords.filter((word) => !pdfText.includes(word)) : []
const commonOk =
  report?.step === 'ok' &&
  head === '%PDF-' &&
  tail.includes('%%EOF') &&
  size > 5000 &&
  (report.saved.path || '').endsWith('.pdf')
const modeOk =
  MODE === 'text'
    ? hasEmbeddedFont && missingWords.length === 0 && imageCount >= 1 && pdfText.length > 20
    : !hasEmbeddedFont && pdfText.length === 0 && imageCount >= 1
const ok = commonOk && modeOk

console.log(
  JSON.stringify(
    {
      chromeExit: code,
      report,
      file: { size, head, tail, imageCount, hasEmbeddedFont },
      text: { chars: pdfText.length, missingWords, sample: pdfText.replace(/\n+/g, ' | ').slice(0, 400) },
      domBytes: dom.length,
    },
    null,
    2,
  ),
)
if (!ok) {
  console.error('verify-pdf: FAILED')
  process.exit(1)
}
console.log(
  MODE === 'text'
    ? `verify-pdf: OK — 文字版 PDF ${report.saved.path}（${size} 字节，${pdfText.length} 字可选中，${imageCount} 张内嵌图，${report.ms}ms）`
    : `verify-pdf: OK — 光栅兜底 PDF ${report.saved.path}（${size} 字节，${imageCount} 张内嵌图，${report.ms}ms）`,
)
