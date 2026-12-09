import { actions, createStore, limits } from './store.js'

export const inject = ['storageDomain', 'tools', 'connection']
const path = '/api/quick-entries'
const statuses = { invalid: 400, duplicateGroup: 409, duplicateKey: 409, notFound: 404, conflict: 409, limit: 413, unavailable: 503 }
const fail = code => ({ ok: false, code })

function json(result, status = result.ok ? 200 : statuses[result.code]) {
  return Response.json(result, { status, headers: { 'Cache-Control': 'no-store' } })
}

async function readJson(request) {
  // Fits fully escaped ordinary values and ciphertext sent as standard base64.
  const maxBodyBytes = 64 * 1024
  if (Number(request.headers.get('content-length')) > maxBodyBytes) return fail('limit')
  if (!request.body) return fail('invalid')
  const reader = request.body.getReader()
  try {
    let bytes = 0
    let text = ''
    const decoder = new TextDecoder('utf-8', { fatal: true })
    for (;;) {
      const { value, done } = await reader.read()
      if (done) break
      bytes += value.byteLength
      if (bytes > maxBodyBytes) return fail('limit')
      text += decoder.decode(value, { stream: true })
    }
    return { ok: true, input: JSON.parse(text + decoder.decode()) }
  } catch {
    return fail('invalid')
  } finally {
    reader.releaseLock()
  }
}

async function handleFetch(request, store) {
  if (request.method === 'GET') return json(await store.getState())
  const mediaType = request.headers.get('content-type')?.split(';', 1)[0].trim().toLowerCase()
  if (mediaType !== 'application/json') return json(fail('invalid'), 415)
  const parsed = await readJson(request)
  return json(parsed.ok ? await store.mutate(parsed.input, request.signal) : parsed)
}

const text = description => ({ type: 'string', ...description ? { description } : {} })
const integer = description => ({ type: 'integer', ...description ? { description } : {} })
const object = (properties, required) => ({ type: 'object', properties, required, additionalProperties: false })
const array = items => ({ type: 'array', items })
const entrySummary = { id: text(), key: text() }

function toolDefinition(store) {
  const pageSize = 25
  const scope = { ordinaryOnly: true }
  return {
    name: 'quick_entries',
    description: 'Manage reusable key–value entries in ordinary groups only; encrypted groups are browser-only. '
      + 'List returns names and IDs, not values; get reads one explicit entry. '
      + 'Use list to obtain the current revision before mutating. Deleting a group deletes all its entries. '
      + 'Never store credentials or other secrets; values sent to or read by this tool may appear in conversation history.',
    parameters: object({
      action: {
        ...text('list shows groups or a group’s entries; get requires groupId and entryId. Other actions mutate and require revision.'),
        enum: ['list', 'get', ...Object.keys(actions)],
      },
      revision: integer('Revision from a recent list or write. Do not guess or blindly retry after conflict.'),
      groupId: text('Exact group ID. Optional for list; required except for addGroup.'),
      entryId: text('Exact entry ID. Required for get, editEntry and deleteEntry.'),
      name: text(`Group name (max ${limits.name}); required for addGroup and renameGroup.`),
      key: text(`Nonempty entry key (max ${limits.key}); required for addEntry and editEntry.`),
      value: text(`Entry value (max ${limits.value}); required for addEntry and editEntry, may be empty or multiline.`),
      offset: integer('List only: omit on the first page, otherwise use nextOffset.'),
    }, ['action']),
    output: {
      schema: object({
        ok: { type: 'boolean' },
        code: { type: 'string', enum: Object.keys(statuses) },
        revision: integer(), groupId: text(), entryId: text(), nextOffset: integer(),
        groups: array(object({ id: text(), name: text(), entryCount: integer() }, ['id', 'name', 'entryCount'])),
        entries: array(object(entrySummary, ['id', 'key'])),
        entry: object({ ...entrySummary, value: text() }, ['id', 'key', 'value']),
      }, ['ok']),
      render: (_args, value) => [{ type: 'text', text: JSON.stringify(value) }],
    },
    async execute(args, execution) {
      if (!args || typeof args !== 'object' || Array.isArray(args)) return fail('invalid')
      const { action, groupId, entryId, offset = 0 } = args
      const signal = execution?.signal
      if (signal?.aborted) return fail('unavailable')
      if (action !== 'list' && action !== 'get') return store.mutate(args, signal, scope)
      const fields = action === 'list' ? ['action', 'groupId', 'offset'] : ['action', 'groupId', 'entryId']
      if (Object.keys(args).some(field => !fields.includes(field))
        || (groupId !== undefined && (typeof groupId !== 'string' || groupId.length === 0))
        || (action === 'get' && (groupId === undefined || typeof entryId !== 'string' || entryId.length === 0))
        || !Number.isSafeInteger(offset) || offset < 0) return fail('invalid')

      const result = await store.getState(scope)
      if (!result.ok) return result
      if (signal?.aborted) return fail('unavailable')
      const { revision, groups } = result.state
      const group = groupId === undefined ? undefined : groups.find(candidate => candidate.id === groupId)
      if (groupId !== undefined && !group) return fail('notFound')
      if (action === 'get') {
        const entry = group.entries.find(candidate => candidate.id === entryId)
        return entry ? { ok: true, revision, entry } : fail('notFound')
      }
      const total = (group?.entries ?? groups).length
      const end = offset + pageSize
      return {
        ok: true, revision,
        ...(group
          ? { entries: group.entries.slice(offset, end).map(({ id, key }) => ({ id, key })) }
          : { groups: groups.slice(offset, end).map(({ id, name, entries }) => ({ id, name, entryCount: entries.length })) }),
        ...(end < total ? { nextOffset: end } : {}),
      }
    },
  }
}

export function apply(ctx) {
  const store = createStore(ctx.storageDomain)
  ctx.effect(() => () => store.close(), 'quick-entries: storage domain')
  // Exact routes are owner-only in the connection transport, before dispatch.
  ctx.effect(() => ctx.connection.fetch.register({
    path, methods: ['GET', 'POST'], requestBody: 'buffered', fetch: request => handleFetch(request, store),
  }), 'quick-entries: exact route')
  ctx.effect(() => ctx.tools.register(toolDefinition(store)), 'quick-entries: agent tool')
}
