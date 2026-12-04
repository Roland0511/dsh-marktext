/**
 * 导出快照的完整性判断。
 *
 * 编辑器是异步渲染的：刚打开一个大文件就点「PDF」，源 DOM 可能只渲染了开头几个块。
 * 导出器克隆的是 DOM 快照，所以会在毫不知情的情况下产出一份「只有头部」的 PDF（大文件刚打开就导出时）。
 *
 * 判断依据有两个：
 *   · `expectedLength`（markdown 源长度）—— 渲染出来的文字至少要占到它的两成；
 *   · 源 DOM 与克隆快照的文本长度比对。
 * 抽成纯函数既方便单测，也方便导出链路复用。
 */

/** 低于这个规模就认为文档本来就很小，不做「缺失」判断，避免误伤。 */
const MIN_TRUSTED_LENGTH = 400
/** 渲染出的文字至少要达到 markdown 长度的这个比例，才算渲染到位。 */
const MIN_RENDERED_RATIO = 0.2

/**
 * 快照是否明显缺失内容。
 * @param {{ sourceLength?: number, stageLength?: number, textItems?: number, expectedLength?: number }} input
 *   sourceLength 源编辑器文本长度；stageLength 克隆舞台的文本长度；
 *   textItems 提取到的文字条目数；expectedLength markdown 源长度。
 * @returns {boolean}
 */
export function isSnapshotIncomplete(input) {
  const sourceLength = Number(input?.sourceLength) || 0
  const stageLength = Number(input?.stageLength) || 0
  const textItems = Number(input?.textItems) || 0
  const expectedLength = Number(input?.expectedLength) || 0

  // markdown 明明很长，快照里的字却少得离谱：源 DOM 还没渲染完。
  // 这一条不依赖 sourceLength，所以即使源 DOM 本身是残缺的也能抓到。
  if (expectedLength >= MIN_TRUSTED_LENGTH && stageLength < expectedLength * MIN_RENDERED_RATIO) return true

  if (sourceLength < MIN_TRUSTED_LENGTH) return false
  // 源里明明有字，却一条文字都没提取出来：几乎一定是快照残缺。
  if (textItems === 0) return true
  // 克隆体比源少了四成以上：渲染没跟上，或样式/内容加载不全。
  return stageLength < sourceLength * 0.6
}
