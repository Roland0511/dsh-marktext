/**
 * 文字版 PDF：导出「真正的图文 PDF」——正文是可选中、可搜索的真文字，
 * 图片/公式/图表作为图片嵌入，表格、代码块、引用等保留排版。
 *
 * 思路：不重写 Markdown 排版，而是让浏览器先把内容按 A4 宽度排好，再读回每一行文字
 * 的几何位置，按位置往 PDF 里画文字。这样换行、对齐、表格列宽和屏幕上完全一致，
 * 又不需要实现一套排版引擎。
 *
 * 依赖的都是已有的懒加载资源：
 *   · jsPDF —— 生成 PDF；
 *   · html2canvas-pro —— 只用来把公式/图表这类无法用文字表示的元素栅格化成图；
 *   · 内嵌字体（pdf-fonts.js）—— 让中文能进 PDF。
 *
 * 光栅版（pdf.js）仍保留为兜底：文字版任何一种意外失败，导出都还能出图。
 */

import { MARGIN_PT, PX_TO_PT, STAGE_WIDTH_PX, createStage, nextFrame, waitForAssets, waitForStableSource } from './pdf-stage.js'
import { isSnapshotIncomplete, isSourceStillGrowing } from './pdf-integrity.js'
import {
  classifyChar,
  fontAscentPx,
  fontFaceOf,
  installFonts,
  measureTextWidth,
  renderTextToPng,
} from './pdf-fonts.js'

const A4_WIDTH_PT = 595.28
const A4_HEIGHT_PT = 841.89
const PAGE_CONTENT_WIDTH_PT = A4_WIDTH_PT - MARGIN_PT * 2
const PAGE_CONTENT_HEIGHT_PT = A4_HEIGHT_PT - MARGIN_PT * 2
const PAGE_CONTENT_HEIGHT_PX = PAGE_CONTENT_HEIGHT_PT / PX_TO_PT

/** 这些子树里的文字不直接进 PDF：要么整体栅格化，要么是编辑器控件。 */
const SKIP_TEXT_SELECTOR = [
  '.mu-math',
  '.mu-math-block',
  '.mu-math-render',
  '.mu-diagram-block',
  '.mu-diagram-preview',
  '.mu-html-block',
  '.mu-html-preview',
  '.katex',
  '.katex-display',
  'svg',
  'canvas',
  '.mu-code-copy',
  '.mu-language-input',
  // muya 隐藏 Markdown 源码标记的方式是 width:0 + overflow:hidden；Range 仍能量到
  // 字形盒，所以必须按 class 整棵子树跳过（标题的 #、行内的 $ 与反引号等）。
  '.mu-hide',
  '.mu-remove',
].join(',')

/** 需要整体栅格化的元素（按优先级从大到小）。 */
const WIDGET_SELECTORS = [
  'figure.mu-math-block .mu-math-preview',
  '.mu-math-render',
  'figure.mu-diagram-block .mu-diagram-preview',
  'figure.mu-html-block .mu-html-preview',
  'canvas',
]

/* ── 小工具 ─────────────────────────────────────────────────── */

const colorCache = new Map()

/** 把 computed style 的颜色解析成 [r, g, b, a]。 */
function parseColor(value) {
  if (typeof value !== 'string' || value === '') return null
  if (colorCache.has(value)) return colorCache.get(value)
  let result = null
  const text = value.trim()
  if (text === 'transparent') result = null
  else if (text.startsWith('#')) {
    const hex = text.slice(1)
    const size = hex.length === 3 ? 1 : 2
    const parts = []
    for (let index = 0; index < 3; index += 1) {
      const chunk = hex.slice(index * size, index * size + size)
      parts.push(parseInt(size === 1 ? chunk + chunk : chunk, 16))
    }
    result = [parts[0], parts[1], parts[2], 1]
  } else {
    const match = /rgba?\(([^)]+)\)/i.exec(text)
    if (match) {
      const parts = match[1].split(/[\s,/]+/).filter(Boolean).map(Number)
      if (parts.length >= 3) result = [parts[0], parts[1], parts[2], parts.length >= 4 ? parts[3] : 1]
    }
  }
  colorCache.set(value, result)
  return result
}

/** PDF 没有透明度：按白底混合，视觉上更接近屏幕。 */
function blendToWhite(color) {
  const [r, g, b, a] = color
  if (!(a < 1)) return [r, g, b]
  return [Math.round(r * a + 255 * (1 - a)), Math.round(g * a + 255 * (1 - a)), Math.round(b * a + 255 * (1 - a))]
}

function toBase64(bytes) {
  let binary = ''
  const chunk = 0x8000
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(index, index + chunk))
  }
  return btoa(binary)
}

