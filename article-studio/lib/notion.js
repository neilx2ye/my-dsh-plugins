/**
 * A very small Notion API client for Article Studio.
 *
 * The plugin needs only a handful of endpoints: databases, pages, blocks, and
 * file uploads. Keeping the transport here means the store, the Markdown
 * converter, and the tests all speak one typed surface, and the token never
 * leaves the Host process.
 *
 *   createNotionClient({ token, apiBase })
 *     .retrieveDatabase(id)
 *     .createDatabase({ parentPageId, title, properties })
 *     .queryDatabase(id)
 *     .retrievePage(id)
 *     .createPage({ parentDatabaseId, properties, children })
 *     .updatePage(id, patch)
 *     .retrieveBlock(id)
 *     .retrieveBlockChildren(id)
 *     .appendBlockChildren(parentId, children, after)
 *     .updateBlock(id, patch)
 *     .deleteBlock(id)
 *     .createFileUpload({ filename, contentType })
 *     .sendFileUpload(uploadUrl, bytes, contentType, filename)
 */

/** Notion's API prefix; overridable so tests can point at a local server. */
export const NOTION_API_BASE = 'https://api.notion.com/v1'
/** Pinned API version; file uploads are available on this version. */
export const NOTION_VERSION = '2022-06-28'
/** Largest page Notion returns from a list endpoint. */
const PAGE_SIZE = 100
/** Retries for rate limits and transient server failures. */
const MAX_ATTEMPTS = 4

/** An error the UI can explain without leaking the token or a raw dump. */
export class NotionError extends Error {
  /**
   * @param message - human readable summary.
   * @param options - HTTP status, Notion error code, and response body.
   */
  constructor(message, options = {}) {
    super(message)
    this.name = 'NotionError'
    this.status = options.status ?? 0
    this.code = options.code ?? ''
    this.body = options.body ?? undefined
  }
}

/**
 * Accept a page/database UUID, a bare 32-hex id, or a Notion URL and return
 * the canonical dashed UUID Notion expects.
 * @param value - user or config supplied identifier.
 * @returns dashed UUID, or an empty string when it cannot be recognised.
 */
