import assert from 'node:assert/strict'
import test from 'node:test'

import {
  FLOAT_TOOLBAR_NAMES,
  installSingleFloatToolbar,
  toolbarsToHide,
} from '../src/renderer/float-toolbars.js'

/** 最小 muya 替身：只实现本模块用到的 on('muya-float')。 */
function fakeMuya() {
  const listeners = []
  return {
    on(event, listener) {
      if (event === 'muya-float') listeners.push(listener)
    },
    emit(float, visible) {
      for (const listener of listeners) listener(float, visible)
    },
  }
}

function fakeFloat(name) {
  const float = {
    name,
    hideCalls: 0,
    hide() {
      float.hideCalls += 1
    },
  }
  return float
}

const isTransformer = (float) => float?.name === 'transformer'

test('the name list covers toolbars but not menus', () => {
  for (const name of ['mu-format-picker', 'mu-image-toolbar', 'mu-table-column-tools', 'mu-preview-tools', 'mu-link-tools']) {
    assert.equal(FLOAT_TOOLBAR_NAMES.has(name), true, `${name} 应该参与互斥`)
  }
  for (const name of ['mu-quick-insert', 'mu-front-menu', 'mu-table-bar-tools', 'mu-emoji-picker', 'transformer']) {
    assert.equal(FLOAT_TOOLBAR_NAMES.has(name), false, `${name} 不应该参与互斥`)
  }
})

test('toolbarsToHide skips the incoming toolbar itself', () => {
  const first = {}
  const second = {}
  // 同一个工具条会重复收到 show，不能把自己收掉（会刚显示就消失）
  assert.deepEqual(toolbarsToHide(new Set([first]), first), [])
  assert.deepEqual(toolbarsToHide(new Set([first, second]), first), [second])
})

test('showing a toolbar hides the previous one, repeated show does not hide itself', () => {
  const muya = fakeMuya()
  installSingleFloatToolbar(muya, isTransformer)
  const format = fakeFloat('mu-format-picker')
  const preview = fakeFloat('mu-preview-tools')

  muya.emit(format, true)
  assert.equal(format.hideCalls, 0)

  // muya 的 click / keyup 会重复触发同一个工具条的 show：不能收掉自己
  muya.emit(format, true)
  assert.equal(format.hideCalls, 0)

  muya.emit(preview, true)
  assert.equal(format.hideCalls, 1)
  assert.equal(preview.hideCalls, 0)

  // 已经收起的工具条不会重复 hide
  muya.emit(format, true)
  assert.equal(preview.hideCalls, 1)
  assert.equal(format.hideCalls, 1)
})

test('hidden toolbars drop out of the visible set', () => {
  const muya = fakeMuya()
  installSingleFloatToolbar(muya, isTransformer)
  const format = fakeFloat('mu-format-picker')
  const table = fakeFloat('mu-table-column-tools')
  muya.emit(format, true)
  muya.emit(format, false)
  muya.emit(table, true)
  assert.equal(format.hideCalls, 0)
})

test('menus are ignored: they neither hide toolbars nor get hidden', () => {
  const muya = fakeMuya()
  installSingleFloatToolbar(muya, isTransformer)
  const format = fakeFloat('mu-format-picker')
  const quickInsert = fakeFloat('mu-quick-insert')
  muya.emit(format, true)
  muya.emit(quickInsert, true)
  assert.equal(format.hideCalls, 0)
  assert.equal(quickInsert.hideCalls, 0)
})

test('image toolbar keeps the resize handles, other toolbars collapse them', () => {
  const muya = fakeMuya()
  installSingleFloatToolbar(muya, isTransformer)
  const transformer = fakeFloat('transformer')
  const imageToolbar = fakeFloat('mu-image-toolbar')
  const format = fakeFloat('mu-format-picker')

  muya.emit(transformer, true)
  muya.emit(imageToolbar, true)
  // 点击图片时工具条和缩放手柄要同时存在
  assert.equal(imageToolbar.hideCalls, 0)
  assert.equal(transformer.hideCalls, 0)

  // 切到别的工具条（例如重新选字）时，手柄也要收起
  muya.emit(format, true)
  assert.equal(imageToolbar.hideCalls, 1)
  assert.equal(transformer.hideCalls, 1)
  assert.equal(format.hideCalls, 0)
})
