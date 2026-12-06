import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import {
  DELEGATION_EVENT,
  DELEGATION_TOOLS,
  createDelegationChoices,
  delegationDenyFilter,
  readDelegationChoice,
} from '../lib/delegation.js';

const on = { type: DELEGATION_EVENT, data: { enabled: true } };
const off = { type: DELEGATION_EVENT, data: { enabled: false } };

test('a conversation without a recorded choice may not spawn subagents', () => {
  assert.equal(readDelegationChoice([]), false);
  assert.equal(readDelegationChoice([{ type: 'turn/start', data: {} }]), false);
});

test('the last recorded selection wins', () => {
  assert.equal(readDelegationChoice([on]), true);
  assert.equal(readDelegationChoice([on, off]), false);
  assert.equal(readDelegationChoice([on, off, on]), true);
});

test('an unrelated later event does not reset the selection', () => {
  assert.equal(readDelegationChoice([on, { type: 'turn/end', data: {} }]), true);
});

test('a malformed selection counts as off rather than granting permission', () => {
  assert.equal(readDelegationChoice([{ type: DELEGATION_EVENT, data: {} }]), false);
  assert.equal(readDelegationChoice([{ type: DELEGATION_EVENT, data: null }]), false);
  assert.equal(readDelegationChoice([{ type: DELEGATION_EVENT, data: { enabled: 'yes' } }]), false);
  assert.equal(readDelegationChoice(undefined), false);
});

test('the deny filter names every delegation tool and nothing else', () => {
  const filter = delegationDenyFilter();
  assert.deepEqual([...filter.deny].sort(), [...DELEGATION_TOOLS].sort());
  assert.ok(filter.deny.includes('subagent'));
  assert.ok(filter.deny.includes('workflow'));
  assert.equal(filter.deny.includes('bash'), false);
});

test('the deny filter is a fresh copy each time', () => {
  const first = delegationDenyFilter();
  first.deny.push('bash');
  assert.equal(delegationDenyFilter().deny.includes('bash'), false);
});

test('only a new owner opt-in grants handoffs; its choice survives reopen without a Session event', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'delegation-test-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = join(dir, 'delegation.json');
  const session = { id: 'private', log: [on] };
  const choices = createDelegationChoices(file);
  assert.equal(choices.get(session, 'ada'), true);
  assert.equal(choices.get(session, 'ada', { legacy: false }), false);
  await choices.set(session.id, 'ada', true);
  const restored = createDelegationChoices(file);
  assert.equal(restored.get(session, 'ada', { legacy: false }), true);
  assert.equal(restored.get(session, 'eli', { legacy: false }), false);
  await restored.set(session.id, 'ada', false);
  assert.equal(createDelegationChoices(file).get(session, 'ada'), false);
  await writeFile(file, 'invalid');
  const corrupt = createDelegationChoices(file);
  assert.equal(corrupt.get(session, 'ada'), false);
  await assert.rejects(corrupt.set(session.id, 'ada', true));
});