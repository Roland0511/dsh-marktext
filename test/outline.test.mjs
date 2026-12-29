import assert from 'node:assert/strict'
import test from 'node:test'

import { headingLevel, normalizeHeadingText, outlineIndent, readOutline } from '../src/renderer/outline.js'

test('heading tags map to their level', () => {
  assert.equal(headingLevel('H1'), 1)
  assert.equal(headingLevel('h2'), 2)
  assert.equal(headingLevel('H6'), 6)
  assert.equal(headingLevel('H7'), 0)
  assert.equal(headingLevel('DIV'), 0)
  assert.equal(headingLevel(''), 0)
  assert.equal(headingLevel(undefined), 0)
})

test('heading text is cleaned: markers stripped, whitespace collapsed', () => {
  // 正常路径下 `##` 已在读 DOM 时从 .mu-hide 里剔除；这里是兜底
  assert.equal(normalizeHeadingText('## Why it feels different'), 'Why it feels different')
  assert.equal(normalizeHeadingText('  #   Intro  '), 'Intro')
  assert.equal(normalizeHeadingText('Why it feels different'), 'Why it feels different')
  // 词尾的 # 不该被当成标题标记
  assert.equal(normalizeHeadingText('C#'), 'C#')
  // 多余空白压成一个空格
  assert.equal(normalizeHeadingText('a\t\n  b'), 'a b')
  assert.equal(normalizeHeadingText(''), '')
  assert.equal(normalizeHeadingText(undefined), '')
})

test('outline indentation is relative to the smallest level in the document', () => {
  assert.equal(outlineIndent(2, 2), 0)
  assert.equal(outlineIndent(3, 2), 12)
  assert.equal(outlineIndent(4, 2), 24)
  // 比最小级别还小（理论上的异常数据）不产生负缩进
  assert.equal(outlineIndent(1, 2), 0)
})

test('readOutline returns cleaned headings in document order', () => {
  const heading = (tag, text) => ({
    tagName: tag,
    cloneNode: () => ({
      querySelectorAll: () => [],
      textContent: text,
    }),
  })
  const editor = {
    querySelectorAll: () => [
      heading('H2', '## Why it feels different'),
      heading('H3', '### Details'),
      heading('H2', '## FAQ'),
      heading('H2', '   '),
    ],
  }
  const entries = readOutline(editor)
  assert.deepEqual(
    entries.map((entry) => ({ level: entry.level, text: entry.text })),
    [
      { level: 2, text: 'Why it feels different' },
      { level: 3, text: 'Details' },
      { level: 2, text: 'FAQ' },
    ],
  )
  // 每个条目都带着原始标题元素，供点击跳转
  assert.equal(entries[0].element.tagName, 'H2')
  // 容错：没有编辑器 / 没有 querySelectorAll
  assert.deepEqual(readOutline(null), [])
  assert.deepEqual(readOutline({}), [])
})
