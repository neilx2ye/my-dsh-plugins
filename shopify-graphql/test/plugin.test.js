import assert from 'node:assert/strict'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import test from 'node:test'
import { apply } from '../index.js'

function fakeContext(credentials) {
  const tools = new Map()
  const routes = new Map()
  const effects = []
  return {
    tools,
    routes,
    effects,
    ctx: {
      tools: {
        get: name => tools.get(name),
        register: definition => {
          tools.set(definition.name, definition)
          const dispose = () => tools.delete(definition.name)
          effects.push(dispose)
          return dispose
        },
      },
      connection: {
        fetch: {
          register: route => {
            routes.set(route.path, route)
            return () => routes.delete(route.path)
          },
        },
      },
      get: name => (name === 'credentials' ? credentials : undefined),
      effect: (factory, _label) => {
        const disposer = factory()
        if (typeof disposer === 'function') effects.push(disposer)
        return disposer
      },
    },
  }
}

function credentials(values) {
  return {
    resolve: async ref => (values[ref] === undefined ? undefined : { value: values[ref], source: 'test' }),
    describe: async ref => ({ configured: values[ref] !== undefined, writable: true }),
    set: async (ref, value) => { values[ref] = value },
    unset: async ref => { delete values[ref] },
  }
}

async function waitForPending(routes) {
  for (let index = 0; index < 100; index += 1) {
    const response = await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))
    const body = await response.json()
    if (body.pending.length > 0) return body.pending[0]
    await new Promise(resolve => setTimeout(resolve, 5))
  }
  throw new Error('pending request did not appear')
}

test('plugin wires the tool, routes, approval, history, and saved tools end to end', async t => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    assert.match(String(url), /graphql\.json$/)
    if (body.query.startsWith('query')) {
      return Response.json({ data: { shop: { name: 'Test shop' } } })
    }
    return Response.json({ data: { tagsAdd: { node: { id: 'gid://shopify/Order/1001' } } } })
  }
  t.after(() => {
    globalThis.fetch = originalFetch
  })

  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-plugin-'))
  const { ctx, tools, routes } = fakeContext(credentials({ READ: 'read-token', WRITE: 'write-token' }))
  await apply(ctx, {
    stores: [{
      id: 's1',
      domain: 's1.myshopify.com',
      readTokenRef: 'READ',
      writeTokenRef: 'WRITE',
      apiVersion: '2026-04',
    }],
    stateDir,
  })

  const tool = tools.get('shopify_graphql')
  assert.notEqual(tool, undefined)
  assert.equal(routes.size, 13)
  // DSH's HTTP bridge treats any non-buffered route as a request with a stream body.
  // A GET must use buffered mode, which omits the body when no bytes arrive.
  for (const route of routes.values()) {
    assert.equal(route.requestBody, 'buffered', route.path)
  }

  const query = await tool.execute({ document: 'query Shop { shop { name } }' }, { signal: new AbortController().signal })
  assert.equal(query.status, 'ok')
  assert.equal(query.data.shop.name, 'Test shop')

  const running = tool.execute({
    document: 'mutation Add($id: ID!, $tags: [String!]!) { tagsAdd(id: $id, tags: $tags) { node { id } } }',
    variables: { id: 'gid://shopify/Order/1001', tags: ['urgent'] },
  }, { signal: new AbortController().signal })
  const pending = await waitForPending(routes)
  const decision = await routes.get('/api/shopify-graphql/decide').fetch(new Request('http://local/api/shopify-graphql/decide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: pending.id, decision: 'approve' }),
  }))
  assert.equal(decision.status, 200)
  const mutation = await running
  assert.equal(mutation.status, 'ok')
  assert.equal(mutation.decision, 'approved')

  const historyResponse = await routes.get('/api/shopify-graphql/history').fetch(new Request(`http://local/api/shopify-graphql/history?id=${mutation.requestId}`))
  const historyBody = await historyResponse.json()
  assert.equal(historyBody.entry.operationType, 'mutation')

  const saveResponse = await routes.get('/api/shopify-graphql/save-tool').fetch(new Request('http://local/api/shopify-graphql/save-tool', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      historyId: mutation.requestId,
      name: 'add_urgent',
      title: 'Add urgent tag',
      description: 'Adds urgent',
      params: [{ name: 'id', description: 'Order GID' }],
    }),
  }))
  assert.equal(saveResponse.status, 200)
  const saved = tools.get('shopify_add_urgent')
  assert.notEqual(saved, undefined)
  assert.deepEqual(saved.parameters.required, ['id'])

  const credentialResponse = await routes.get('/api/shopify-graphql/credential').fetch(new Request('http://local/api/shopify-graphql/credential', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeId: 's1', kind: 'read', value: 'rotated-read-token' }),
  }))
  assert.equal(credentialResponse.status, 200)
  const credentialBody = await credentialResponse.json()
  assert.equal(credentialBody.credential.configured, true)

  const savedRun = saved.execute({ id: 'gid://shopify/Order/2002' }, { signal: new AbortController().signal })
  const savedPending = await waitForPending(routes)
  await routes.get('/api/shopify-graphql/decide').fetch(new Request('http://local/api/shopify-graphql/decide', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: savedPending.id, decision: 'approve' }),
  }))
  const savedResult = await savedRun
  assert.equal(savedResult.status, 'ok')
  assert.equal(savedResult.decision, 'approved')
})
test('external (Infisical) write tokens cannot be overwritten from the panel', async () => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-external-'))
  const { ctx, routes } = fakeContext(credentials({}))
  await apply(ctx, {
    stores: [{
      id: 's1',
      domain: 's1.myshopify.com',
      readToken: { provider: 'local', ref: 'READ' },
      writeToken: { provider: 'infisical' },
    }],
    infisical: {
      baseUrl: 'https://infisical.test',
      projectId: 'project-1',
    },
    stateDir,
  })
  const response = await routes.get('/api/shopify-graphql/credential').fetch(new Request('http://local/api/shopify-graphql/credential', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeId: 's1', kind: 'write', value: 'local-override' }),
  }))
  assert.equal(response.status, 400)
  const body = await response.json()
  assert.equal(body.code, 'credential_external')
})


