/**
 * 工具栏即时提示（渲染器侧）。
 *
 * 选中文本后浮出的格式栏（muya 的 InlineFormatToolbar）把提示写在原生 `title` 上，
 * 顶栏的「引用 / 打印 / 保存」也是如此。Chromium 的原生提示要悬停约一秒才出现，
 * 工具栏是高频操作，这个延迟体感上就是「没有提示」。
 *
 * 这里接管界面 chrome 的 title：
 *   1. 指针一进入就弹出同文案的自绘气泡，不再等待；
 *   2. 同时摘掉 title —— 否则原生提示会晚约一秒再弹一次，和气泡叠在一起；
 *   3. 文案里的第二行是快捷键（muya 的格式栏用 `\n` 分隔），渲染成小胶囊。
 *
 * 只接管顶栏和 muya 的浮动工具栏；正文里链接 / 图片的 title 保持浏览器原生行为，
 * 不改动文档内容本身的交互。布局算法拆成纯函数，方便在 Node 里单测。
 */

/** 需要接管提示的界面区域：顶栏 + muya 的浮动工具栏（格式栏、图片/表格工具条……）。 */
const TIP_HOSTS = '#bar, .mu-float-wrapper'
/** 原 title 文案搬到这个属性：摘掉 title 之后，再次悬停仍有文案可用。 */
const TEXT_ATTR = 'data-dshmkt-tip'
const TIP_CLASS = 'dshmkt-instant-tip'
/** 气泡与按钮之间的间距。 */
const ANCHOR_GAP = 8
/** 气泡与视口边缘的最小间距。 */
const EDGE_MARGIN = 6

/**
 * 把 title 文案拆成「标题 + 快捷键」。
 *
 * muya 的格式栏写成 `"Emphasize\n⌘+B"`，其余工具栏通常只有一行。
 * @param {unknown} text - title 原文
 * @returns {{ label: string, shortcut: string }}
 */
export function splitTooltipText(text) {
  const lines = String(text ?? '').split('\n')
  const label = (lines.shift() ?? '').trim()
  const shortcut = lines.map((line) => line.trim()).filter(Boolean).join(' ')
  return { label, shortcut }
}

/** @param {number} value @param {number} min @param {number} max */
function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max)
}

/**
 * 计算气泡的 fixed 坐标。
 *
 * 默认贴在按钮上方：格式栏本身就在选区上方，气泡再往上走不会挡住选中的文字；
 * 上方放不下（选区在视口顶端）时翻到下方。水平方向以按钮中线对齐，并夹在视口内。
 * @param {{ anchor: { left: number, top: number, width: number, height: number }, size: { width: number, height: number }, viewport: { width: number, height: number }, gap?: number, margin?: number }} input
 * @returns {{ left: number, top: number, placement: 'top' | 'bottom' }}
 */
export function placeTooltip({ anchor, size, viewport, gap = ANCHOR_GAP, margin = EDGE_MARGIN }) {
  const maxLeft = Math.max(margin, viewport.width - size.width - margin)
  const left = clamp(anchor.left + anchor.width / 2 - size.width / 2, margin, maxLeft)
  const above = anchor.top - size.height - gap
  const below = anchor.top + anchor.height + gap
  const placement = above >= margin ? 'top' : 'bottom'
  const maxTop = Math.max(margin, viewport.height - size.height - margin)
  const top = clamp(placement === 'top' ? above : below, margin, maxTop)
  return { left: Math.round(left), top: Math.round(top), placement }
}

/**
 * 安装即时提示。幂等性由调用方保证（渲染器只在启动时调用一次）。
 * @param {Document} doc - 渲染器所在的 document
 * @returns {() => void} 卸载函数（测试用；页面生命周期内不需要调用）
 */
