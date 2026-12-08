/**
 * 浮动工具条互斥（渲染器侧）。
 *
 * muya 的格式栏、图片工具条、表格列工具条、html/math 预览工具条各自独立显隐：
 * 选中文字后再点图片，图片工具条会叠在格式栏旁边；再把鼠标移到 html 块上，预览工具条
 * 也会一起冒出来。这个模块监听 muya 的 `muya-float` 事件，在某个工具条刚显示时把其它
 * 工具条收起来，保证同一时刻只看到一个。
 *
 * 几个容易踩的点：
 *   · 同一个工具条会重复收到 show（muya 的 click / keyup 都会触发），不能把自己收掉；
 *   · 图片缩放手柄（muya 的 transformer）不是 BaseFloat，本来就要和图片工具条同时出现，
 *     所以它不参与互斥、也不会被「显示」事件连累；但切到别的工具条时要跟着收起；
 *   · 菜单类浮层（快速插入、段落菜单、表格行列菜单、emoji 选择器等）不在名单里，
 *     避免光标悬停时把正在操作的菜单误收掉。
 */

/** 同一时刻只保留一个的浮动工具条（值取自 muya 的 BaseFloat.name）。 */
export const FLOAT_TOOLBAR_NAMES = new Set([
  'mu-format-picker',
  'mu-image-toolbar',
  'mu-image-selector',
  'mu-table-column-tools',
  'mu-preview-tools',
  'mu-link-tools',
  'mu-footnote-tool',
])

/** 和缩放手柄共存的唯一工具条。 */
const IMAGE_TOOLBAR = 'mu-image-toolbar'

/**
 * 某个工具条显示时，需要收起的其它工具条。
 * 同一个工具条可能重复收到 show，必须跳过自己，否则会把自己刚显示的工具条收掉。
 * @template T
 * @param {Set<T>} shown - 当前可见的工具条
 * @param {T} incoming - 刚显示的工具条
 * @returns {T[]}
 */
export function toolbarsToHide(shown, incoming) {
  return [...shown].filter((other) => other !== incoming)
}

/**
 * 装上互斥逻辑。
 * @param {{ on: (event: string, listener: (float: any, visible: boolean) => void) => void }} muya
 * @param {(float: any) => boolean} isAuxiliary - 是否是「辅助浮层」（图片缩放手柄）
 * @returns {void}
 */
export function installSingleFloatToolbar(muya, isAuxiliary = () => false) {
  const shown = new Set()
  /** 图片缩放手柄不是 BaseFloat，单独记一下，切工具条时收掉。 */
  let auxiliary = null

  muya.on('muya-float', (float, visible) => {
    if (isAuxiliary(float)) {
      auxiliary = float
      return
    }
    if (!FLOAT_TOOLBAR_NAMES.has(float?.name)) return
    if (!visible) {
      shown.delete(float)
      return
    }
    for (const other of toolbarsToHide(shown, float)) other.hide()
    shown.add(float)
    if (float.name !== IMAGE_TOOLBAR) auxiliary?.hide?.()
  })
}
