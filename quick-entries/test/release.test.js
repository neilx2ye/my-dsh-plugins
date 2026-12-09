import assert from 'node:assert/strict'
import test from 'node:test'
import { apply } from '../index.js'
import { createVault } from '../vault.js'
import { createTotp } from '../totp.js'

test('encrypted values round trip but never appear in the agent tool', async () => {
  let route, tool
  apply({
    effect(init) { init() },
    storageDomain: { open(spec) {
      let state = spec.global.initial
      return { global: { get: () => state, set: next => { state = next } }, close() {} }
    } },
    connection: { fetch: { register: value => { route = value } } },
    tools: { register: value => { tool = value } },
  })
  const post = async input => (await route.fetch(new Request(`https://example.test${route.path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input),
  }))).json()
  const vault = createVault()
  const { key, protection } = await vault.createProtection('offline-test-passphrase')
  const value = 'offline test value'
  const encrypted = await vault.encrypt(key, protection, 'Example', value)
  assert.notEqual(value, encrypted)
  assert.equal(await vault.decrypt(key, protection, 'Example', encrypted), value)
  await assert.rejects(vault.decrypt(key, protection, 'Other key', encrypted))
  const { groupId } = await post({ action: 'addGroup', revision: 0, name: 'Example encrypted group', protection })
  const { entryId } = await post({ action: 'addEntry', revision: 1, groupId, key: 'Example', value: encrypted })
  assert.ok(entryId)
  assert.deepEqual((await tool.execute({ action: 'list' })).groups, [])
  assert.deepEqual(await tool.execute({ action: 'get', groupId, entryId }), { ok: false, code: 'notFound' })
  assert.deepEqual(await tool.execute({ action: 'deleteGroup', groupId, revision: 2 }), { ok: false, code: 'notFound' })
  assert.equal((await tool.execute({ action: 'addGroup', revision: 1, name: 'Stale revision' })).code, 'conflict')
})

test('six-digit TOTP matches the public RFC 6238 test vector modulo one million', async () => {
  const totp = createTotp()
  const config = await totp.prepare('GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ')
  assert.equal((await totp.code(config, 59000)).code, '287082')
})
