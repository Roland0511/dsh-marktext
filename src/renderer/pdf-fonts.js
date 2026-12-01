/**
 * 文字版 PDF 的字体：内嵌的 Noto Sans SC 子集（OFL）+ 少量拉丁字体。
 *
 * 为什么要把字体打进包里：
 *   浏览器打印（Electron printToPDF）会自动内嵌系统字体，但插件拿不到那条通道；
 *   用 jsPDF 画文字必须自己提供 TTF，否则中文无法进 PDF、英文也只能用标准字体。
 *   这里的 TTF 用 fonttools 子集化过（GB2312 一级常用字 + ASCII/标点），
 *   再 gzip 压缩；只在点「PDF」时才加载，不影响首屏。
 *
 * jsPDF 在输出 PDF 时会按实际用到的字形做二次子集，所以导出的 PDF 体积很小。
 */

import regularUrl from './fonts/NotoSansSC-Regular-l1.ttf.gz?url'
import boldUrl from './fonts/NotoSansSC-Bold-l1.ttf.gz?url'
import italicUrl from './fonts/NotoSans-Italic-latin.ttf.gz?url'
import monoUrl from './fonts/JetBrainsMono-Regular-latin.ttf.gz?url'
import coverage from './fonts/coverage.json'

const FONT_DEFS = {
  scRegular: {
    key: 'noto-sans-sc-regular',
    url: regularUrl,
    file: 'NotoSansSC-Regular.ttf',
    family: 'NotoSansSC',
    style: 'normal',
  },
  scBold: {
    key: 'noto-sans-sc-bold',
    url: boldUrl,
    file: 'NotoSansSC-Bold.ttf',
    family: 'NotoSansSC',
    style: 'bold',
  },
  italicLatin: {
    key: 'noto-sans-italic-latin',
    url: italicUrl,
    file: 'NotoSans-Italic.ttf',
    family: 'NotoSansItalic',
    style: 'normal',
  },
  monoLatin: {
    key: 'jetbrains-mono-latin',
    url: monoUrl,
    file: 'JetBrainsMono.ttf',
    family: 'JetBrainsMono',
    style: 'normal',
  },
}

/** 把 [[start, end], ...] 变成可二分查找的码点集合。 */
function createCoverage(ranges) {
  return {
    has(code) {
      let low = 0
      let high = ranges.length - 1
      while (low <= high) {
        const mid = (low + high) >> 1
        const [start, end] = ranges[mid]
        if (code < start) high = mid - 1
        else if (code > end) low = mid + 1
        else return true
      }
      return false
    },
  }
}

const COVERAGE = Object.fromEntries(Object.entries(coverage).map(([name, ranges]) => [name, createCoverage(ranges)]))

/** 字体数据缓存（解压后的 TTF 字节），一次导出后复用。 */
const fontBytesCache = new Map()

function gunzipBytes(bytes) {
  if (typeof DecompressionStream === 'function') {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(stream).arrayBuffer().then((buffer) => new Uint8Array(buffer))
  }
  return Promise.reject(new Error('DecompressionStream is not supported'))
}

async function loadFontBytes(def) {
  if (fontBytesCache.has(def.key)) return fontBytesCache.get(def.key)
  const promise = (async () => {
    const response = await fetch(def.url)
    if (!response.ok) throw new Error(`font fetch failed: ${response.status}`)
    return gunzipBytes(await response.arrayBuffer())
  })()
  fontBytesCache.set(def.key, promise)
  return promise
}

/** Uint8Array → base64；分块避免超长参数爆栈。 */
function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

/**
 * 按需加载字体并注册到 jsPDF。
 * @param {import('jspdf').jsPDF} pdf
 * @param {Set<string>} needed - classifyChar 返回的字体键集合，例如 'scRegular'
 */
export async function installFonts(pdf, needed) {
  const entries = Object.entries(FONT_DEFS).filter(([key]) => needed.has(key))
  for (const [, def] of entries) {
    const bytes = await loadFontBytes(def)
    pdf.addFileToVFS(def.file, toBase64(bytes))
    pdf.addFont(def.file, def.family, def.style)
  }
}

