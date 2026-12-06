import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { test } from 'node:test'

import { createNotionClient, NotionError, normalizeNotionId } from '../lib/notion.js'

/** Start one local API server and return its base URL plus captured requests. */
async function serve(handler) {
  const requests = []
  const server = createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => { body += chunk })
    request.on('end', () => {
      requests.push({ method: request.method, url: request.url, headers: request.headers, body })
      handler(request, response, requests.length, requests)
    })
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return {
    base: `http://127.0.0.1:${server.address().port}`,
    requests,
    close: () => new Promise((resolve) => server.close(resolve)),
  }
}

test('requests carry the token and pinned API version', async () => {
  const server = await serve((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ id: 'db', properties: {} }))
  })
  try {
    const client = createNotionClient({ token: 'ntn_test', apiBase: server.base })
    const database = await client.retrieveDatabase('00000000-0000-4000-8000-000000000000')
    assert.equal(database.id, 'db')
    assert.equal(server.requests[0].headers.authorization, 'Bearer ntn_test')
    assert.equal(server.requests[0].headers['notion-version'], '2022-06-28')
  } finally {
    await server.close()
  }
})

test('a rate-limited request is retried', async () => {
  const server = await serve((request, response, count) => {
    if (count === 1) {
      response.writeHead(429, { 'retry-after': '0', 'content-type': 'application/json' })
      response.end(JSON.stringify({ code: 'rate_limited', message: 'slow down' }))
      return
    }
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ id: 'db', properties: {} }))
  })
  try {
    const client = createNotionClient({ token: 'ntn_test', apiBase: server.base })
    const database = await client.retrieveDatabase('db')
    assert.equal(database.id, 'db')
    assert.equal(server.requests.length, 2)
  } finally {
    await server.close()
  }
})

test('queryDatabase follows pagination', async () => {
  const server = await serve((request, response, count) => {
    const first = count === 1
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({
      results: [{ id: first ? 'page-1' : 'page-2' }],
      has_more: first,
      next_cursor: first ? 'cursor-1' : null,
    }))
  })
  try {
    const client = createNotionClient({ token: 'ntn_test', apiBase: server.base })
    const pages = await client.queryDatabase('db')
    assert.deepEqual(pages.map((page) => page.id), ['page-1', 'page-2'])
    assert.match(server.requests[1].body, /cursor-1/u)
  } finally {
    await server.close()
  }
})

test('a Notion error becomes a typed error with its status', async () => {
  const server = await serve((request, response) => {
    response.writeHead(401, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ code: 'unauthorized', message: 'bad token' }))
  })
  try {
    const client = createNotionClient({ token: 'ntn_bad', apiBase: server.base })
    await assert.rejects(
      () => client.retrieveDatabase('db'),
      (error) => error instanceof NotionError && error.status === 401 && error.code === 'unauthorized',
    )
  } finally {
    await server.close()
  }
})

test('file uploads send multipart bytes', async () => {
  const server = await serve((request, response, count) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    if (count === 1) {
      response.end(JSON.stringify({ id: 'upload-1', upload_url: `${server.base}/send/upload-1`, status: 'pending' }))
      return
    }
    response.end(JSON.stringify({ id: 'upload-1', status: 'uploaded' }))
  })
  try {
    const client = createNotionClient({ token: 'ntn_test', apiBase: server.base })
    const upload = await client.createFileUpload({ filename: 'shot.png', contentType: 'image/png' })
    const result = await client.sendFileUpload(upload.upload_url, Buffer.from([1, 2, 3]), 'image/png', 'shot.png')
    assert.equal(result.status, 'uploaded')
    assert.match(server.requests[1].headers['content-type'], /^multipart\/form-data; boundary=/u)
    assert.match(server.requests[1].body, /shot\.png/u)
  } finally {
    await server.close()
  }
})

test('a token provider is read per request', async () => {
  const server = await serve((request, response) => {
    response.writeHead(200, { 'content-type': 'application/json' })
    response.end(JSON.stringify({ id: 'db', properties: {} }))
  })
  try {
    let token = 'ntn_first'
    const client = createNotionClient({ getToken: async () => token, apiBase: server.base })
    await client.retrieveDatabase('db')
    token = 'ntn_second'
    await client.retrieveDatabase('db')
    assert.equal(server.requests[0].headers.authorization, 'Bearer ntn_first')
    assert.equal(server.requests[1].headers.authorization, 'Bearer ntn_second')
    assert.equal(client.configured, true)
  } finally {
    await server.close()
  }
})

test('an empty token provider fails before sending', async () => {
  const client = createNotionClient({ getToken: async () => '' })
  await assert.rejects(() => client.retrieveDatabase('db'), (error) => error instanceof NotionError)
})

test('Notion ids are normalized from URLs and bare hex', () => {
  assert.equal(normalizeNotionId('https://www.notion.so/Article-0123456789abcdef0123456789abcdef'), '01234567-89ab-cdef-0123-456789abcdef')
  assert.equal(normalizeNotionId('0123456789abcdef0123456789abcdef'), '01234567-89ab-cdef-0123-456789abcdef')
  assert.equal(normalizeNotionId(''), '')
})