export function normalizeNotionId(value) {
  if (typeof value !== 'string') return ''
  const text = value.trim()
  if (text === '') return ''
  // Notion URLs end in a slug plus the id; the last 32 hex characters of the
  // path segment are the id whether or not the slug itself is hexadecimal.
  const clean = text.split(/[?#]/u)[0].replace(/\/+$/u, '')
  const segment = clean.split('/').pop() ?? clean
  const bare = segment.replaceAll('-', '')
  const tail = bare.slice(-32)
  if (/^[0-9a-f]{32}$/iu.test(tail)) {
    const raw = tail.toLowerCase()
    return `${raw.slice(0, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}-${raw.slice(20)}`
  }
  return text
}

/** The URL a human opens in Notion for one page or database. */
export function notionPageUrl(id) {
  const uuid = normalizeNotionId(id)
  return uuid === '' ? '' : `https://app.notion.com/p/${uuid.replaceAll('-', '')}`
}

/** Sleep without depending on a timer package. */
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Build the transport.
 * @param options - token, optional apiBase/fetch/timeout, and a logger.
 * @returns the endpoint wrapper.
 */
export function createNotionClient(options = {}) {
  const staticToken = typeof options.token === 'string' ? options.token.trim() : ''
  const getToken = typeof options.getToken === 'function' ? options.getToken : undefined
  const apiBase = (typeof options.apiBase === 'string' && options.apiBase.trim() !== ''
    ? options.apiBase.trim()
    : (typeof process.env.NOTION_API_BASE === 'string' && process.env.NOTION_API_BASE.trim() !== ''
      ? process.env.NOTION_API_BASE.trim()
      : NOTION_API_BASE)).replace(/\/+$/u, '')
  const fetchImpl = typeof options.fetch === 'function' ? options.fetch : globalThis.fetch
  const timeoutMs = Number.isSafeInteger(options.timeoutMs) && options.timeoutMs >= 1_000 ? options.timeoutMs : 30_000
  const logger = options.logger

  if (typeof fetchImpl !== 'function') throw new NotionError('this Host has no fetch implementation')

  /**
   * Resolve the current token. A stored credential can rotate without a
   * restart, so this is read per operation and never cached.
   * @returns the secret, or an empty string while unconfigured.
   */
  async function resolveToken() {
    if (staticToken !== '') return staticToken
    if (getToken === undefined) return ''
    const value = await getToken()
    return typeof value === 'string' ? value.trim() : ''
  }

  /**
   * Send one request, retrying rate limits and transient failures.
   * @param path - path below the API base, beginning with `/`.
   * @param options - method, JSON body, query object.
   * @returns decoded JSON, or undefined for an empty 2xx response.
   */
  async function request(path, requestOptions = {}) {
    const method = requestOptions.method ?? 'GET'
    const url = new URL(`${apiBase}${path}`)
    for (const [key, value] of Object.entries(requestOptions.query ?? {})) {
      if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value))
    }
    const token = await resolveToken()
    if (token === '') {
      throw new NotionError('Notion 尚未配置：请在文章面板里连接 Notion，或设置 NOTION_TOKEN。')
    }
    const headers = {
      authorization: `Bearer ${token}`,
      'notion-version': NOTION_VERSION,
      accept: 'application/json',
    }
    let body
    if (requestOptions.body !== undefined) {
      headers['content-type'] = 'application/json'
      body = JSON.stringify(requestOptions.body)
    }
    let attempt = 0
    while (true) {
      attempt += 1
      let response
      try {
        response = await fetchImpl(url, { method, headers, body, signal: AbortSignal.timeout(timeoutMs) })
      } catch (error) {
        if (attempt >= MAX_ATTEMPTS) throw new NotionError(`Notion 请求失败：${messageOf(error)}`, { status: 0 })
        await sleep(400 * attempt)
        continue
      }
      const text = await response.text().catch(() => '')
      let data
      if (text !== '') {
        try {
          data = JSON.parse(text)
        } catch {
          data = undefined
        }
      }
      if (response.ok) return data
      const retryAfter = Number(response.headers.get('retry-after'))
      const transient = response.status === 429 || response.status === 409 || response.status >= 500
      if (transient && attempt < MAX_ATTEMPTS) {
        const delay = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 500 * attempt
        logger?.warn?.(`article-studio: Notion HTTP ${response.status}; retrying in ${Math.round(delay)}ms`)
        await sleep(Math.min(delay, 8_000))
        continue
      }
      const code = typeof data?.code === 'string' ? data.code : ''
      const detail = typeof data?.message === 'string' ? data.message : (text.slice(0, 400) || response.statusText)
      throw new NotionError(`Notion HTTP ${response.status}${code === '' ? '' : ` (${code})`}：${detail}`, {
        status: response.status,
        code,
        body: data,
      })
    }
  }

  /** Fetch every block below one parent, following pagination. */
  async function retrieveBlockChildren(blockId) {
    const results = []
    let cursor
    do {
      const data = await request(`/blocks/${encodeURIComponent(normalizeNotionId(blockId))}/children`, {
        query: { page_size: PAGE_SIZE, ...(cursor === undefined ? {} : { start_cursor: cursor }) },
      })
      if (Array.isArray(data?.results)) results.push(...data.results)
      cursor = data?.has_more === true && typeof data.next_cursor === 'string' ? data.next_cursor : undefined
    } while (cursor !== undefined)
    return results
  }

  return {
    /** Whether a token source exists (a stored credential may still be empty). */
    get configured() {
      return staticToken !== '' || getToken !== undefined
    },

    resolveToken,
    request,
    retrieveBlockChildren,

    /** Read one database (also the access check for a configured id). */
    retrieveDatabase(id) {
      return request(`/databases/${encodeURIComponent(normalizeNotionId(id))}`)
    },

    /** Create a database below a page the Integration can write to. */
    createDatabase({ parentPageId, title, properties }) {
      return request('/databases', {
        method: 'POST',
        body: {
          parent: { type: 'page_id', page_id: normalizeNotionId(parentPageId) },
          title: [{ type: 'text', text: { content: title } }],
          properties,
        },
      })
    },

    /** Add properties to an existing database. */
    updateDatabase(id, { properties }) {
      return request(`/databases/${encodeURIComponent(normalizeNotionId(id))}`, {
        method: 'PATCH',
        body: { properties },
      })
    },

    /** Every page in a database, following pagination. */
    async queryDatabase(id) {
      const results = []
      let cursor
      do {
        const data = await request(`/databases/${encodeURIComponent(normalizeNotionId(id))}/query`, {
          method: 'POST',
          body: { page_size: PAGE_SIZE, ...(cursor === undefined ? {} : { start_cursor: cursor }) },
        })
        if (Array.isArray(data?.results)) results.push(...data.results)
        cursor = data?.has_more === true && typeof data.next_cursor === 'string' ? data.next_cursor : undefined
      } while (cursor !== undefined)
      return results
    },

    /** One page's properties. */
    retrievePage(id) {
      return request(`/pages/${encodeURIComponent(normalizeNotionId(id))}`)
    },

    /**
     * Create a page and up to 100 initial child blocks.
     * @returns `{ page, children }` where children are the created block ids.
     */
    async createPage({ parentDatabaseId, properties, children = [] }) {
      const first = children.slice(0, PAGE_SIZE)
      const rest = children.slice(PAGE_SIZE)
      const page = await request('/pages', {
        method: 'POST',
        body: {
          parent: { type: 'database_id', database_id: normalizeNotionId(parentDatabaseId) },
          properties,
          ...(first.length === 0 ? {} : { children: first }),
        },
      })
      const created = Array.isArray(page?.children) ? page.children : []
      let ids = created.map((block) => block?.id).filter((id) => typeof id === 'string')
      // A page create response does not always list children, so fetch them when
      // the caller needs ids and the response stayed silent.
      if (first.length > 0 && ids.length === 0) {
        const blocks = await retrieveBlockChildren(page.id)
        ids = blocks.slice(0, first.length).map((block) => block.id)
      }
      if (rest.length > 0) {
        const appended = await request(`/blocks/${encodeURIComponent(normalizeNotionId(page.id))}/children`, {
          method: 'PATCH',
          body: { children: rest },
        })
        if (Array.isArray(appended?.results)) ids.push(...appended.results.map((block) => block?.id).filter((id) => typeof id === 'string'))
      }
      return { page, children: ids }
    },

    /** Update properties or archive a page. */
    updatePage(id, patch) {
      return request(`/pages/${encodeURIComponent(normalizeNotionId(id))}`, { method: 'PATCH', body: patch })
    },

    /** One block, including the signed URL of an image. */
    retrieveBlock(id) {
      return request(`/blocks/${encodeURIComponent(normalizeNotionId(id))}`)
    },

    /** Append children after one block, or at the end when `after` is absent. */
    appendBlockChildren(parentId, children, after) {
      return request(`/blocks/${encodeURIComponent(normalizeNotionId(parentId))}/children`, {
        method: 'PATCH',
        body: { children, ...(typeof after === 'string' && after !== '' ? { after: normalizeNotionId(after) } : {}) },
      })
    },

    /** Update one block's payload in place. */
    updateBlock(id, patch) {
      return request(`/blocks/${encodeURIComponent(normalizeNotionId(id))}`, { method: 'PATCH', body: patch })
    },

    /** Delete one block (and its children). */
    deleteBlock(id) {
      return request(`/blocks/${encodeURIComponent(normalizeNotionId(id))}`, { method: 'DELETE' })
    },

    /** Reserve a direct file upload. */
    createFileUpload({ filename, contentType }) {
      return request('/file_uploads', {
        method: 'POST',
        body: { filename, content_type: contentType },
      })
    },

    /**
     * Send the bytes to the upload URL Notion returned. This endpoint expects
     * multipart/form-data, so it bypasses `request` and builds a FormData body.
     */
    async sendFileUpload(uploadUrl, bytes, contentType, filename) {
      const token = await resolveToken()
      if (token === '') throw new NotionError('Notion 尚未配置：请在文章面板里连接 Notion，或设置 NOTION_TOKEN。')
      const form = new FormData()
      form.append('file', new Blob([bytes], { type: contentType }), filename)
      const response = await fetchImpl(uploadUrl, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${token}`,
          'notion-version': NOTION_VERSION,
        },
        body: form,
        signal: AbortSignal.timeout(Math.max(timeoutMs, 60_000)),
      })
      const text = await response.text().catch(() => '')
      let data
      try {
        data = text === '' ? undefined : JSON.parse(text)
      } catch {
        data = undefined
      }
      if (!response.ok) {
        throw new NotionError(`Notion 文件上传失败：HTTP ${response.status}`, {
          status: response.status,
          code: typeof data?.code === 'string' ? data.code : '',
          body: data,
        })
      }
      return data
    },
  }
}

/** A compact error string for logs. */
function messageOf(error) {
  return error instanceof Error ? error.message : String(error)
}