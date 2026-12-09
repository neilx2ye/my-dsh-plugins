import { randomUUID } from 'node:crypto'
import { createRequire } from 'node:module'
import { join } from 'node:path'

const require = createRequire(import.meta.url)
function loadZod() {
  // A deployed bundle has its own declared dependency. Standalone tests can
  // instead use the already installed DSH copy; the Host need not set this env.
  let load = require
  try {
    require.resolve('zod')
  } catch (error) {
    if (error.code !== 'MODULE_NOT_FOUND' || !process.env.DSH_INSTALL_DIR) throw error
    load = createRequire(join(process.env.DSH_INSTALL_DIR, 'package.json'))
  }
  return load('zod').z
}

const z = loadZod()
export const limits = Object.freeze({ name: 60, key: 100, value: 8000, ciphertextBytes: 24016, stateBytes: 1024 * 1024 })
const base64Length = bytes => 4 * Math.ceil(bytes / 3)
const ivBytes = 12
const tagBytes = 16

function decodeBase64(text, maxBytes) {
  if (text.length > base64Length(maxBytes)) return undefined
  const bytes = Buffer.from(text, 'base64')
  // Buffer accepts extra characters, missing padding and URL-safe aliases.
  return bytes.toString('base64') === text ? bytes : undefined
}

function ciphertextProblem(value, maxBytes) {
  if (value.length > 'v1..'.length + base64Length(ivBytes) + base64Length(maxBytes)) return 'limit'
  const [version, iv, ciphertext, extra] = value.split('.', 4)
  if (version !== 'v1' || iv === undefined || ciphertext === undefined || extra !== undefined
    || decodeBase64(iv, ivBytes)?.length !== ivBytes) return 'invalid'
  const bytes = decodeBase64(ciphertext, maxBytes)
  if (!bytes || bytes.length < tagBytes) return 'invalid'
  if (bytes.length > maxBytes) return 'limit'
}

function valueProblem(value, protection) {
  if (protection) return ciphertextProblem(value, limits.ciphertextBytes)
  if (value.length > limits.value) return 'limit'
}

const revisionSchema = z.number().int().nonnegative()
const idSchema = z.string().min(1).max(100)
const labelSchema = field => z.string().min(1).max(limits[field]).refine(label => label === label.trim())
const protectionSchema = z.strictObject({
  version: z.literal(1),
  salt: z.string().refine(salt => decodeBase64(salt, 16)?.length === 16),
  check: z.string().refine(check => !ciphertextProblem(check, 128)),
})
const entrySchema = z.strictObject({ id: idSchema, key: labelSchema('key'), value: z.string() })
const groupSchema = z.strictObject({
  id: idSchema, name: labelSchema('name'), entries: z.array(entrySchema), protection: protectionSchema.optional(),
}).refine(({ entries, protection }) => entries.every(({ value }) => !valueProblem(value, protection)))
const unique = (items, field) => new Set(items.map(item => item[field])).size === items.length
const stateSchema = z.strictObject({ revision: revisionSchema, groups: z.array(groupSchema) }).refine(({ groups }) => (
  unique(groups, 'id') && unique(groups, 'name') && groups.every(({ entries }) => unique(entries, 'id') && unique(entries, 'key'))
))

// DomainFacility.open() accepts a plain DomainSpec with native Zod schemas.
// A singleton keeps revisions, groups, and entries in one durable commit.
const domainSpec = {
  name: 'quick_entries',
  version: 1,
  tables: {},
  global: { schema: stateSchema, initial: { revision: 0, groups: [] } },
}

export const actions = Object.freeze({
  addGroup: ['name'],
  renameGroup: ['groupId', 'name'],
  deleteGroup: ['groupId'],
  addEntry: ['groupId', 'key', 'value'],
  editEntry: ['groupId', 'entryId', 'key', 'value'],
  deleteEntry: ['groupId', 'entryId'],
})

const fail = code => ({ ok: false, code })
function parseMutation(input, ordinaryOnly) {
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || !Number.isSafeInteger(input.revision) || input.revision < 0
    || typeof input.action !== 'string' || !Object.hasOwn(actions, input.action)) return fail('invalid')

  const { action, revision } = input
  const fields = actions[action]
  const allowProtection = !ordinaryOnly && action === 'addGroup'
  if (Object.keys(input).some(field => field !== 'action' && field !== 'revision'
    && !fields.includes(field) && !(allowProtection && field === 'protection'))) return fail('invalid')

  const mutation = { action, revision }
  if (allowProtection && Object.hasOwn(input, 'protection')) {
    const parsed = protectionSchema.safeParse(input.protection)
    if (!parsed.success) return fail('invalid')
    mutation.protection = parsed.data
  }
  for (const field of fields) {
    const text = input[field]
    if (typeof text !== 'string') return fail('invalid')
    if (field === 'groupId' || field === 'entryId') {
      if (!idSchema.safeParse(text).success) return fail('invalid')
      mutation[field] = text
    } else if (field === 'value') {
      // HTTP's limit depends on the committed group's protection; check in the queue.
      if (ordinaryOnly && text.length > limits.value) return fail('limit')
      mutation.value = text
    } else {
      if (text.length > limits[field]) return fail('limit')
      const normalized = text.trim()
      if (normalized.length === 0) return fail('invalid')
      mutation[field] = normalized
    }
  }
  return { ok: true, mutation }
}

