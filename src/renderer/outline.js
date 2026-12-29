/**
 * 文档大纲（渲染器侧）。
 *
 * 从渲染后的编辑器 DOM 里读出一级到六级标题，按文档顺序排成大纲；点条目滚动到对应标题。
 * 只统计 muya 的标题块（atx / setext）——原样 HTML 块里的 <h1> 不算文档结构，跳过。
 */

/** muya 的标题块：ATX（`#` 开头）和 Setext（`===` / `---` 下划线）。 */
const HEADING_SELECTOR = '.mu-atx-heading, .mu-setext-heading'

/**
 * 标签名 → 标题级别。
 * @param {string} tagName
 * @returns {number} 1..6；无法识别时返回 0
 */
export function headingLevel(tagName) {
  const match = /^H([1-6])$/i.exec(String(tagName ?? '').trim())
  return match ? Number(match[1]) : 0
}

/**
 * 清洗标题文字：压缩空白，并兜底去掉行首的 `#` 标记
 * （正常路径里标记在 `.mu-hide` 里，读 DOM 时已经剔除）。
 * @param {string} text
 * @returns {string}
 */
export function normalizeHeadingText(text) {
  return String(text ?? '')
    .replace(/^\s*#{1,6}\s+/, '')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 从编辑器 DOM 读出大纲条目（按文档顺序）。
 * @param {HTMLElement} editor
 * @returns {{ level: number, text: string, element: HTMLElement }[]}
 */
export function readOutline(editor) {
  if (!editor || typeof editor.querySelectorAll !== 'function') return []
  const entries = []
  for (const heading of editor.querySelectorAll(HEADING_SELECTOR)) {
    const level = headingLevel(heading.tagName)
    if (level === 0) continue
    // muya 把 Markdown 标记（`##` 等）放在 .mu-hide 里；克隆一份去掉再取文本，
    // 不能直接改原节点（会动到编辑器状态）。
    const clone = heading.cloneNode(true)
    for (const hidden of clone.querySelectorAll('.mu-hide')) hidden.remove()
    const text = normalizeHeadingText(clone.textContent)
    if (text.length === 0) continue
    entries.push({ level, text, element: heading })
  }
  return entries
}

/**
 * 每级标题的缩进像素：以文档里出现的最小级别为基准。
 * @param {number} level
 * @param {number} minLevel
 * @returns {number}
 */
export function outlineIndent(level, minLevel) {
  return Math.max(0, level - minLevel) * 12
}