export function installInstantTooltip(doc = document) {
  const win = doc.defaultView
  if (!win || !doc.body) return () => {}

  const tip = doc.createElement('div')
  tip.className = TIP_CLASS
  // 气泡只是原生提示的视觉镜像，读屏交给元素的 aria-label。
  tip.setAttribute('aria-hidden', 'true')
  tip.hidden = true

  const label = doc.createElement('span')
  label.className = `${TIP_CLASS}-label`
  const shortcut = doc.createElement('kbd')
  shortcut.className = `${TIP_CLASS}-shortcut`
  tip.append(label, shortcut)
  doc.body.appendChild(tip)

  /** 当前气泡对应的元素；null 表示气泡没显示。 */
  let anchorEl = null

  function hide() {
    if (anchorEl === null) return
    anchorEl = null
    tip.hidden = true
  }

  function show(el, text) {
    const parts = splitTooltipText(text)
    if (parts.label.length === 0) {
      hide()
      return
    }
    label.textContent = parts.label
    shortcut.textContent = parts.shortcut
    shortcut.hidden = parts.shortcut.length === 0

    // 先量尺寸再定位，否则气泡会先在旧位置闪一帧。
    tip.hidden = false
    tip.style.visibility = 'hidden'
    tip.dataset.placement = 'top'
    const position = placeTooltip({
      anchor: el.getBoundingClientRect(),
      size: { width: tip.offsetWidth, height: tip.offsetHeight },
      viewport: { width: win.innerWidth, height: win.innerHeight },
    })
    tip.dataset.placement = position.placement
    tip.style.left = `${position.left}px`
    tip.style.top = `${position.top}px`
    tip.style.visibility = ''
    anchorEl = el
  }

  /** 指针下最近的「带提示的宿主元素」；不在工具栏里就返回 null。 */
  function findAnchoredElement(target) {
    if (!(target instanceof win.Element)) return null
    const host = target.closest(TIP_HOSTS)
    if (!host) return null
    const el = target.closest(`[title], [${TEXT_ATTR}]`)
    return el && host.contains(el) ? el : null
  }

  /**
   * 把原生 title 收进 data 属性。
   * 浏览器只在解析到 title 的那一刻才记录「要弹原生提示」，所以第一次悬停摘掉它就够了；
   * 文案留一份在 data 属性上，之后 snabbdom 重建节点、或再次悬停时都还有得用。
   */
  function takeOverTitle(el) {
    const title = el.getAttribute('title')
    if (title === null) return
    if (title.length > 0) el.setAttribute(TEXT_ATTR, title)
    el.removeAttribute('title')
    // title 同时是这些图标的无障碍名称，摘掉后补一个等价的 aria-label。
    if (title.length > 0 && !el.hasAttribute('aria-label')) {
      el.setAttribute('aria-label', title.replace(/\s*\n\s*/g, ' '))
    }
  }

  /**
   * 每次真实移动都重新判定指针下的按钮。
   *
   * 用 mousemove 而不是 mouseover 驱动「显示」：DOM 重建（例如点完格式按钮换成 active
   * 节点）或滚动时，浏览器会补发 mouseover 而不带 mousemove；拿它当悬停会让气泡在
   * 点击后自己冒出来。mouseover 只负责接管 title，防止约一秒后的原生提示。
   */
  function onMouseMove(event) {
    // 按住鼠标拖拽（选字、拖图片）时不弹提示；顺手把可能残留的气泡收起。
    if (event.buttons !== 0) {
      hide()
      return
    }
    const el = findAnchoredElement(event.target)
    if (!el) {
      hide()
      return
    }
    takeOverTitle(el)
    if (el === anchorEl) return
    show(el, el.getAttribute(TEXT_ATTR) ?? '')
  }

  function onMouseOver(event) {
    // 只抢 title，不显示：补发的 mouseover 不能算悬停。
    const el = findAnchoredElement(event.target)
    if (el) takeOverTitle(el)
  }

  function onMouseOut(event) {
    if (anchorEl === null) return
    const next = event.relatedTarget
    // 指针还在同一个按钮内部（例如从图标移到图标内层）时不收起。
    if (next instanceof win.Node && anchorEl.contains(next)) return
    hide()
  }

  /** 点击、按键、滚动、失焦：气泡立刻收起，等下一次真实移动再出现。 */
  doc.addEventListener('mousemove', onMouseMove, true)
  doc.addEventListener('mouseover', onMouseOver, true)
  doc.addEventListener('mouseout', onMouseOut, true)
  doc.addEventListener('pointerdown', hide, true)
  doc.addEventListener('keydown', hide, true)
  doc.addEventListener('scroll', hide, true)
  doc.addEventListener('mouseleave', hide)
  win.addEventListener('resize', hide)
  win.addEventListener('blur', hide)

  return () => {
    doc.removeEventListener('mousemove', onMouseMove, true)
    doc.removeEventListener('mouseover', onMouseOver, true)
    doc.removeEventListener('mouseout', onMouseOut, true)
    doc.removeEventListener('pointerdown', hide, true)
    doc.removeEventListener('keydown', hide, true)
    doc.removeEventListener('scroll', hide, true)
    doc.removeEventListener('mouseleave', hide)
    win.removeEventListener('resize', hide)
    win.removeEventListener('blur', hide)
    tip.remove()
  }
}
