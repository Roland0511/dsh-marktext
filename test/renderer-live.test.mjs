import assert from 'node:assert/strict'
import test from 'node:test'

import { classifyExternalChange } from '../src/renderer/external-change.js'
import { resolveMarkdownImagePath } from '../src/renderer/image-path.js'
import { isSnapshotIncomplete, isSourceStillGrowing } from '../src/renderer/pdf-integrity.js'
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

  // 回归（0.1.17/0.1.18）：图文为主、文字很少的文档不能被误判成残缺。
  // 这份 1955 字符的截图文档渲染出 22 个块、5887px 高，但文字只有 213 字、12 条文字片段。
  assert.equal(isSnapshotIncomplete({ sourceLength: 213, stageLength: 213, textItems: 12 }), false)
  // 文字多、但 markdown 更长的「链接/图片很多」的文档同样不该误报
  assert.equal(isSnapshotIncomplete({ sourceLength: 900, stageLength: 880, textItems: 25 }), false)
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

  // 文字很少但已经稳定（图文为主）也要正常返回，不能因为字少就一直等
  const imageHeavy = { textContent: '短'.repeat(100), querySelectorAll: () => ({ length: 5 }) }
  const ok = await waitForStableSource(imageHeavy, { quietMs: 10, timeoutMs: 300, intervalMs: 10 })
  assert.equal(ok.stable, true)
})

test('isSourceStillGrowing catches content that appeared after the snapshot', () => {
  // 拍快照时只有头部 213 字，等舞台的几秒里补到了 14708 字 → 快照是旧的
  assert.equal(isSourceStillGrowing(213, 14708), true)
  assert.equal(isSourceStillGrowing(0, 3000), true)
  // 没有变化 → 快照是新鲜的
  assert.equal(isSourceStillGrowing(14708, 14708), false)
  assert.equal(isSourceStillGrowing(213, 213), false)
  // 容差：几像素级别的抖动不算长内容
  assert.equal(isSourceStillGrowing(100, 105), false)
  assert.equal(isSourceStillGrowing(), false)
})
