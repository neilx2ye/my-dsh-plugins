/**
 * An in-memory Notion API for the Host tests.
 *
 * It implements the narrow surface `lib/notion-store.js` uses and keeps the
 * page bodies as ordinary block objects, so tests can assert what the plugin
 * actually wrote instead of trusting the store's own cache.
 */

let counter = 0

/** A fresh identifer in the same shape Notion returns. */
function newId() {
  counter += 1
  return `00000000-0000-4000-8000-${String(counter).padStart(12, '0')}`
}

/** Deep clone that is safe for the JSON-shaped values in this fake. */
function clone(value) {
  return structuredClone(value)
}

/**
 * Build one fake Notion instance.
 * @returns client, database id, and inspection helpers.
 */
export function createFakeNotion() {
  const databaseId = newId()
  const parentPageId = newId()
  const database = {
    object: 'database',
    id: databaseId,
    title: [{ type: 'text', text: { content: 'Article Studio' } }],
    properties: {
      Name: { id: 'title', name: 'Name', type: 'title', title: {} },
      Style: { id: 'style', name: 'Style', type: 'rich_text', rich_text: {} },
      Rev: { id: 'rev', name: 'Rev', type: 'number', number: { format: 'number' } },
      Session: { id: 'session', name: 'Session', type: 'rich_text', rich_text: {} },
      Preview: { id: 'preview', name: 'Preview', type: 'rich_text', rich_text: {} },
      Chars: { id: 'chars', name: 'Chars', type: 'number', number: { format: 'number' } },
    },
  }
  /** pageId -> page object */
  const pages = new Map()
  /** parentId -> block list */
  const bodies = new Map()
  /** block id -> block */
  const blockIndex = new Map()
  /** parent page children (the database block lives here) */
  bodies.set(parentPageId, [{
    object: 'block',
    id: databaseId,
    type: 'child_database',
    child_database: { title: 'Article Studio' },
    has_children: false,
  }])
  /** uploadId -> bytes */
  const uploads = new Map()
  const calls = []

  /** Register one block array under a parent. */
  function setBody(parentId, blocks) {
    for (const block of blocks) {
      if (typeof block.id !== 'string') block.id = newId()
      block.has_children = false
      blockIndex.set(block.id, block)
    }
    bodies.set(parentId, blocks)
    return blocks
  }

  /** Clone one block for a read response. */
  function readBlock(block) {
    const copy = clone(block)
    if (copy.type === 'image' && copy.image?.type === 'file') {
      copy.image.file = { url: `https://images.example/${copy.id}.png`, expiry_time: new Date(Date.now() + 3_600_000).toISOString() }
    }
    copy.has_children = false
    return copy
  }

  const client = {
    configured: true,

    async request(path, requestOptions = {}) {
      const match = /^\/blocks\/([^/]+)\/children$/u.exec(path)
      if (match) {
        const size = Number(requestOptions.query?.page_size) || 100
        return { results: (bodies.get(match[1]) ?? []).slice(0, size).map(readBlock), has_more: false, next_cursor: null }
      }
      throw new Error(`fake Notion does not implement ${path}`)
    },

    async retrieveDatabase(id) {
      calls.push(['retrieveDatabase', id])
      if (id !== databaseId) throw Object.assign(new Error('database not found'), { status: 404, code: 'object_not_found' })
      return clone(database)
    },

    async createDatabase({ parentPageId: parent, title }) {
      calls.push(['createDatabase', parent, title])
      return clone(database)
    },

    async updateDatabase(id, { properties }) {
      calls.push(['updateDatabase', id])
      Object.assign(database.properties, clone(properties))
      return clone(database)
    },

    async queryDatabase(id) {
      calls.push(['queryDatabase', id])
      return [...pages.values()].filter((page) => page.archived !== true).map(clone)
    },

    async retrievePage(id) {
      calls.push(['retrievePage', id])
      const page = pages.get(id)
      if (page === undefined) throw Object.assign(new Error('page not found'), { status: 404 })
      return clone(page)
    },

    async createPage({ parentDatabaseId, properties, children = [] }) {
      calls.push(['createPage', parentDatabaseId, children.length])
      const stamp = new Date().toISOString()
      const page = {
        object: 'page',
        id: newId(),
        parent: { type: 'database_id', database_id: parentDatabaseId },
        properties: clone(properties),
        created_time: stamp,
        last_edited_time: stamp,
        archived: false,
      }
      pages.set(page.id, page)
      const body = setBody(page.id, clone(children))
      return { page: clone(page), children: body.map((block) => block.id) }
    },

    async updatePage(id, patch) {
      calls.push(['updatePage', id, Object.keys(patch)])
      const page = pages.get(id)
      if (page === undefined) throw Object.assign(new Error('page not found'), { status: 404 })
      if (patch.properties !== undefined) page.properties = { ...page.properties, ...clone(patch.properties) }
      if (patch.archived === true) page.archived = true
      if (patch.in_trash === true) page.archived = true
      page.last_edited_time = new Date().toISOString()
      return clone(page)
    },

    async retrieveBlock(id) {
      calls.push(['retrieveBlock', id])
      const block = blockIndex.get(id)
      if (block === undefined) throw Object.assign(new Error('block not found'), { status: 404 })
      return readBlock(block)
    },

    async retrieveBlockChildren(parentId) {
      calls.push(['retrieveBlockChildren', parentId])
      return (bodies.get(parentId) ?? []).map(readBlock)
    },

    async appendBlockChildren(parentId, children, after) {
      calls.push(['appendBlockChildren', parentId, children.length, after ?? null])
      const body = bodies.get(parentId) ?? []
      const created = clone(children)
      for (const block of created) {
        block.id = newId()
        block.has_children = false
        blockIndex.set(block.id, block)
      }
      if (typeof after === 'string' && after !== '') {
        const index = body.findIndex((block) => block.id === after)
        if (index < 0) throw Object.assign(new Error('anchor not found'), { status: 400 })
        body.splice(index + 1, 0, ...created)
      } else {
        body.push(...created)
      }
      bodies.set(parentId, body)
      return { results: created.map(readBlock) }
    },

    async updateBlock(id, patch) {
      calls.push(['updateBlock', id, Object.keys(patch)])
      const block = blockIndex.get(id)
      if (block === undefined) throw Object.assign(new Error('block not found'), { status: 404 })
      const type = block.type
      if (patch[type] !== undefined) block[type] = { ...block[type], ...clone(patch[type]) }
      return readBlock(block)
    },

    async deleteBlock(id) {
      calls.push(['deleteBlock', id])
      blockIndex.delete(id)
      for (const [parent, body] of bodies) {
        const next = body.filter((block) => block.id !== id)
        if (next.length !== body.length) bodies.set(parent, next)
      }
      return { object: 'block', id, archived: true }
    },

    async createFileUpload({ filename, contentType }) {
      calls.push(['createFileUpload', filename, contentType])
      const id = newId()
      uploads.set(id, { filename, contentType, bytes: undefined })
      return { object: 'file_upload', id, status: 'pending', upload_url: `https://uploads.example/${id}` }
    },

    async sendFileUpload(uploadUrl, bytes, contentType, filename) {
      calls.push(['sendFileUpload', uploadUrl, bytes.length, contentType, filename])
      const id = uploadUrl.split('/').pop()
      const upload = uploads.get(id)
      if (upload === undefined) throw Object.assign(new Error('upload not found'), { status: 404 })
      upload.bytes = Buffer.from(bytes)
      upload.status = 'uploaded'
      return { object: 'file_upload', id, status: 'uploaded' }
    },
  }

  return {
    client,
    databaseId,
    parentPageId,
    database,
    pages,
    bodies,
    blockIndex,
    uploads,
    calls,
    /** The current body of one page. */
    body(pageId) {
      return bodies.get(pageId) ?? []
    },
    /** The Markdown-ish source text of one block's rich text. */
    textOf(block) {
      const payload = block?.[block?.type]
      return Array.isArray(payload?.rich_text) ? payload.rich_text.map((entry) => entry.text?.content ?? '').join('') : ''
    },
  }
}