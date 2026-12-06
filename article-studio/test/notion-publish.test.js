import assert from 'node:assert/strict'
import { test } from 'node:test'

import { DEFAULT_STYLE } from '../lib/articles.js'
import { createNotionPublisher } from '../lib/notion-publish.js'
import { createFakeNotion } from './helpers/fake-notion.js'

/** A valid media key; only its shape matters to the media store. */
const IMAGE_KEY = `${'a'.repeat(64)}.png`

/** Build a publisher over the fake database with an in-memory media store. */
function build() {
  const fake = createFakeNotion()
  const media = {
    async read(key) {
      if (key !== IMAGE_KEY) return undefined
      return Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])
    },
  }
  const publisher = createNotionPublisher({
    client: fake.client,
    databaseId: fake.databaseId,
    media,
    logger: { warn: () => {} },
  })
  return { fake, publisher }
}

/** One local article with a picture. */
function article(overrides = {}) {
  return {
    id: 'a-0123456789ab',
    title: '上传测试',
    text: `# 标题\n\n正文 **粗体**。\n\n![插图](media/${IMAGE_KEY})`,
    style: { ...DEFAULT_STYLE },
    rev: 1,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...overrides,
  }
}

test('an upload creates one Notion page with blocks and pictures', async () => {
  const { fake, publisher } = build()
  const result = await publisher.publish(article())
  assert.equal(result.created, true)
  assert.match(result.pageId, /^[0-9a-f-]{36}$/u)
  assert.equal(fake.pages.size, 1)
  const page = fake.pages.get(result.pageId)
  assert.equal(page.properties.Name.title[0].text.content, '上传测试')
  assert.deepEqual(fake.body(result.pageId).map((block) => block.type), ['heading_1', 'paragraph', 'image'])
  const image = fake.body(result.pageId).find((block) => block.type === 'image')
  assert.equal(image.image.type, 'file_upload')
  assert.equal(fake.uploads.size, 1)
  assert.ok(fake.uploads.values().next().value.bytes.length > 0)
})

test('a second upload replaces the same page instead of duplicating it', async () => {
  const { fake, publisher } = build()
  const first = await publisher.publish(article())
  const second = await publisher.publish(article({
    notionPageId: first.pageId,
    title: '改名后',
    text: '新正文。',
  }))
  assert.equal(second.created, false)
  assert.equal(second.pageId, first.pageId)
  assert.equal(fake.pages.size, 1)
  assert.equal(fake.pages.get(first.pageId).properties.Name.title[0].text.content, '改名后')
  assert.deepEqual(fake.body(first.pageId).map((block) => block.type), ['paragraph'])
  assert.equal(fake.body(first.pageId)[0].paragraph.rich_text[0].text.content, '新正文。')
})

test('a missing local picture fails before the page is touched', async () => {
  const { fake, publisher } = build()
  const first = await publisher.publish(article())
  await assert.rejects(
    () => publisher.publish(article({ notionPageId: first.pageId, text: `正文。\n\n![缺图](media/${'b'.repeat(64)}.png)` })),
    /找不到插图/u,
  )
  assert.deepEqual(fake.body(first.pageId).map((block) => block.type), ['heading_1', 'paragraph', 'image'], 'the old copy is untouched')
})

test('a page deleted in Notion is created again on the next upload', async () => {
  const { fake, publisher } = build()
  const first = await publisher.publish(article())
  fake.pages.delete(first.pageId)
  const again = await publisher.publish(article({ notionPageId: first.pageId, text: '重新上传。' }))
  assert.equal(again.created, true)
  assert.notEqual(again.pageId, first.pageId)
  assert.deepEqual(fake.body(again.pageId).map((block) => block.type), ['paragraph'])
})