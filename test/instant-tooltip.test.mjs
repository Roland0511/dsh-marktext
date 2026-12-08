import assert from 'node:assert/strict'
import test from 'node:test'

import { placeTooltip, splitTooltipText } from '../src/renderer/instant-tooltip.js'

test('tooltip text is split into label and shortcut', () => {
  // muya 的格式栏把快捷键写在 title 的第二行
  assert.deepEqual(splitTooltipText('Emphasize\n⌘+B'), { label: 'Emphasize', shortcut: '⌘+B' })
  assert.deepEqual(splitTooltipText('高亮\n⇧+⌘+H'), { label: '高亮', shortcut: '⇧+⌘+H' })
  // 顶栏按钮只有一行
  assert.deepEqual(splitTooltipText('保存 (⌘S)'), { label: '保存 (⌘S)', shortcut: '' })
  // 多行只留第一行做标题，其余都进快捷键位
  assert.deepEqual(splitTooltipText('Inline Math\n⇧+⌘+E\nextra'), { label: 'Inline Math', shortcut: '⇧+⌘+E extra' })
  // 空值 / 空白不产生提示
  assert.deepEqual(splitTooltipText(''), { label: '', shortcut: '' })
  assert.deepEqual(splitTooltipText('   \n  '), { label: '', shortcut: '' })
  assert.deepEqual(splitTooltipText(undefined), { label: '', shortcut: '' })
})

test('tooltip sits centered above the button', () => {
  const position = placeTooltip({
    anchor: { left: 100, top: 300, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 800 },
  })
  // left = 100 + 10 - 60；top = 300 - 24 - 8
  assert.deepEqual(position, { left: 50, top: 268, placement: 'top' })
})

test('tooltip is clamped inside the viewport on both edges', () => {
  const nearLeft = placeTooltip({
    anchor: { left: 0, top: 300, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 800 },
  })
  assert.deepEqual(nearLeft, { left: 6, top: 268, placement: 'top' })

  const nearRight = placeTooltip({
    anchor: { left: 1190, top: 300, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 800 },
  })
  // 1200 - 120 - 6
  assert.deepEqual(nearRight, { left: 1074, top: 268, placement: 'top' })
})

test('tooltip flips below the button when there is no room above', () => {
  const position = placeTooltip({
    anchor: { left: 100, top: 10, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 800 },
  })
  // 上方放不下：top = 10 + 28 + 8
  assert.deepEqual(position, { left: 50, top: 46, placement: 'bottom' })
})

test('tooltip stays on screen even when the viewport is tiny', () => {
  const position = placeTooltip({
    anchor: { left: 100, top: 10, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 30 },
  })
  assert.deepEqual(position, { left: 50, top: 6, placement: 'bottom' })
})

test('tooltip respects custom gap and margin', () => {
  const position = placeTooltip({
    anchor: { left: 100, top: 300, width: 20, height: 28 },
    size: { width: 120, height: 24 },
    viewport: { width: 1200, height: 800 },
    gap: 4,
    margin: 12,
  })
  // top = 300 - 24 - 4
  assert.deepEqual(position, { left: 50, top: 272, placement: 'top' })
})

test('tooltip position is rounded to whole pixels', () => {
  const position = placeTooltip({
    anchor: { left: 100.4, top: 300.6, width: 20.2, height: 28 },
    size: { width: 121, height: 24 },
    viewport: { width: 1200, height: 800 },
  })
  assert.equal(Number.isInteger(position.left), true)
  assert.equal(Number.isInteger(position.top), true)
  assert.deepEqual(position, { left: 50, top: 269, placement: 'top' })
})