function isVisible(element) {
  try {
    if (typeof element.checkVisibility === 'function') {
      return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })
    }
  } catch {
    /* 老浏览器没有 checkVisibility，就按可见处理 */
  }
  return true
}

function isInsideWidget(element, widgetRoots) {
  let node = element
  while (node) {
    if (widgetRoots.has(node)) return true
    node = node.parentElement
  }
  return false
}

function cssFontOf(style) {
  return `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`
}

function cssColorText(color) {
  if (!color) return 'rgb(0, 0, 0)'
  const [r, g, b, a] = color
  return a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`
}

function fontStyleParts(style, element) {
  const family = String(style.fontFamily || '').toLowerCase()
  return {
    bold: (parseInt(style.fontWeight, 10) || 400) >= 600,
    italic: /italic|oblique/.test(style.fontStyle),
    mono: /mono|code/.test(family) || /^(code|pre|kbd|samp)$/i.test(element.tagName),
  }
}

/* ── 栅格化各类非文字元素 ───────────────────────────────────── */

async function svgToPng(doc, svg) {
  const rect = svg.getBoundingClientRect()
  const clone = svg.cloneNode(true)
  clone.setAttribute('width', String(Math.max(1, rect.width)))
  clone.setAttribute('height', String(Math.max(1, rect.height)))
  if (!clone.getAttribute('xmlns')) clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  const xml = new XMLSerializer().serializeToString(clone)
  const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml)
  const image = new Image()
  image.src = url
  await image.decode()
  const scale = 2
  const canvas = doc.createElement('canvas')
  canvas.width = Math.max(1, Math.ceil(rect.width * scale))
  canvas.height = Math.max(1, Math.ceil(rect.height * scale))
  const context = canvas.getContext('2d')
  context.fillStyle = '#ffffff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/png')
}

async function htmlToPng(doc, element) {
  const { default: html2canvas } = await import('html2canvas-pro')
  const rect = element.getBoundingClientRect()
  const canvas = await html2canvas(element, {
    backgroundColor: null,
    scale: 2,
    useCORS: true,
    logging: false,
    width: Math.ceil(rect.width),
    height: Math.ceil(rect.height),
    windowWidth: STAGE_WIDTH_PX,
    windowHeight: Math.ceil(rect.bottom) + 200,
  })
  return canvas.toDataURL('image/png')
}

async function rasterizeWidget(doc, element) {
  const rect = element.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return null
  const svg = element.matches('svg') ? element : element.querySelector('svg')
  if (svg) {
    const svgRect = svg.getBoundingClientRect()
    if (svgRect.width < 1 || svgRect.height < 1) return null
    try {
      return { dataUrl: await svgToPng(doc, svg), rect: svgRect }
    } catch {
      /* SVG 序列化失败时退回整体截图 */
    }
  }
  if (element.tagName === 'CANVAS') {
    try {
      return { dataUrl: element.toDataURL('image/png'), rect }
    } catch {
      return null
    }
  }
  try {
    return { dataUrl: await htmlToPng(doc, element), rect }
  } catch {
    return null
  }
}

async function imageToDataUrl(doc, image) {
  const rect = image.getBoundingClientRect()
  if (rect.width < 1 || rect.height < 1) return null
  const src = image.currentSrc || image.src
  if (!src) return null
  if (src.startsWith('data:')) return { dataUrl: src, rect }
  try {
    const response = await fetch(src)
    if (!response.ok) throw new Error(`image fetch ${response.status}`)
    const blob = await response.blob()
    if (blob.type === 'image/png' || blob.type === 'image/jpeg') {
      const bytes = new Uint8Array(await blob.arrayBuffer())
      return { dataUrl: `data:${blob.type};base64,${toBase64(bytes)}`, rect }
    }
    const bitmap = await createImageBitmap(blob)
    const canvas = doc.createElement('canvas')
    canvas.width = bitmap.width
    canvas.height = bitmap.height
    canvas.getContext('2d').drawImage(bitmap, 0, 0)
    return { dataUrl: canvas.toDataURL('image/png'), rect }
  } catch {
    try {
      const canvas = doc.createElement('canvas')
      canvas.width = Math.max(1, image.naturalWidth)
      canvas.height = Math.max(1, image.naturalHeight)
      canvas.getContext('2d').drawImage(image, 0, 0)
      return { dataUrl: canvas.toDataURL('image/png'), rect }
    } catch {
      return null
    }
  }
}

/* ── 提取：文字、装饰、图片、栅格元素 ───────────────────────── */

/** 把一个文本节点按浏览器实际折行拆成若干行，每行是一串带 x 位置的字符。 */
function splitTextNodeByLines(doc, node) {
  const text = node.textContent || ''
  if (text.trim() === '') return []
  const range = doc.createRange()
  const lines = []
  let index = 0
  while (index < text.length) {
    const code = text.codePointAt(index)
    const width = code > 0xffff ? 2 : 1
    range.setStart(node, index)
    range.setEnd(node, Math.min(index + width, text.length))
    const rect = range.getBoundingClientRect()
    index += width
    // 隐藏的 Markdown 标记（mu-hide 之类）宽度是 0，直接跳过
    if (rect.width < 0.1 || rect.height < 0.1) continue
    const line = lines.length > 0 ? lines[lines.length - 1] : null
    const char = {
      ch: String.fromCodePoint(code),
      code,
      left: rect.left,
      right: rect.right,
      top: rect.top,
      bottom: rect.bottom,
    }
    if (line && Math.abs(char.top - line.top) <= Math.max(1, rect.height * 0.25)) {
      line.chars.push(char)
      line.left = Math.min(line.left, char.left)
      line.right = Math.max(line.right, char.right)
      line.bottom = Math.max(line.bottom, char.bottom)
    } else {
      lines.push({ chars: [char], left: char.left, right: char.right, top: char.top, bottom: char.bottom })
    }
  }
  return lines
}

/** 把一个文本节点的各行转成 flow 片段：字体可覆盖的文字按 run 分组，覆盖不到的走图片。 */
function buildTextFragments(doc, node, element, style, widgetRoots, fontsNeeded) {
  if (isInsideWidget(element, widgetRoots)) return []
  if (!isVisible(element)) return []
  if (element.closest(SKIP_TEXT_SELECTOR)) return []
  const lines = splitTextNodeByLines(doc, node)
  if (lines.length === 0) return []
  const fontSizePx = parseFloat(style.fontSize) || 16
  const cssFont = cssFontOf(style)
  const ascent = fontAscentPx(doc, cssFont, fontSizePx)
  const color = parseColor(style.color) ?? [0, 0, 0, 1]
  const parts = fontStyleParts(style, element)
  const decoration = String(style.textDecorationLine || style.textDecoration || '')
  // 链接：只给 http(s)/mailto 加 PDF 链接注解（本地 .md 链接在 PDF 里没有打开方式）
  // muya 把链接渲染成 span.mu-link[href]（不是 a 标签），两种都认
  const anchor = typeof element.closest === 'function' ? element.closest('a[href], .mu-link[href]') : null
  const anchorHref = anchor ? anchor.getAttribute('href') || '' : ''
  const linkUrl = /^(https?:|mailto:)/i.test(anchorHref) ? anchorHref : undefined
  const fragments = []
  for (const line of lines) {
    const text = line.chars.map((char) => char.ch).join('')
    if (text.trim() === '') continue
    const baseline = line.top + ascent
    const runs = []
    let current = null
    for (const char of line.chars) {
      const fontKey = classifyChar(char.code, parts)
      if (fontKey) {
        if (current && current.fontKey === fontKey) {
          current.text += char.ch
          current.right = char.right
        } else {
          current = { fontKey, text: char.ch, left: char.left, right: char.right }
          runs.push(current)
        }
        fontsNeeded.add(fontKey)
      } else {
        // 字体覆盖不到：把连续的一段转成 canvas 小图，保证显示正确
        if (current && !current.fontKey) {
          current.text += char.ch
          current.right = char.right
        } else {
          const image = renderTextToPng(doc, char.ch, cssFont, cssColorText(color), fontSizePx)
          current = { fontKey: null, text: char.ch, left: char.left, right: char.right, image, imageText: char.ch }
          runs.push(current)
        }
        current.image = renderTextToPng(doc, current.text, cssFont, cssColorText(color), fontSizePx)
      }
    }
    // 覆盖不到的 run 在循环里是逐字追加的，这里按最终文本重新渲染一次
    for (const run of runs) {
      if (!run.fontKey) run.image = renderTextToPng(doc, run.text, cssFont, cssColorText(color), fontSizePx)
    }
    fragments.push({
      kind: 'text',
      element,
      top: line.top,
      bottom: line.bottom,
      left: line.left,
      right: line.right,
      baseline,
      fontSize: fontSizePx * PX_TO_PT,
      color,
      runs,
      underline: /underline/.test(decoration),
      strike: /line-through/.test(decoration),
      linkUrl,
    })
  }
  return fragments
}

function collectDecorations(doc, editor, widgetRoots) {
  const view = doc.defaultView
  const decorations = []
  const elements = editor.querySelectorAll('*')
  for (const element of elements) {
    if (widgetRoots.has(element) || isInsideWidget(element, widgetRoots)) continue
    if (!isVisible(element)) continue
    const rect = element.getBoundingClientRect()
    if (rect.width < 0.5 || rect.height < 0.5) continue
    const style = view.getComputedStyle(element)
    const background = parseColor(style.backgroundColor)
    if (background && background[3] > 0.02) {
      decorations.push({
        kind: 'fill',
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        color: background,
        radius: Math.min(
          parseFloat(style.borderTopLeftRadius) || 0,
          parseFloat(style.borderTopRightRadius) || 0,
          parseFloat(style.borderBottomLeftRadius) || 0,
          parseFloat(style.borderBottomRightRadius) || 0,
        ),
      })
    }
    const borders = []
    for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
      const width = parseFloat(style[`border${side}Width`])
      const borderStyle = style[`border${side}Style`]
      if (!(width > 0.2) || borderStyle === 'none' || borderStyle === 'hidden') continue
      const color = parseColor(style[`border${side}Color`])
      if (!color || color[3] < 0.02) continue
      borders.push({ side, width, color })
    }
    if (borders.length > 0) {
      decorations.push({
        kind: 'border',
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        borders,
      })
    }
  }
  // 分隔线：muya 用 ::before 画，读不到伪元素，这里按它的 CSS 位置补一条线
  for (const element of editor.querySelectorAll('.mu-thematic-break')) {
    if (!isVisible(element)) continue
    const rect = element.getBoundingClientRect()
    if (rect.width < 1) continue
    const style = view.getComputedStyle(element)
    const offset = (parseFloat(style.fontSize) || 16) * 1.3
    const color = parseColor(style.getPropertyValue('--editor-color-10').trim()) ?? [0, 0, 0, 0.1]
    decorations.push({
      kind: 'line',
      x1: rect.left,
      x2: rect.right,
      y: rect.top + offset,
      width: 1,
      color,
    })
  }
  return decorations
}

/** 列表项目符号 / 有序编号 / 待办勾选框。 */
function collectMarkers(doc, editor, fragments) {
  const view = doc.defaultView
  const markers = []
  const bulletByType = {
    disc: '•',
    circle: '◦',
    square: '▪',
    'disclosure-open': '▾',
    'disclosure-closed': '▸',
  }
  const alpha = (value, upper) => {
    let text = ''
    let count = value
    while (count > 0) {
      const remainder = (count - 1) % 26
      text = String.fromCharCode((upper ? 65 : 97) + remainder) + text
      count = Math.floor((count - 1) / 26)
    }
    return text
  }
  const roman = (value) => {
    const table = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]
    let count = value
    let text = ''
    for (const [amount, glyph] of table) {
      while (count >= amount) {
        text += glyph
        count -= amount
      }
    }
    return text
  }
  const listItems = editor.querySelectorAll('li')
  for (const item of listItems) {
    if (!isVisible(item)) continue
    const rect = item.getBoundingClientRect()
    if (rect.width < 1) continue
    if (item.classList.contains('mu-task-list-item')) {
      const input = item.querySelector('input[type="checkbox"]')
      if (input) {
        const inputRect = input.getBoundingClientRect()
        if (inputRect.width >= 1) {
          const style = view.getComputedStyle(input)
          const color = parseColor(style.borderTopColor) ?? parseColor(style.color) ?? [0, 0, 0, 0.6]
          markers.push({
            kind: 'checkbox',
            left: inputRect.left,
            top: inputRect.top,
            right: inputRect.right,
            bottom: inputRect.bottom,
            checked: input.checked,
            color,
            borderWidth: Math.max(1, parseFloat(style.borderTopWidth) || 1),
          })
        }
      }
      continue
    }
    const parent = item.parentElement
    const parentTag = parent ? parent.tagName.toLowerCase() : ''
    if (parentTag !== 'ul' && parentTag !== 'ol') continue
    const style = view.getComputedStyle(item)
    const listStyleType = style.listStyleType || (parentTag === 'ol' ? 'decimal' : 'disc')
    if (listStyleType === 'none') continue
    const fragment = fragments.find((frag) => item.contains(frag.element))
    if (!fragment) continue
    const fontSizePx = parseFloat(style.fontSize) || 16
    const cssFont = cssFontOf(style)
    const color = parseColor(style.color) ?? [0, 0, 0, 1]
    let text = null
    if (parentTag === 'ul') {
      text = bulletByType[listStyleType] ?? '•'
    } else {
      const ownValue = item.getAttribute('value')
      const listStart = Number(parent.getAttribute('start')) || 1
      const index =
        ownValue !== null
          ? Number(ownValue)
          : listStart + Array.prototype.indexOf.call(parent.children, item)
      if (/lower-alpha/.test(listStyleType)) text = `${alpha(index, false)}.`
      else if (/upper-alpha/.test(listStyleType)) text = `${alpha(index, true)}.`
      else if (/lower-roman/.test(listStyleType)) text = `${roman(index)}.`
      else if (/upper-roman/.test(listStyleType)) text = `${roman(index).toUpperCase()}.`
      else text = `${index}.`
    }
    const width = measureTextWidth(doc, text, cssFont)
    const paddingLeft = parseFloat(style.paddingLeft) || 0
    const borderLeft = parseFloat(style.borderLeftWidth) || 0
    const contentLeft = rect.left + borderLeft + paddingLeft
    markers.push({
      kind: 'label',
      text,
      left: contentLeft - width - fontSizePx * 0.35,
      top: fragment.top,
      bottom: fragment.bottom,
      baseline: fragment.baseline,
      fontSize: fontSizePx * PX_TO_PT,
      color,
      fontParts: fontStyleParts(style, item),
    })
  }
  return markers
}

async function buildModel(doc, editor) {
  const view = doc.defaultView
  const fontsNeeded = new Set()
  const widgetRoots = new Set()
  const flow = []

  // 1) 先把要整体栅格化的元素圈出来
  const widgetJobs = []
  for (const selector of WIDGET_SELECTORS) {
    for (const element of editor.querySelectorAll(selector)) {
      if (!isVisible(element)) continue
      if (isInsideWidget(element, widgetRoots)) continue
      if (element.closest('.mu-hide') && !element.matches('.mu-math-render')) continue
      const rect = element.getBoundingClientRect()
      if (rect.width < 1 || rect.height < 1) continue
      widgetRoots.add(element)
      widgetJobs.push(element)
    }
  }
  for (const element of widgetJobs) {
    const image = await rasterizeWidget(doc, element)
    if (!image) continue
    flow.push({
      kind: 'image',
      top: image.rect.top,
      bottom: image.rect.bottom,
      left: image.rect.left,
      right: image.rect.right,
      dataUrl: image.dataUrl,
    })
  }

  // 2) 普通图片
  for (const image of editor.querySelectorAll('img')) {
    if (!isVisible(image) || isInsideWidget(image, widgetRoots)) continue
    const raster = await imageToDataUrl(doc, image)
    if (!raster) continue
    flow.push({
      kind: 'image',
      top: raster.rect.top,
      bottom: raster.rect.bottom,
      left: raster.rect.left,
      right: raster.rect.right,
      dataUrl: raster.dataUrl,
    })
  }

  // 3) 正文文字
  const walker = doc.createTreeWalker(editor, NodeFilter.SHOW_TEXT)
  let node = walker.nextNode()
  while (node) {
    const element = node.parentElement
    if (element) {
      const style = view.getComputedStyle(element)
      flow.push(...buildTextFragments(doc, node, element, style, widgetRoots, fontsNeeded))
    }
    node = walker.nextNode()
  }

  // 4) 装饰（背景、边框、分隔线）与列表标记
  const decorations = collectDecorations(doc, editor, widgetRoots)
  const markers = collectMarkers(doc, editor, flow)
  for (const marker of markers) {
    if (marker.kind === 'label') {
      const fontKey = classifyChar(marker.text.codePointAt(0), marker.fontParts)
      if (fontKey) fontsNeeded.add(fontKey)
    }
    const fontSizePx = marker.fontSize ? marker.fontSize / PX_TO_PT : 16
    if (marker.kind === 'label' && marker.top === undefined) {
      marker.top = marker.baseline - fontSizePx * 0.8
      marker.bottom = marker.baseline + fontSizePx * 0.2
    }
    if (marker.bottom === undefined) marker.bottom = marker.top + 12
    flow.push(marker)
  }

  // 5) 同一行里的粗体/行内代码/小号字体的行盒 top 会差好几个像素，
  //    但基线是对齐的：文字按基线、块元素按顶部排序，再做 4px 分桶，保证阅读顺序稳定。
  const sortKey = (item) => {
    if (item.kind === 'text' || item.kind === 'label') return item.baseline
    if (item.kind === 'checkbox') return item.top + (item.bottom - item.top) / 2
    return item.top
  }
  const sortByPosition = (a, b) =>
    Math.round(sortKey(a) / 4) - Math.round(sortKey(b) / 4) || a.left - b.left || a.top - b.top
  flow.sort(sortByPosition)

  const allTop = Math.min(
    ...flow.map((item) => item.top),
    ...decorations.map((item) => (item.kind === 'line' ? item.y : item.top)),
  )
  const allBottom = Math.max(
    ...flow.map((item) => item.bottom),
    ...decorations.map((item) => (item.kind === 'line' ? item.y : item.bottom)),
  )

  return {
    flow,
    decorations,
    fontsNeeded,
    top: Number.isFinite(allTop) ? allTop : 0,
    bottom: Number.isFinite(allBottom) ? allBottom : 0,
  }
}

/* ── 分页与绘制 ─────────────────────────────────────────────── */

function isHeadingItem(item) {
  return Boolean(item && item.kind === 'text' && /^H[1-6]$/.test(item.element?.tagName || ''))
}

function paginate(model) {
  const pages = []
  const flow = model.flow
  let pageStart = model.top
  pages.push(pageStart)
  for (let index = 0; index < flow.length; index += 1) {
    const item = flow[index]
    const height = item.bottom - item.top
    if (height > PAGE_CONTENT_HEIGHT_PX - 8) {
      if (item.top > pageStart + 1) {
        pageStart = item.top
        pages.push(pageStart)
      }
      continue
    }
    if (item.bottom - pageStart > PAGE_CONTENT_HEIGHT_PX) {
      if (item.top <= pageStart) continue
      // 别把标题留在上一页页脚：标题和它的下一段要一起换页
      let newStart = item.top
      let back = index - 1
      while (back >= 0 && isHeadingItem(flow[back])) {
        newStart = Math.min(newStart, flow[back].top)
        back -= 1
      }
      if (newStart > pageStart) {
        pageStart = newStart
        pages.push(pageStart)
      }
    }
  }
  return pages
}

function drawDecorations(pdf, model, pageStart) {
  const pageEnd = pageStart + PAGE_CONTENT_HEIGHT_PX
  const xPt = (x) => MARGIN_PT + x * PX_TO_PT
  const yPt = (y) => MARGIN_PT + (y - pageStart) * PX_TO_PT
  const wPt = (w) => w * PX_TO_PT
  for (const item of model.decorations) {
    if (item.kind === 'line') {
      if (item.y < pageStart || item.y > pageEnd) continue
      const color = blendToWhite(item.color)
      pdf.setDrawColor(color[0], color[1], color[2])
      pdf.setLineWidth(wPt(item.width))
      pdf.line(xPt(item.x1), yPt(item.y), xPt(item.x2), yPt(item.y))
      continue
    }
    const top = Math.max(item.top, pageStart)
    const bottom = Math.min(item.bottom, pageEnd)
    if (bottom <= top) continue
    if (item.kind === 'fill') {
      const color = blendToWhite(item.color)
      pdf.setFillColor(color[0], color[1], color[2])
      const x = xPt(item.left)
      const y = yPt(top)
      const width = wPt(item.right - item.left)
      const height = wPt(bottom - top)
      if (item.radius > 0.5 && top === item.top && bottom === item.bottom) {
        const radius = wPt(Math.min(item.radius, (item.right - item.left) / 2, (item.bottom - item.top) / 2))
        pdf.roundedRect(x, y, width, height, radius, radius, 'F')
      } else {
        pdf.rect(x, y, width, height, 'F')
      }
      continue
    }
    if (item.kind === 'border') {
      for (const border of item.borders) {
        const color = blendToWhite(border.color)
        pdf.setDrawColor(color[0], color[1], color[2])
        pdf.setLineWidth(wPt(border.width))
        const inset = border.width / 2
        if (border.side === 'Top' && item.top >= pageStart) {
          pdf.line(xPt(item.left), yPt(item.top + inset), xPt(item.right), yPt(item.top + inset))
        } else if (border.side === 'Bottom' && item.bottom <= pageEnd) {
          pdf.line(xPt(item.left), yPt(item.bottom - inset), xPt(item.right), yPt(item.bottom - inset))
        } else if (border.side === 'Left') {
          pdf.line(xPt(item.left + inset), yPt(top), xPt(item.left + inset), yPt(bottom))
        } else if (border.side === 'Right') {
          pdf.line(xPt(item.right - inset), yPt(top), xPt(item.right - inset), yPt(bottom))
        }
      }
    }
  }
}

/**
 * 画一段文字，并用 PDF 的字符间距（Tc）把宽度对齐到浏览器里量到的宽度。
 * 内嵌字体和系统字体的字宽不可能完全一样（中英混排时更明显），
 * 不对齐的话后一个行内元素会被叠上一两个像素。
 */
function drawTextRun(pdf, text, xPt, yPt, targetWidthPt, url) {
  pdf.setCharSpace(0)
  const natural = pdf.getTextWidth(text)
  const count = [...text].length
  let charSpace = 0
  if (count > 1) {
    charSpace = (targetWidthPt - natural) / (count - 1)
    // 极端值不参与修正（比如字体回退导致量不准），避免把文字压扁/撑飞
    if (!Number.isFinite(charSpace) || Math.abs(charSpace) > 3) charSpace = 0
  }
  const options = { baseline: 'alphabetic', charSpace }
  if (url) {
    try {
      pdf.textWithLink(text, xPt, yPt, { ...options, url })
    } catch {
      pdf.text(text, xPt, yPt, options)
    }
  } else {
    pdf.text(text, xPt, yPt, options)
  }
  pdf.setCharSpace(0)
}

function drawFlowItem(pdf, item, pageStart) {
  const xPt = (x) => MARGIN_PT + x * PX_TO_PT
  const yPt = (y) => MARGIN_PT + (y - pageStart) * PX_TO_PT
  const wPt = (w) => w * PX_TO_PT
  if (item.kind === 'image') {
    let width = wPt(item.right - item.left)
    let height = wPt(item.bottom - item.top)
    const maxHeight = PAGE_CONTENT_HEIGHT_PT
    if (height > maxHeight) {
      const scale = maxHeight / height
      width *= scale
      height = maxHeight
    }
    pdf.addImage(item.dataUrl, 'PNG', xPt(item.left), yPt(item.top), width, height, undefined, 'FAST')
    return
  }
  if (item.kind === 'checkbox') {
    const color = blendToWhite(item.color)
    pdf.setDrawColor(color[0], color[1], color[2])
    pdf.setLineWidth(wPt(item.borderWidth))
    const x = xPt(item.left)
    const y = yPt(item.top)
    const size = wPt(item.right - item.left)
    pdf.rect(x, y, size, size, 'S')
    if (item.checked) {
      pdf.setLineWidth(wPt(1.5))
      pdf.line(x + size * 0.2, y + size * 0.55, x + size * 0.42, y + size * 0.78)
      pdf.line(x + size * 0.42, y + size * 0.78, x + size * 0.82, y + size * 0.22)
    }
    return
  }
  if (item.kind === 'label') {
    const color = blendToWhite(item.color)
    pdf.setTextColor(color[0], color[1], color[2])
    const fontKey = classifyChar(item.text.codePointAt(0), item.fontParts) ?? 'scRegular'
    const face = fontFaceOf(fontKey)
    pdf.setFont(face.family, face.style)
    pdf.setFontSize(item.fontSize)
    pdf.setCharSpace(0)
    pdf.text(item.text, xPt(item.left), yPt(item.baseline), { baseline: 'alphabetic' })
    return
  }
  if (item.kind !== 'text') return
  const color = blendToWhite(item.color)
  pdf.setTextColor(color[0], color[1], color[2])
  for (const run of item.runs) {
    if (run.fontKey) {
      const face = fontFaceOf(run.fontKey)
      pdf.setFont(face.family, face.style)
      pdf.setFontSize(item.fontSize)
      const widthPt = (run.right - run.left) * PX_TO_PT
      drawTextRun(pdf, run.text, xPt(run.left), yPt(item.baseline), widthPt, item.linkUrl)
    } else if (run.image) {
      const width = wPt(run.image.widthPx)
      const height = wPt(run.image.heightPx)
      const x = xPt(run.left)
      const y = yPt(item.baseline - run.image.baselinePx)
      pdf.addImage(run.image.dataUrl, 'PNG', x, y, width, height, undefined, 'FAST')
    }
  }
  if (item.underline || item.strike) {
    pdf.setDrawColor(color[0], color[1], color[2])
    pdf.setLineWidth(wPt(1))
    const left = xPt(item.left)
    const right = xPt(item.right)
    if (item.underline) {
      const y = yPt(item.baseline + item.fontSize / PX_TO_PT * 0.12)
      pdf.line(left, y, right, y)
    }
    if (item.strike) {
      const y = yPt(item.baseline - item.fontSize / PX_TO_PT * 0.3)
      pdf.line(left, y, right, y)
    }
  }
}

/** mermaid / vega / 公式是异步渲染的：等它们的容器里真的出现内容再量尺寸。 */
async function waitForRenderedWidgets(doc, timeoutMs = 4000) {
  const startedAt = performance.now()
  for (;;) {
    const placeholders = doc.querySelectorAll(
      'figure.mu-diagram-block .mu-diagram-preview, figure.mu-html-block .mu-html-preview',
    )
    let pending = false
    for (const element of placeholders) {
      if (element.childElementCount === 0 && (element.textContent || '').trim() === '') {
        pending = true
        break
      }
    }
    if (!pending || performance.now() - startedAt > timeoutMs) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

/* ── 入口 ───────────────────────────────────────────────────── */

/** 舞台就绪后提取排版模型（等资源、等控件栅格化、再多跑一拍布局）。 */
async function prepareStage(stage) {
  await waitForAssets(stage.doc)
  await nextFrame(stage.doc)
  // 布局稳定后再量尺寸
  await new Promise((resolve) => setTimeout(resolve, 80))
  await waitForRenderedWidgets(stage.doc)
  return buildModel(stage.doc, stage.root)
}

/** 元素里可见文字的长度，用于比对源与快照。 */
function textLengthOf(element) {
  return element && typeof element.textContent === 'string' ? element.textContent.trim().length : 0
}

/** 源编辑器 / 克隆舞台 / 提取结果三方的规模，供完整性判断与诊断日志使用。 */
function snapshotStats(source, stage, model, beforeLength, afterLength) {
  let textItems = 0
  for (const item of model.flow) {
    if (item.kind === 'text') textItems += 1
  }
  return {
    sourceLength: textLengthOf(source),
    stageLength: textLengthOf(stage.root),
    textItems,
    sourceLengthBeforeSnapshot: beforeLength,
    sourceLengthAfterStage: afterLength,
  }
}

/**
 * 生成文字版 PDF。
 * @param {{ element?: HTMLElement, name?: string }} options
 * @returns {Promise<{ blob: Blob, pages: number, filename: string, engine: 'text' }>}
 */
export async function exportTextPdf(options = {}) {
  const startedAt = performance.now()
  const source = options.element || document.getElementById('editor')
  if (!source) throw new Error('no document element to export')
  const filename = `${options.name || 'document'}.pdf`
  // 先等编辑器当前这波渲染安静下来：大文件刚打开就点导出时，源 DOM 可能只有开头几个块。
  const settle = await waitForStableSource(source)

  let stage
  try {
    let model
    let stats
    let attempts = 0
    let rebuilds = 0
    // 分块渲染之间存在静默窗口：只要「源还在长内容」就继续重拍（用总时长兜底），
    // 而「没在长却残缺」最多重拍 2 次——避免在图文为主的正常文档上白等。
    const retryDeadline = startedAt + 20_000
    for (;;) {
      attempts += 1
      const beforeLength = textLengthOf(source)
      stage = createStage(source.outerHTML)
      model = await prepareStage(stage)
      // 等图片 / 控件这几秒里，编辑器可能已经把剩下的块补上了 —— 源变长就说明刚才的快照是旧的。
      const afterLength = textLengthOf(source)
      stats = snapshotStats(source, stage, model, beforeLength, afterLength)
      const stale = isSourceStillGrowing(beforeLength, afterLength)
      const incomplete = isSnapshotIncomplete(stats)
      if (!stale && !incomplete) break

      const budgetGone = attempts >= 12 || performance.now() > retryDeadline
      if (budgetGone) {
        if (incomplete) {
          // 等满多次仍然残缺：此时退回栅格版也只会有同样的残缺内容，
          // 所以直接报错让用户重试，而不是悄悄产出半份 PDF。
          const error = new Error(
            `PDF snapshot incomplete (source ${stats.sourceLength} chars, snapshot ${stats.stageLength} chars, ` +
              `${stats.textItems} text items) — the editor was still rendering; export again`,
          )
          error.code = 'PDF_SNAPSHOT_INCOMPLETE'
          throw error
        }
        break
      }
      // 重拍：丢掉这一份，等编辑器稳定后重新克隆。
      stage.frame.remove()
      stage = undefined
      await waitForStableSource(source, { quietMs: 240, timeoutMs: 4000 })
      rebuilds += 1
    }

    if (model.flow.length === 0) throw new Error('document has no printable content')
    const extractedAt = performance.now()

    const pages = paginate(model)
    const { jsPDF } = await import('jspdf')
    const pdf = new jsPDF({ unit: 'pt', format: 'a4', compress: true })
    pdf.setProperties({ title: options.name || 'document' })
    model.fontsNeeded.add('scRegular')
    await installFonts(pdf, model.fontsNeeded)
    for (let index = 0; index < pages.length; index += 1) {
      if (index > 0) pdf.addPage('a4', 'portrait')
      drawDecorations(pdf, model, pages[index])
      for (const item of model.flow) {
        if (item.bottom <= pages[index] || item.top >= pages[index] + PAGE_CONTENT_HEIGHT_PX) continue
        drawFlowItem(pdf, item, pages[index])
      }
      if (pages.length > 1) {
        // 页脚页码（放在下边距里，不占正文区域）
        const face = fontFaceOf('scRegular')
        pdf.setFont(face.family, face.style)
        pdf.setFontSize(8)
        pdf.setTextColor(150, 150, 150)
        pdf.text(`${index + 1} / ${pages.length}`, A4_WIDTH_PT / 2, A4_HEIGHT_PT - 20, { align: 'center', charSpace: 0 })
      }
    }
    if (globalThis.__dshmktPdfDebug) {
      console.info('[pdf-text] timings', {
        extract: Math.round(extractedAt - startedAt),
        fontsAndDraw: Math.round(performance.now() - extractedAt),
        total: Math.round(performance.now() - startedAt),
        pages: pages.length,
        flowItems: model.flow.length,
        images: model.flow.filter((item) => item.kind === 'image').length,
        settleMs: settle.waitedMs,
        settleStable: settle.stable,
        rebuilds,
        ...stats,
      })
    }
    return { blob: pdf.output('blob'), pages: pages.length, filename, engine: 'text' }
  } finally {
    stage?.frame.remove()
  }
}
