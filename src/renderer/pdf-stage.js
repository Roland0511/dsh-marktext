/**
 * PDF 导出共用的「A4 舞台」：把编辑器内容克隆进一个 A4 宽度的离屏 iframe，
 * 复用页面已加载的样式表（字体、KaTeX、muya 和我们的 style.css），
 * 让导出结果与屏幕上看到的排版一致。
 *
 * 光栅版（pdf.js）和文字版（pdf-text.js）都从这里取舞台与常量。
 */

export const A4_WIDTH_PT = 595.28
export const A4_HEIGHT_PT = 841.89
export const MARGIN_PT = 36
/** A4 宽 210mm @96dpi ≈ 794px；舞台按这个宽度排版，导出时整体缩放到 A4 可打印区。 */
export const STAGE_WIDTH_PX = 794
/** 光栅版渲染倍率：约 300dpi 的输出。 */
export const RASTER_SCALE = 2

/**
 * 舞台像素 → PDF 点：整页（794px）映射到 A4 可打印区宽度（595.28 - 2*36 pt）。
 * 所有长度（字号、矩形、线宽）都走这一个比例，导出结果就是屏幕排版的等比缩放。
 */
export const PX_TO_PT = (A4_WIDTH_PT - MARGIN_PT * 2) / STAGE_WIDTH_PX

const STAGE_CSS = `
  html, body {
    margin: 0;
    padding: 0;
    background: #ffffff !important;
    color: #111111;
    display: block !important;
    overflow: visible !important;
    height: auto !important;
    width: ${STAGE_WIDTH_PX}px;
  }
  #editor, .mu-editor {
    height: auto !important;
    min-height: 0 !important;
    overflow: visible !important;
    flex: none !important;
  }
  .mu-container {
    max-width: none !important;
    padding-left: 0 !important;
    padding-right: 0 !important;
  }
  .mu-editor * {
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  /* 导出纸张上不要出现编辑器交互控件 */
  #editor .mu-code-copy,
  #editor .mu-language-input,
  #editor .mu-front-button-wrapper,
  #editor .mu-float-wrapper,
  #editor .mu-table-bar-tools,
  #editor .mu-table-drag-container,
  #editor .mu-image-toolbar,
  #editor .mu-format-picker,
  #editor .mu-image-selector,
  #editor .mu-front-menu,
  #editor .mu-quick-insert,
  #editor .mu-preview-tools,
  #editor .mu-table-column-tools {
    display: none !important;
  }
  /* 离屏舞台里 muya 的表格边框依赖主题变量，兜底成明确颜色 */
  .mu-editor table {
    border-collapse: collapse !important;
    width: 100% !important;
  }
  .mu-editor table th,
  .mu-editor table td {
    border: 1px solid #d6d9e0 !important;
    padding: 6px 10px !important;
    text-align: left;
  }
  .mu-editor table th {
    background: #f6f7f9 !important;
    font-weight: 600;
  }
  .mu-thematic-break {
    position: relative;
  }
`

/**
 * 在文档外建一个不可见的 A4 宽度舞台，把内容克隆进去。
 * 克隆体里会去掉 `mu-active` 状态：编辑器里「当前块」会显示源码/浮层，
 * 而纸面上应该永远是渲染后的样子（数学块、图表、分隔线都按非激活态排版）。
 * @param {string} html - 编辑器根元素的 outerHTML
 * @returns {{ frame: HTMLIFrameElement, doc: Document, root: HTMLElement }}
 */