test('runtime store files are isolated by state directory', async () => {
  const dirA = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-user-a-'))
  const dirB = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-user-b-'))
  await writeFile(path.join(dirA, 'stores.yaml'), 'stores:\n  - id: store-a\n    domain: store-a.myshopify.com\n')
  await writeFile(path.join(dirB, 'stores.yaml'), 'stores:\n  - id: store-b\n    domain: store-b.myshopify.com\n')

  const first = fakeContext(credentials({}))
  await apply(first.ctx, { stores: [], stateDir: dirA })
  const firstState = await (await first.routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.deepEqual(firstState.stores.map(store => store.id), ['store-a'])

  const second = fakeContext(credentials({}))
  await apply(second.ctx, { stores: [], stateDir: dirB })
  const secondState = await (await second.routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.deepEqual(secondState.stores.map(store => store.id), ['store-b'])
})

test('a store id cannot appear in both the runtime file and the loader config', async () => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-duplicate-'))
  await writeFile(path.join(stateDir, 'stores.yaml'), 'stores:\n  - id: s1\n    domain: s1.myshopify.com\n')
  const { ctx } = fakeContext(credentials({}))
  await assert.rejects(
    apply(ctx, {
      stores: [{ id: 's1', domain: 's1.myshopify.com' }],
      stateDir,
    }),
    /defined in both/,
  )
})


test('a new store can run reads without a write source or an Infisical connection', async t => {
  const originalFetch = globalThis.fetch
  let fetches = 0
  globalThis.fetch = async (url, init) => {
    fetches += 1
    assert.equal(new URL(url).hostname, 's2.myshopify.com')
    assert.equal(new Headers(init.headers).get('X-Shopify-Access-Token'), 'read-token-2')
    return Response.json({ data: { shop: { name: 'S2' } } })
  }
  try {
    const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-store-'))
    t.after(() => rm(stateDir, { recursive: true, force: true }))
    const { ctx, tools, routes } = fakeContext(credentials({}))
    await apply(ctx, { stores: [], stateDir })

    const add = await routes.get('/api/shopify-graphql/store').fetch(new Request('http://local/api/shopify-graphql/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'add', id: 's2', domain: 's2.myshopify.com' }),
    }))
    assert.equal(add.status, 200)

    const stateAfterAdd = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
    assert.deepEqual(stateAfterAdd.stores.map(store => store.id), ['s2'])
    assert.equal(stateAfterAdd.stores[0].source, 'runtime')
    assert.deepEqual(stateAfterAdd.stores[0].write, { provider: 'none', configured: false })
    assert.equal(stateAfterAdd.config.infisical, null)
    assert.match(await readFile(path.join(stateDir, 'stores.yaml'), 'utf8'), /provider: none/)

    const token = await routes.get('/api/shopify-graphql/credential').fetch(new Request('http://local/api/shopify-graphql/credential', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ storeId: 's2', kind: 'read', value: 'read-token-2' }),
    }))
    assert.equal(token.status, 200)

    const result = await tools.get('shopify_graphql').execute({
      storeId: 's2',
      document: 'query Shop { shop { name } }',
    }, { signal: new AbortController().signal })
    assert.equal(result.status, 'ok')
    await assert.rejects(tools.get('shopify_graphql').execute({
      storeId: 's2', document: 'mutation { appUninstall { userErrors { message } } }',
    }, { signal: new AbortController().signal }), /Writes are not enabled/)
    assert.equal(fetches, 1)

    const remove = await routes.get('/api/shopify-graphql/store').fetch(new Request('http://local/api/shopify-graphql/store', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'remove', id: 's2' }),
    }))
    assert.equal(remove.status, 200)
    const stateAfterRemove = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
    assert.deepEqual(stateAfterRemove.stores, [])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('the Infisical connection can be saved and used by a new store slot', async () => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-infisical-'))
  const { ctx, routes } = fakeContext(credentials({}))
  await apply(ctx, { stores: [], stateDir })

  const saved = await routes.get('/api/shopify-graphql/infisical').fetch(new Request('http://local/api/shopify-graphql/infisical', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      baseUrl: 'https://infisical.test',
      projectId: 'project-1',
      environment: 'prod',
    }),
  }))
  assert.equal(saved.status, 200)

  const add = await routes.get('/api/shopify-graphql/store').fetch(new Request('http://local/api/shopify-graphql/store', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'add', id: 's3', domain: 's3.myshopify.com', writeProvider: 'infisical' }),
  }))
  assert.equal(add.status, 200)

  const state = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.equal(state.stores[0].write.provider, 'infisical')
  assert.equal(state.config.infisical.projectId, 'project-1')
  assert.equal(state.config.infisical.identity.clientId.configured, false)

  const identity = await routes.get('/api/shopify-graphql/credential').fetch(new Request('http://local/api/shopify-graphql/credential', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ kind: 'infisical-id', value: 'client-id' }),
  }))
  assert.equal(identity.status, 200)
})


