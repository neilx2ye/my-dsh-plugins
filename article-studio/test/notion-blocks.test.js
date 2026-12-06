import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  blocksToMarkdown,
  markdownToModels,
  modelKey,
  modelToNotionBlock,
  notionBlockToModel,
  parseInline,
  segmentsToMarkdown,
} from '../lib/notion-blocks.js'

test('inline Markdown round-trips through annotated segments', () => {
  const source = '普通 **粗体** 与 *斜体*、`代码`、~~删除~~、[链接](https://example.com)。'
  const segments = parseInline(source)
  assert.equal(segmentsToMarkdown(segments), source)
  assert.equal(segments.some((segment) => segment.bold), true)
  assert.equal(segments.some((segment) => segment.italic), true)
  assert.equal(segments.some((segment) => segment.code), true)
  assert.equal(segments.some((segment) => segment.strike), true)
  assert.equal(segments.some((segment) => segment.href === 'https://example.com'), true)
})

test('Markdown parses into the block types Notion uses', () => {
  const models = markdownToModels([
    '# 一级标题',
    '',
    '第一段，**加粗**。',
    '',
    '- 项目一',
    '- 项目二',
    '',
    '1. 第一步',
    '',
    '> 引用一行',
    '',
    '```js',
    'console.log(1)',
    '```',
    '',
    '---',
    '',
    '![外链](https://example.com/a.png)',
    '![已有块](notion-image:00000000-0000-4000-8000-000000000001)',
  ].join('\n'))
  assert.deepEqual(models.map((model) => model.type), [
    'heading_1', 'paragraph', 'bulleted_list_item', 'bulleted_list_item', 'numbered_list_item',
    'quote', 'code', 'divider', 'image', 'image',
  ])
  assert.equal(models[6].language, 'javascript')
  assert.equal(models[8].kind, 'external')
  assert.equal(models[9].kind, 'file')
})

test('a page body renders back to Markdown', () => {
  const models = markdownToModels('# 标题\n\n正文 **粗体**。\n\n- 一\n- 二\n\n```js\nlet a = 1\n```')
  const blocks = models.map((model) => modelToNotionBlock(model))
  const roundTripModels = blocks.map((block) => notionBlockToModel(block))
  assert.deepEqual(roundTripModels.map(modelKey), models.map(modelKey))
  const markdown = blocksToMarkdown(roundTripModels.map((model) => ({ model })))
  assert.match(markdown, /^# 标题/)
  assert.match(markdown, /- 一\n- 二/)
  assert.match(markdown, /```js/)
})

test('empty documents and lone images are safe', () => {
  assert.deepEqual(markdownToModels(''), [])
  assert.equal(blocksToMarkdown([]), '')
  const models = markdownToModels('![图](https://example.com/x.png)')
  const markdown = blocksToMarkdown(models.map((model) => ({ model })))
  assert.equal(markdown, '![图](https://example.com/x.png)')
})