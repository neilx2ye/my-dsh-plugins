/**
 * One-way "upload this article to Notion".
 *
 * Local storage stays the source of truth. This module is only called when the
 * writer explicitly asks for a Notion copy: it finds (or creates) one database
 * under the configured parent page, converts the Markdown body to blocks,
 * uploads local pictures through Notion file uploads, and writes the page.
 *
 * The article keeps `notionPageId` locally; a second upload updates the same
 * page instead of creating a duplicate. Nothing is ever read back from Notion.
 */

import { NotionError, normalizeNotionId, notionPageUrl } from './notion.js'
import { markdownToModels, modelToNotionBlock } from './notion-blocks.js'
import { imageMime } from './media.js'

/** Properties used in the upload database. */
const PROPERTIES = Object.freeze({
  title: 'Name',
  style: 'Style',
  articleId: 'ArticleId',
})

/** Property schema for a database this module creates. */
function propertySchema() {
  return {
    [PROPERTIES.title]: { title: {} },
    [PROPERTIES.style]: { rich_text: {} },
    [PROPERTIES.articleId]: { rich_text: {} },
  }
}

/** A rich-text property value with chunks under the API limit. */
function richValue(value) {
  const text = String(value ?? '')
  const rich = []
  for (let offset = 0; offset < text.length; offset += 1_800) {
    rich.push({ type: 'text', text: { content: text.slice(offset, offset + 1_800) } })
  }
  return { rich_text: rich }
}

/** A title property value. */
function titleValue(value) {
  const text = String(value ?? '').slice(0, 2_000)
  return { title: text === '' ? [] : [{ type: 'text', text: { content: text } }] }
}

/** One-line explanation for a failed upload. */
export function explainPublishError(error) {
  if (error instanceof NotionError) {
    if (error.status === 401) return 'Notion token 无效或已撤销：请换一个新的 Internal Integration token。'
    if (error.status === 403) return 'Notion 拒绝了这次上传：请确认 Integration 已被授权访问目标页面，并拥有写入内容的能力。'
    if (error.status === 404) return 'Notion 找不到目标页面或数据库：请确认配置里的 ID 正确，且页面已经分享给这个 Integration。'
    if (error.status === 429) return 'Notion 限流了这次上传，稍后会自动重试。'
    return error.message
  }
  return error instanceof Error ? error.message : String(error)
}

/**
 * Create the uploader.
 * @param options - Notion client, database/page configuration, media store, logger.
 * @returns `publish(article)` plus a status snapshot.
 */