test('write can be enabled later and a write-only store still needs approval', async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-write-only-'))
  t.after(() => rm(stateDir, { recursive: true, force: true }))
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const calls = []
  globalThis.fetch = async (url, init) => {
    const target = new URL(url)
    calls.push(target.pathname)
    if (target.hostname === 'infisical.test') {
      if (target.pathname.endsWith('/login')) return Response.json({ accessToken: 'vault-session', expiresIn: 3600 })
      assert.equal(target.searchParams.get('secretPath'), '/stores/solo-write/shopify')
      return Response.json({ secret: { secretValue: 'vault-write-token' } })
    }
    assert.equal(target.hostname, 'solo-write.myshopify.com')
    assert.equal(new Headers(init.headers).get('X-Shopify-Access-Token'), 'vault-write-token')
    return Response.json({ data: { tagsAdd: { userErrors: [] } } })
  }
  const vault = credentials({ INFISICAL_TEST_ID: 'test-client-id', INFISICAL_TEST_SECRET: 'test-client-secret' })
  const first = fakeContext(vault)
  await apply(first.ctx, { stateDir })
  const request = (routes, route, body) => {
    const url = `http://local/api/shopify-graphql/${route}`
    return routes.get(new URL(url).pathname).fetch(new Request(url, body === undefined ? undefined : {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    }))
  }
  assert.equal((await request(first.routes, 'store', { action: 'add', id: 'solo-write', domain: 'solo-write.myshopify.com' })).status, 200)
  const enable = { action: 'enable-write', id: 'solo-write', writeProvider: 'infisical' }
  const blocked = await request(first.routes, 'store', enable)
  assert.equal(blocked.status, 400)
  assert.equal((await blocked.json()).code, 'infisical_not_configured')
  assert.equal((await request(first.routes, 'infisical', {
    baseUrl: 'https://infisical.test', projectId: 'project-1', clientIdRef: 'INFISICAL_TEST_ID', clientSecretRef: 'INFISICAL_TEST_SECRET',
  })).status, 200)
  assert.equal((await request(first.routes, 'store', enable)).status, 200)
  const second = fakeContext(vault)
  await apply(second.ctx, { stateDir })
  const state = await (await request(second.routes, 'state')).json()
  assert.equal(state.stores[0].read.configured, false)
  assert.equal(state.stores[0].write.provider, 'infisical')
  assert.equal(calls.length, 0, 'loading settings never queries the vault')
  const tool = second.tools.get('shopify_graphql')
  const exec = { signal: new AbortController().signal }
  await assert.rejects(tool.execute({ document: 'query { shop { name } }' }, exec), /no read token configured/)
  assert.equal(calls.length, 0, 'queries must not fall back to the write token')

  const run = tool.execute({ document: 'mutation { tagsAdd(id: "gid://shopify/Order/1", tags: ["test"]) { userErrors { message } } }' }, exec)
  const pending = await waitForPending(second.routes)
  assert.deepEqual(calls, ['/api/v1/auth/universal-auth/login', '/api/v4/secrets/ADMIN_ACCESS_TOKEN'])
  assert.equal((await request(second.routes, 'decide', { id: pending.id, decision: 'approve' })).status, 200)
  assert.equal((await run).status, 'ok')
  assert.equal(calls.length, 3)
})