function applyMutation(state, groupIndex, { action, entryId, name, key, value, protection }) {
  // Work on a copy: Domain.global.get() returns its live committed object.
  const next = structuredClone(state)
  const groups = next.groups
  const result = { ok: true, state: next }
  if (action === 'addGroup') {
    if (groups.some(group => group.name === name)) return fail('duplicateGroup')
    result.groupId = randomUUID()
    groups.push({ id: result.groupId, name, entries: [], ...(protection ? { protection } : {}) })
  } else {
    const group = groups[groupIndex]
    if (action === 'renameGroup') {
      if (groups.some(other => other !== group && other.name === name)) return fail('duplicateGroup')
      group.name = name
    } else if (action === 'deleteGroup') {
      groups.splice(groupIndex, 1)
    } else if (action === 'addEntry') {
      if (group.entries.some(entry => entry.key === key)) return fail('duplicateKey')
      result.entryId = randomUUID()
      group.entries.push({ id: result.entryId, key, value })
    } else {
      const entryIndex = group.entries.findIndex(entry => entry.id === entryId)
      if (entryIndex === -1) return fail('notFound')
      if (action === 'deleteEntry') {
        group.entries.splice(entryIndex, 1)
      } else {
        if (group.entries.some((entry, index) => index !== entryIndex && entry.key === key)) return fail('duplicateKey')
        group.entries[entryIndex] = { id: entryId, key, value }
      }
    }
  }
  next.revision += 1
  return result
}

export function createStore(storageDomain) {
  const ready = Promise.resolve().then(() => storageDomain.open(domainSpec)).catch(() => undefined)
  let pending = Promise.resolve()
  let closing

  async function getState({ ordinaryOnly = false } = {}) {
    if (closing) return fail('unavailable')
    try {
      const domain = await ready
      if (!domain || closing) return fail('unavailable')
      const state = domain.global.get()
      const visible = ordinaryOnly ? { revision: state.revision, groups: state.groups.filter(group => !group.protection) } : state
      return { ok: true, state: structuredClone(visible) }
    } catch {
      return fail('unavailable')
    }
  }

  function mutate(input, signal, { ordinaryOnly = false } = {}) {
    const parsed = parseMutation(input, ordinaryOnly)
    if (!parsed.ok) return Promise.resolve(parsed)
    if (closing || signal?.aborted) return Promise.resolve(fail('unavailable'))

    // global.set() alone only serializes writes. Keep the compare, edit and
    // durability await in the same queue slot to make the revision check atomic.
    const write = pending.then(async () => {
      try {
        const domain = await ready
        if (!domain || signal?.aborted) return fail('unavailable')
        const current = domain.global.get()
        const { groupId, revision, value } = parsed.mutation
        const groupIndex = groupId === undefined ? -1 : current.groups.findIndex(group => group.id === groupId)
        const group = current.groups[groupIndex]
        // Check agent visibility against the committed group in this queue slot.
        if (ordinaryOnly && groupId !== undefined && (!group || group.protection)) return fail('notFound')
        if (current.revision !== revision) return fail('conflict')
        if (current.revision === Number.MAX_SAFE_INTEGER) return fail('limit')
        if (groupId !== undefined && !group) return fail('notFound')
        const problem = value === undefined ? undefined : valueProblem(value, group.protection)
        if (problem) return fail(problem)
        const result = applyMutation(current, groupIndex, parsed.mutation)
        if (!result.ok) return result
        if (Buffer.byteLength(JSON.stringify(result.state)) > limits.stateBytes) return fail('limit')
        // Keep the Domain-owned parsed copy separate from the response object.
        const commit = stateSchema.safeParse(result.state)
        if (!commit.success) return fail('unavailable')
        await domain.global.set(commit.data)
        if (!ordinaryOnly) return result
        const { state, ...summary } = result
        return { ...summary, revision: state.revision }
      } catch {
        return fail('unavailable')
      }
    })
    pending = write.then(() => {}, () => {})
    return write
  }

  function close() {
    closing ??= pending.then(async () => { await (await ready)?.close() })
    return closing
  }

  return { getState, mutate, close }
}