/**
 * 为一个字符挑选内嵌字体。
 * @param {number} code - Unicode 码点
 * @param {{ bold?: boolean, italic?: boolean, mono?: boolean }} style
 * @returns {string | null} 字体键；null 表示内嵌字体没有这个字，需要退回 canvas 渲染
 */
export function classifyChar(code, style = {}) {
  if (style.mono) {
    // 代码块优先等宽字体；中文用 Noto 兜底，保证可复制
    if (COVERAGE['jetbrains-mono-latin'].has(code)) return 'monoLatin'
    return COVERAGE['noto-sans-sc-regular'].has(code) ? 'scRegular' : null
  }
  if (style.italic && COVERAGE['noto-sans-italic-latin'].has(code)) return 'italicLatin'
  if (style.bold && COVERAGE['noto-sans-sc-bold'].has(code)) return 'scBold'
  if (COVERAGE['noto-sans-sc-regular'].has(code)) return 'scRegular'
  if (COVERAGE['noto-sans-italic-latin'].has(code)) return 'italicLatin'
  return null
}

/** jsPDF 的 setFont(family, style) 需要分开传；这里做一个映射。 */
export function fontFaceOf(key) {
  const def = FONT_DEFS[key]
  return def ? { family: def.family, style: def.style } : { family: 'helvetica', style: 'normal' }
}

/**
 * 读取（并缓存）浏览器里某段 CSS 字体的上升高度，用于把行盒顶部换算成基线。
 * 行盒高度由浏览器按实际系统字体计算，PDF 里的基线必须对齐同一位置。
 * @param {Document} doc
 * @param {string} cssFont - 例如 '16px "PingFang SC", sans-serif'
 * @param {number} fontSizePx
 */
const ascentCache = new Map()
export function fontAscentPx(doc, cssFont, fontSizePx) {
  const key = `${cssFont}|${fontSizePx}`
  if (ascentCache.has(key)) return ascentCache.get(key)
  let ascent = fontSizePx * 0.8
  try {
    const canvas = doc.createElement('canvas')
    const context = canvas.getContext('2d')
    context.font = cssFont
    const metrics = context.measureText('Mgy国')
    if (typeof metrics.fontBoundingBoxAscent === 'number' && metrics.fontBoundingBoxAscent > 0) {
      ascent = metrics.fontBoundingBoxAscent
    }
  } catch {
    /* 拿不到就按 0.8em 估算 */
  }
  ascentCache.set(key, ascent)
  return ascent
}

/** 用一个临时 canvas 量文本宽度（CSS 像素）。 */
export function measureTextWidth(doc, text, cssFont) {
  try {
    const canvas = doc.createElement('canvas')
    const context = canvas.getContext('2d')
    context.font = cssFont
    return context.measureText(text).width
  } catch {
    return text.length * 8
  }
}

/**
 * 内嵌字体覆盖不到的字符（emoji、生僻字、其它语言）退回 canvas 渲染成小图，
 * 至少保证纸面上显示正确；周围文字仍然是真正的文字。
 * @param {Document} doc
 * @param {string} text
 * @param {string} cssFont
 * @param {string} colorCss
 * @param {number} fontSizePx
 */
export function renderTextToPng(doc, text, cssFont, colorCss, fontSizePx) {
  const dpr = 2
  const canvas = doc.createElement('canvas')
  const context = canvas.getContext('2d')
  context.font = cssFont
  const lineHeight = fontSizePx * 1.5
  const width = Math.max(1, context.measureText(text).width)
  const baseline = fontSizePx * 1.1
  canvas.width = Math.ceil(width * dpr) + 4
  canvas.height = Math.ceil(lineHeight * dpr) + 4
  const ctx = canvas.getContext('2d')
  ctx.scale(dpr, dpr)
  ctx.font = cssFont
  ctx.fillStyle = colorCss
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, 2, baseline + 2)
  return {
    dataUrl: canvas.toDataURL('image/png'),
    widthPx: canvas.width / dpr,
    heightPx: canvas.height / dpr,
    baselinePx: baseline + 2,
  }
}