test('history can be cleared without touching the audit trail', async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-clear-'))
  t.after(() => rm(stateDir, { recursive: true, force: true }))
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => Response.json({ data: { shop: { name: 'Clear shop' } } })
  const { ctx, tools, routes } = fakeContext(credentials({ READ: 'read-token' }))
  await apply(ctx, {
    stores: [{ id: 's1', domain: 's1.myshopify.com', readTokenRef: 'READ', writeToken: { provider: 'none' } }],
    stateDir,
  })
  const tool = tools.get('shopify_graphql')
  const exec = { signal: new AbortController().signal }
  const first = await tool.execute({ document: 'query Shop { shop { name } }' }, exec)
  const second = await tool.execute({ document: 'query Shop { shop { name } }' }, exec)
  assert.equal(first.status, 'ok')
  assert.equal(second.status, 'ok')
  const before = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.equal(before.history.length, 2)

  const cleared = await routes.get('/api/shopify-graphql/history-clear').fetch(new Request('http://local/api/shopify-graphql/history-clear', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{}',
  }))
  assert.equal(cleared.status, 200)
  assert.deepEqual(await cleared.json(), { ok: true, cleared: 2 })
  const after = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.deepEqual(after.history, [])
  const missing = await routes.get('/api/shopify-graphql/history').fetch(new Request(`http://local/api/shopify-graphql/history?id=${first.requestId}`))
  assert.equal(missing.status, 404)
  const audit = await readFile(path.join(stateDir, 'audit.jsonl'), 'utf8')
  assert.equal(audit.trim().split('\n').length, 2)
  const next = await tool.execute({ document: 'query Shop { shop { name } }' }, exec)
  assert.equal(next.status, 'ok')
  const tail = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.equal(tail.history.length, 1)
})


