/**
 * 导出快照的完整性判断。
 *
 * 编辑器是异步渲染的：刚打开一个大文件就点「PDF」，源 DOM 可能只渲染了开头几个块。
 * 导出器克隆的是 DOM 快照，所以会在毫不知情的情况下产出一份「只有头部」的 PDF（0.1.17 修）。
 *
 * 判断依据只比较**同一时刻**的源与快照，不用 markdown 长度当门槛——
 * 图片 / 链接 URL 会让 markdown 远长于渲染出的文字，那样会把「图文为主」的正常文档误判成残缺。
 */

/** 低于这个规模就认为文档本来就很小，不做「缺失」判断，避免误伤。 */
const MIN_TRUSTED_LENGTH = 400

/**
 * 快照是否明显缺失内容（源与快照同一时刻的文本量对比）。
 * @param {{ sourceLength?: number, stageLength?: number, textItems?: number }} input
 *   sourceLength 源编辑器文本长度；stageLength 克隆舞台的文本长度；textItems 提取到的文字条目数。
 * @returns {boolean}
 */
export function isSnapshotIncomplete(input) {
  const sourceLength = Number(input?.sourceLength) || 0
  const stageLength = Number(input?.stageLength) || 0
  const textItems = Number(input?.textItems) || 0
  if (sourceLength < MIN_TRUSTED_LENGTH) return false
  // 源里明明有字，却一条文字都没提取出来：几乎一定是快照残缺。
  if (textItems === 0) return true
  // 克隆体比源少了四成以上：渲染没跟上，或样式/内容加载不全。
  return stageLength < sourceLength * 0.6
}

/**
 * 从「拍快照」到「舞台就绪」这段时间里，源编辑器是否又长出了内容。
 *
 * 等图片的几秒里编辑器往往已经把剩下的块渲染出来了；如果源变长了，说明刚才的快照是旧的，
 * 应当重拍。这是识别「抢跑」最直接的信号，且不受 markdown 里图片/链接 URL 长度的影响。
 * @param {number} beforeLength 拍快照时源编辑器的文本长度
 * @param {number} afterLength 舞台就绪后源编辑器的文本长度
 * @returns {boolean}
 */
export function isSourceStillGrowing(beforeLength, afterLength) {
  const before = Number(beforeLength) || 0
  const after = Number(afterLength) || 0
  return after - before > 8
}