export function createNotionPublisher(options = {}) {
  const client = options.client
  const databaseId = normalizeNotionId(options.databaseId ?? '')
  const parentPageId = normalizeNotionId(options.parentPageId ?? '')
  const databaseTitle = typeof options.databaseTitle === 'string' && options.databaseTitle.trim() !== ''
    ? options.databaseTitle.trim()
    : 'Article Studio'
  const autoCreate = options.autoCreate !== false
  const media = options.media
  const logger = options.logger

  let database
  let schema
  let connecting
  let status = {
    configured: Boolean(client),
    connected: false,
    databaseId: '',
    databaseUrl: '',
    error: '',
  }

  /** Resolve the destination database, creating it when allowed. */
  async function connect() {
    if (database !== undefined) return database
    if (!client) throw new NotionError('Notion 上传尚未配置')
    if (typeof client.resolveToken === 'function' && (await client.resolveToken()) === '') {
      throw new NotionError('Notion 上传尚未配置：请设置 NOTION_TOKEN，或在插件配置的 notion 段填入 token。')
    }
    if (connecting !== undefined) return connecting
    connecting = (async () => {
      let resolved
      if (databaseId !== '') resolved = await client.retrieveDatabase(databaseId)
      else if (parentPageId !== '') {
        const blocks = await client.retrieveBlockChildren(parentPageId)
        const existing = blocks.find((block) => block?.type === 'child_database'
          && String(block.child_database?.title ?? '').trim() === databaseTitle)
        if (existing !== undefined) resolved = await client.retrieveDatabase(existing.id)
        else if (autoCreate) resolved = await client.createDatabase({ parentPageId, title: databaseTitle, properties: propertySchema() })
        else throw new NotionError(`父页面下没有名为 “${databaseTitle}” 的数据库，且 autoCreate 已关闭。`)
      } else {
        throw new NotionError('Notion 上传尚未配置：请在插件配置的 notion 段填入 parentPageId（或 databaseId）。')
      }
      schema = await ensureSchema(resolved)
      database = resolved
      status = {
        configured: true,
        connected: true,
        databaseId: resolved.id,
        databaseUrl: typeof resolved.url === 'string' && resolved.url !== '' ? resolved.url : notionPageUrl(resolved.id),
        error: '',
      }
      return resolved
    })()
    try {
      return await connecting
    } catch (error) {
      connecting = undefined
      status = { ...status, configured: Boolean(client), connected: false, error: explainPublishError(error) }
      throw error
    }
  }

  /** Verify the two non-title properties, adding them when missing. */
  async function ensureSchema(db) {
    const properties = db?.properties ?? {}
    const read = { ...PROPERTIES }
    const title = Object.entries(properties).find(([, value]) => value?.type === 'title')
    if (title !== undefined) read.title = title[0]
    const additions = {}
    for (const key of ['style', 'articleId']) {
      const name = read[key]
      const property = properties[name]
      if (property === undefined) additions[name] = { rich_text: {} }
      else if (property.type !== 'rich_text') {
        throw new NotionError(`数据库属性 “${name}” 的类型是 ${property.type}，上传需要 rich_text。请改一个名字或删掉这一列。`)
      }
    }
    if (Object.keys(additions).length > 0) db = await client.updateDatabase(db.id, { properties: additions })
    return read
  }

  /** Build the page properties for one article. */
  function propertiesFor(article) {
    return {
      [schema.title]: titleValue(article.title),
      [schema.style]: richValue(JSON.stringify(article.style)),
      [schema.articleId]: richValue(article.id),
    }
  }

  /** Turn one local picture Markdown node into a Notion file-upload block. */
  async function uploadLocalImage(model) {
    if (media === undefined || typeof media.read !== 'function') {
      throw new NotionError('本地图片存储不可用，无法上传文章里的插图')
    }
    const bytes = await media.read(model.mediaKey)
    if (bytes === undefined) throw new NotionError(`找不到插图文件：${model.mediaKey}`)
    const contentType = imageMime(model.mediaKey)
    if (contentType === undefined) throw new NotionError(`不支持的插图格式：${model.mediaKey}`)
    const extension = model.mediaKey.split('.').pop()
    const filename = `article-${model.mediaKey.slice(0, 8)}.${extension}`
    const upload = await client.createFileUpload({ filename, contentType })
    if (typeof upload?.id !== 'string' || typeof upload?.upload_url !== 'string') {
      throw new NotionError('Notion 没有返回文件上传地址')
    }
    await client.sendFileUpload(upload.upload_url, bytes, contentType, filename)
    model.kind = 'upload'
    model.uploadId = upload.id
    delete model.mediaKey
  }

  /** Convert the article body to blocks, uploading pictures on the way. */
  async function buildBlocks(article) {
    const models = markdownToModels(article.text)
    for (const model of models) {
      if (model.type === 'image' && model.kind === 'local') await uploadLocalImage(model)
    }
    return models.map((model) => modelToNotionBlock(model)).filter(Boolean)
  }

  /** Delete every top-level block of a page. */
  async function clearPage(pageId) {
    const blocks = await client.retrieveBlockChildren(pageId)
    for (const block of blocks) await client.deleteBlock(block.id)
  }

  /** Append blocks in API-sized batches. */
  async function appendBlocks(pageId, blocks) {
    for (let index = 0; index < blocks.length; index += 100) {
      await client.appendBlockChildren(pageId, blocks.slice(index, index + 100), undefined)
    }
  }

  /**
   * Upload one article, creating or replacing its Notion page.
   * @param article - the local article object.
   * @returns `{ pageId, url, created }`.
   */
  async function publish(article) {
    await connect()
    const blocks = await buildBlocks(article)
    const properties = propertiesFor(article)
    let pageId = normalizeNotionId(article.notionPageId ?? '')
    let created = false
    if (pageId !== '') {
      try {
        await client.retrievePage(pageId)
      } catch (error) {
        // A page deleted or trashed in Notion no longer exists; create a fresh
        // copy instead of failing the upload.
        if (error?.status === 404) {
          pageId = ''
          created = true
        } else throw error
      }
    }
    if (pageId === '') {
      created = true
      const first = blocks.slice(0, 100)
      const rest = blocks.slice(100)
      const result = await client.createPage({
        parentDatabaseId: database.id,
        properties,
        children: first,
      })
      pageId = result.page.id
      if (rest.length > 0) await appendBlocks(pageId, rest)
      const url = typeof result.page.url === 'string' && result.page.url !== '' ? result.page.url : notionPageUrl(pageId)
      return { pageId, url, created }
    }
    await client.updatePage(pageId, { properties })
    await clearPage(pageId)
    await appendBlocks(pageId, blocks)
    return { pageId, url: notionPageUrl(pageId), created }
  }

  return {
    /** Resolve the destination without changing anything. */
    connect,
    publish,
    /** Connection snapshot for the panel. */
    status() {
      return { ...status }
    },
  }
}