export function createStage(html) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = [
    'position: fixed',
    'left: -20000px',
    'top: 0',
    `width: ${STAGE_WIDTH_PX}px`,
    'height: 1200px',
    'border: 0',
    'opacity: 0',
    'pointer-events: none',
  ].join(';')
  document.body.appendChild(frame)

  const doc = frame.contentDocument
  doc.open()
  doc.write('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>')
  doc.close()
  doc.documentElement.style.colorScheme = 'light'

  // 复用页面已经加载好的样式表（字体、KaTeX、muya、我们的 style.css 都在里面）
  for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
    if (!link.href) continue
    const clone = doc.createElement('link')
    clone.rel = 'stylesheet'
    clone.href = link.href
    doc.head.appendChild(clone)
  }
  for (const style of document.querySelectorAll('style')) {
    doc.head.appendChild(doc.importNode(style, true))
  }

  // 覆盖样式必须最后进，才能压过 style.css 里的 body 布局
  const override = doc.createElement('style')
  override.textContent = STAGE_CSS
  doc.head.appendChild(override)

  const holder = doc.createElement('div')
  holder.innerHTML = html
  for (const active of holder.querySelectorAll('.mu-active')) active.classList.remove('mu-active')
  doc.body.appendChild(holder)

  return { frame, doc, root: holder.firstElementChild || holder }
}

/** 等待字体与图片加载完成，避免导出时缺字或图片空位。 */
export async function waitForAssets(doc) {
  try {
    await doc.fonts?.ready
  } catch {
    /* 字体失败就按回退字体排版 */
  }
  const images = Array.from(doc.images || [])
  await Promise.all(
    images.map((image) =>
      typeof image.decode === 'function'
        ? image.decode().catch(() => {})
        : new Promise((resolve) => {
            if (image.complete) resolve()
            else {
              image.addEventListener('load', resolve, { once: true })
              image.addEventListener('error', resolve, { once: true })
            }
          }),
    ),
  )
}

/** 让异步渲染（mermaid / vega / 图片解码）再多跑一拍。 */
export function nextFrame(doc) {
  return new Promise((resolve) => {
    const view = doc.defaultView
    if (view && typeof view.requestAnimationFrame === 'function') view.requestAnimationFrame(() => resolve())
    else setTimeout(resolve, 50)
  })
}

/** 文档规模的粗略指纹：文字长度 + 元素个数。 */
function sizeOf(element) {
  if (!element) return 0
  const text = typeof element.textContent === 'string' ? element.textContent.length : 0
  const nodes = typeof element.querySelectorAll === 'function' ? element.querySelectorAll('*').length : 0
  return text * 1000 + nodes
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * 等编辑器把内容渲染完再拍快照。
 *
 * muya 是异步渲染的：大文件刚打开就点导出，源 DOM 里可能只有开头几个块。导出器克隆的是
 * DOM 快照，抢跑了就会产出一份「只有头部」的 PDF（大文件刚打开就导出时）。
 *
 * 光看「DOM 是否稳定」不够：分块渲染之间存在短暂的稳定窗口，会提前返回。所以同时用
 * markdown 长度当基准——渲染出来的文字要达到 `expectedChars` 的两成才算渲染到位。
 *
 * @param {HTMLElement} element - 源编辑器根元素
 * @param {{ expectedChars?: number, quietMs?: number, timeoutMs?: number, intervalMs?: number }} [options]
 * @returns {Promise<{ stable: boolean, waitedMs: number, samples: number, textLength: number }>}
 */
export async function waitForStableSource(element, options = {}) {
  const expectedChars = options.expectedChars ?? 0
  const floor = expectedChars > 400 ? expectedChars * 0.2 : 0
  const quietMs = options.quietMs ?? 160
  const timeoutMs = options.timeoutMs ?? 3000
  const intervalMs = options.intervalMs ?? 80
  const startedAt = Date.now()
  let lastSize = -1
  let lastChangeAt = Date.now()
  let samples = 0
  let textLength = 0
  while (Date.now() - startedAt < timeoutMs) {
    const size = sizeOf(element)
    textLength = typeof element?.textContent === 'string' ? element.textContent.length : 0
    samples += 1
    if (size !== lastSize) {
      lastSize = size
      lastChangeAt = Date.now()
    } else if (Date.now() - lastChangeAt >= quietMs && textLength >= floor) {
      return { stable: true, waitedMs: Date.now() - startedAt, samples, textLength }
    }
    await sleep(intervalMs)
  }
  return { stable: false, waitedMs: Date.now() - startedAt, samples, textLength }
}
