import assert from 'node:assert/strict'
import test from 'node:test'

import { classifyExternalChange } from '../src/renderer/external-change.js'
import { resolveMarkdownImagePath } from '../src/renderer/image-path.js'
import { isSnapshotIncomplete } from '../src/renderer/pdf-integrity.js'
import { waitForStableSource } from '../src/renderer/pdf-stage.js'

const BASE = 'http://127.0.0.1:65524/dsh-marktext/renderer/abcdef1234567890/index.html'
const TOKEN_PREFIX = 'http://127.0.0.1:65524/dsh-marktext/renderer/abcdef1234567890/'

test('relative image paths resolve against the tokenised renderer base', () => {
  assert.equal(resolveMarkdownImagePath('assets/a.png', BASE), `${TOKEN_PREFIX}assets/a.png`)
  assert.equal(resolveMarkdownImagePath('docs/demo.png', BASE), `${TOKEN_PREFIX}docs/demo.png`)
  assert.equal(resolveMarkdownImagePath('./assets/a.png', BASE), `${TOKEN_PREFIX}assets/a.png`)
  assert.equal(resolveMarkdownImagePath('assets/a b.png', BASE), `${TOKEN_PREFIX}assets/a%20b.png`)
  assert.equal(resolveMarkdownImagePath('assets/a.png?raw=1', BASE), `${TOKEN_PREFIX}assets/a.png?raw=1`)
})

test('the fake file:// prefix muya adds is stripped, real file URLs are not', () => {
  // muya 对非 http 图片会拼 file://，这里必须还原成相对路径
  assert.equal(resolveMarkdownImagePath('file://assets/a.png', BASE), `${TOKEN_PREFIX}assets/a.png`)
  assert.equal(resolveMarkdownImagePath('file://docs/demo.png', BASE), `${TOKEN_PREFIX}docs/demo.png`)
  // 真正的绝对路径（文档目录之外）保持原样：当前不支持，见 README 已知限制
  assert.equal(resolveMarkdownImagePath('file:///Users/me/a.png', BASE), 'file:///Users/me/a.png')
  assert.equal(resolveMarkdownImagePath('file://C:\\pics\\a.png', BASE), 'file://C:\\pics\\a.png')
})

test('external URLs and data URIs are left alone', () => {
  assert.equal(resolveMarkdownImagePath('https://example.com/a.png', BASE), 'https://example.com/a.png')
  assert.equal(resolveMarkdownImagePath('http://example.com/a.png', BASE), 'http://example.com/a.png')
  assert.equal(resolveMarkdownImagePath('data:image/png;base64,AAAA', BASE), 'data:image/png;base64,AAAA')
  assert.equal(resolveMarkdownImagePath('//cdn.example.com/a.png', BASE), '//cdn.example.com/a.png')
  assert.equal(resolveMarkdownImagePath('', BASE), '')
  assert.equal(resolveMarkdownImagePath(undefined, BASE), undefined)
})

test('external change classification drives auto-reload vs conflict banner', () => {
  // 版本没变 / 宿主没给版本：什么都不用做
  assert.equal(classifyExternalChange({ version: 'v1', currentVersion: 'v1', dirty: false }), 'none')
  assert.equal(classifyExternalChange({ version: '', currentVersion: 'v1', dirty: true }), 'none')
  assert.equal(classifyExternalChange({ currentVersion: 'v1', dirty: false }), 'none')
  assert.equal(classifyExternalChange(), 'none')

  // 文件不见了：提示，但下次轮询还会继续
  assert.equal(classifyExternalChange({ missing: true, version: 'v1', currentVersion: 'v1' }), 'missing')
  assert.equal(classifyExternalChange({ missing: true, dirty: true }), 'missing')

  // 版本变了：没有未保存修改就自动刷新，有就弹冲突横幅
  assert.equal(classifyExternalChange({ version: 'v2', currentVersion: 'v1', dirty: false }), 'reload')
  assert.equal(classifyExternalChange({ version: 'v2', currentVersion: 'v1', dirty: true }), 'conflict')
})

test('snapshot completeness guard catches a half-rendered editor', () => {
  // 文档本身很小：不做缺失判断，避免误伤
  assert.equal(isSnapshotIncomplete({ sourceLength: 120, stageLength: 120, textItems: 0 }), false)
  // 源里有正文，却一条文字都没提取到 —— 典型的「只抓到头部」
  assert.equal(isSnapshotIncomplete({ sourceLength: 12000, stageLength: 200, textItems: 0 }), true)
  // 正常快照
  assert.equal(isSnapshotIncomplete({ sourceLength: 12000, stageLength: 11800, textItems: 503 }), false)
  // 快照明显比源少一大截
  assert.equal(isSnapshotIncomplete({ sourceLength: 12000, stageLength: 3000, textItems: 40 }), true)
  // 边界：刚好六成
  assert.equal(isSnapshotIncomplete({ sourceLength: 1000, stageLength: 600, textItems: 10 }), false)
  assert.equal(isSnapshotIncomplete({ sourceLength: 1000, stageLength: 599, textItems: 10 }), true)
  assert.equal(isSnapshotIncomplete(), false)
  // markdown 很长、快照里的字却少得离谱：源 DOM 还没渲染完（即使源 DOM 本身也残缺）
  assert.equal(isSnapshotIncomplete({ sourceLength: 200, stageLength: 200, textItems: 0, expectedLength: 12000 }), true)
  assert.equal(isSnapshotIncomplete({ sourceLength: 200, stageLength: 200, textItems: 4, expectedLength: 12000 }), true)
  // 渲染到位后不该误报
  assert.equal(isSnapshotIncomplete({ sourceLength: 12000, stageLength: 11800, textItems: 500, expectedLength: 12000 }), false)
})

test('waitForStableSource waits for the editor to stop growing', async () => {
  // 模拟编辑器分批渲染：前几次采样规模还在涨
  let calls = 0
  const growing = {
    get textContent() {
      calls += 1
      return '字'.repeat(calls < 4 ? calls * 100 : 400)
    },
    querySelectorAll: () => ({ length: 10 }),
  }
  const result = await waitForStableSource(growing, { quietMs: 40, timeoutMs: 2000, intervalMs: 10 })
  assert.equal(result.stable, true)
  assert.ok(calls >= 4, '应当采样到渲染停止之后')

  // 已经完整的文档：很快返回稳定
  const settled = { textContent: 'x'.repeat(500), querySelectorAll: () => ({ length: 20 }) }
  const fast = await waitForStableSource(settled, { quietMs: 20, timeoutMs: 500, intervalMs: 5 })
  assert.equal(fast.stable, true)
  assert.ok(fast.waitedMs < 300, `已稳定的文档不应久等，实际 ${fast.waitedMs}ms`)
})

test('waitForStableSource keeps waiting while the editor is short of the markdown', async () => {
  // DOM 一直很稳定，但文字量远低于 markdown 长度的两成 —— 说明还没渲染完
  const stub = { textContent: '短'.repeat(100), querySelectorAll: () => ({ length: 5 }) }
  const result = await waitForStableSource(stub, { expectedChars: 10000, quietMs: 10, timeoutMs: 120, intervalMs: 10 })
  assert.equal(result.stable, false)

  // 文字量够了，稳定后立即返回
  const full = { textContent: '字'.repeat(3000), querySelectorAll: () => ({ length: 60 }) }
  const done = await waitForStableSource(full, { expectedChars: 10000, quietMs: 10, timeoutMs: 300, intervalMs: 10 })
  assert.equal(done.stable, true)
})