test('store policy can be edited from the panel and takes effect immediately', async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-policy-ui-'))
  t.after(() => rm(stateDir, { recursive: true, force: true }))
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  globalThis.fetch = async () => Response.json({ data: { tagsAdd: { userErrors: [] } } })
  const { ctx, tools, routes } = fakeContext(credentials({ READ: 'read', WRITE: 'write' }))
  await apply(ctx, {
    stores: [{ id: 's1', domain: 's1.myshopify.com', readTokenRef: 'READ', writeTokenRef: 'WRITE' }],
    stateDir,
  })
  const post = (route, body) => routes.get(`/api/shopify-graphql/${route}`).fetch(new Request(`http://local/api/shopify-graphql/${route}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  }))
  const saved = await post('policy', {
    storeId: 's1',
    policy: { readOnly: true, blockedRootFields: [], limits: { maxDocumentBytes: 1024, maxVariablesBytes: 1024, approvalTimeoutMs: 60000 } },
  })
  assert.equal(saved.status, 200)
  const body = await saved.json()
  assert.equal(body.policy.readOnly, true)
  assert.match(body.path, /policies\/s1\.yaml$/)

  await assert.rejects(
    tools.get('shopify_graphql').execute({
      document: 'mutation { tagsAdd(id: "gid://shopify/Order/1", tags: ["x"]) { userErrors { message } } }',
    }, { signal: new AbortController().signal }),
    /read-only/,
  )

  const restored = await post('policy', {
    storeId: 's1',
    policy: { readOnly: false, blockedRootFields: ['appUninstall'], limits: { maxDocumentBytes: 1024, maxVariablesBytes: 1024, approvalTimeoutMs: 60000 } },
  })
  assert.equal(restored.status, 200)
  await assert.rejects(
    tools.get('shopify_graphql').execute({
      document: 'mutation { appUninstall { userErrors { message } } }',
    }, { signal: new AbortController().signal }),
    /blocks these root fields/,
  )
})


test('the mutation catalog exposes Admin API endpoints and policy can bypass approval', async t => {
  const stateDir = await mkdtemp(path.join(tmpdir(), 'shopify-graphql-catalog-'))
  t.after(() => rm(stateDir, { recursive: true, force: true }))
  const originalFetch = globalThis.fetch
  t.after(() => { globalThis.fetch = originalFetch })
  const bodies = []
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body)
    bodies.push(body.query)
    if (body.query.includes('__schema')) {
      return Response.json({ data: { __schema: { mutationType: { fields: [
        { name: 'orderCancel', description: 'Cancels an order.' },
        { name: 'tagsAdd', description: 'Adds tags to a resource.' },
      ] } } } })
    }
    return Response.json({ data: { tagsAdd: { userErrors: [] } } })
  }
  const { ctx, tools, routes } = fakeContext(credentials({ READ: 'read', WRITE: 'write' }))
  await apply(ctx, {
    stores: [{ id: 's1', domain: 's1.myshopify.com', readTokenRef: 'READ', writeTokenRef: 'WRITE' }],
    stateDir,
  })
  const catalogResponse = await routes.get('/api/shopify-graphql/mutations').fetch(new Request('http://local/api/shopify-graphql/mutations?storeId=s1'))
  assert.equal(catalogResponse.status, 200)
  const catalog = await catalogResponse.json()
  assert.equal(catalog.count, 2)
  assert.deepEqual(catalog.fields.map(field => field.name), ['orderCancel', 'tagsAdd'])
  assert.equal(catalog.fields[0].label, '取消订单')
  assert.equal(catalog.fields[0].group, 'order')

  const saved = await routes.get('/api/shopify-graphql/policy').fetch(new Request('http://local/api/shopify-graphql/policy', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ storeId: 's1', policy: { autoApproveRootFields: ['tagsAdd'] } }),
  }))
  assert.equal(saved.status, 200)
  const result = await tools.get('shopify_graphql').execute({
    document: 'mutation { tagsAdd(id: "gid://shopify/Order/1", tags: ["x"]) { userErrors { message } } }',
  }, { signal: new AbortController().signal })
  assert.equal(result.decision, 'auto-approved')
  assert.equal(bodies.filter(query => query.includes('__schema')).length, 1)
  const state = await (await routes.get('/api/shopify-graphql/state').fetch(new Request('http://local/api/shopify-graphql/state'))).json()
  assert.equal(state.pending.length, 0)
  assert.equal(state.history[0].decision, 'auto-approved')
})
