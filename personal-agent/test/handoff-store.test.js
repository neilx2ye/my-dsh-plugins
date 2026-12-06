import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { mkdir, readFile, readdir, rm, rmdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openHandoffStore } from '../lib/handoff-store.js';

const createdAt = '2026-12-04T06:00:00.000Z';
const updatedAt = '2026-12-04T06:01:00.000Z';

function handoff(id = 'handoff-1', fields = {}) {
  return {
    id,
    originKey: `source-session:turn:${id}`,
    fromIdentityId: 'source',
    fromSessionId: 'source-session',
    toIdentityId: 'target',
    toSessionId: 'target-session',
    title: 'Write migration notes',
    instructions: 'Summarize the changes and leave a draft.',
    status: 'queued',
    createdAt,
    updatedAt: createdAt,
    deliveries: [{ kind: 'request', requestId: `request:${id}`, text: 'Summarize the changes.' }],
    ...fields,
  };
}

function location(t) {
  const directory = mkdtempSync(join(tmpdir(), 'personal-agent-handoff-store-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  return { directory, file: join(directory, 'handoffs.json') };
}

const rejectsWith = (code) => ({ code });

function reverseKeys(row) {
  return Object.fromEntries(Object.entries(row).reverse());
}

test('starts empty and exposes only detached committed snapshots, newest first', async (t) => {
  const { file } = location(t);
  const store = await openHandoffStore(file);
  assert.deepEqual(store.list(), []);
  assert.equal(store.get('handoff-1'), undefined);

  const input = handoff('handoff-1', { createdAt: updatedAt, updatedAt });
  const pending = store.create(input);
  assert.equal(store.get(input.id), undefined);
  input.deliveries[0].text = 'tampered input';
  const committed = await pending;
  assert.equal(committed.deliveries[0].text, 'Summarize the changes.');
  committed.deliveries[0].text = 'tampered result';
  store.get(input.id).deliveries[0].text = 'tampered read';
  assert.equal(store.get(input.id).deliveries[0].text, 'Summarize the changes.');

  await store.create(handoff('handoff-2'));
  await store.create(handoff('handoff-3', { createdAt: updatedAt, updatedAt }));
  const list = store.list();
  assert.deepEqual(list.map((row) => row.id), ['handoff-3', 'handoff-1', 'handoff-2']);
  assert.ok(Object.isFrozen(list));
  assert.ok(Object.isFrozen(list[0]));
  assert.ok(Object.isFrozen(list[0].deliveries));
  assert.ok(Object.isFrozen(list[0].deliveries[0]));
});

test('the original create effect replays after mutation and reopen; changed input conflicts', async (t) => {
  const { file } = location(t);
  const store = await openHandoffStore(file);
  const input = handoff();
  assert.deepEqual(await store.create(input), input);
  await store.mutate(input.id, (row) => {
    row.status = 'done';
    row.updatedAt = updatedAt;
    row.result = { text: 'Summary done', links: ['file:notes.md'] };
    row.deliveries.push({ kind: 'result', requestId: 'result-1', text: row.result.text, acceptedAt: updatedAt, attempts: 2 });
    return row;
  });
  const reopened = await openHandoffStore(file);
  const replayInput = reverseKeys({ ...input, deliveries: input.deliveries.map(reverseKeys) });
  const replayed = await reopened.create(replayInput);
  assert.equal(replayed.status, 'done');
  assert.equal(replayed.deliveries[1].attempts, 2);
  assert.deepEqual(replayed.result, { text: 'Summary done', links: ['file:notes.md'] });
  assert.deepEqual(reopened.list(), [replayed]);
  await assert.rejects(reopened.create({ ...input, instructions: 'Different work' }), rejectsWith('HANDOFF_ORIGIN_CONFLICT'));
  await assert.rejects(reopened.create({ ...input, id: 'different-id' }), rejectsWith('HANDOFF_ORIGIN_CONFLICT'));
  await assert.rejects(reopened.create({ ...input, originKey: 'different-origin' }), rejectsWith('HANDOFF_ID_CONFLICT'));
  assert.deepEqual((await openHandoffStore(file)).list(), [replayed]);
});

test('concurrent operations are serialized across handles without losing deliveries', async (t) => {
  const { file } = location(t);
  const [a, b] = await Promise.all([openHandoffStore(file), openHandoffStore(file)]);
  const input = handoff();
  assert.deepEqual(await Promise.all([a.create(input), b.create(input), a.create(input)]), [input, input, input]);
  const jobs = Array.from({ length: 12 }, (_, index) => (index % 2 === 0 ? a : b).mutate(input.id, (row) => {
    row.deliveries.push({ kind: 'answer', requestId: `answer:${index}`, text: `${index}`, details: { index } });
    row.status = index === 11 ? 'done' : 'working';
    return row;
  }));
  const results = await Promise.all(jobs);
  assert.deepEqual(results.map((row) => row.deliveries.length), Array.from({ length: 12 }, (_, i) => i + 2));
  const reopened = await openHandoffStore(file);
  assert.equal(reopened.get(input.id).status, 'done');
  assert.deepEqual(a.get(input.id), b.get(input.id));
  assert.deepEqual(reopened.get(input.id).deliveries.slice(1).map((item) => item.details.index), Array.from({ length: 12 }, (_, i) => i));
});

test('no-op and invalid reducers leave the previous row and bytes intact', async (t) => {
  const { file } = location(t);
  const store = await openHandoffStore(file);
  const input = handoff();
  await store.create(input);
  const bytes = await readFile(file);
  const noop = await store.mutate(input.id, (row) => {
    row.status = 'working';
    row.deliveries.length = 0;
  });
  assert.deepEqual(noop, input);
  await assert.rejects(store.mutate('unknown', () => assert.fail('must not invoke reducer')), rejectsWith('HANDOFF_UNKNOWN_ID'));
  for (const key of ['id', 'originKey', 'fromIdentityId', 'fromSessionId', 'toIdentityId', 'toSessionId', 'createdAt']) {
    await assert.rejects(store.mutate(input.id, (row) => ({ ...row, [key]: key === 'createdAt' ? updatedAt : 'changed' })), /cannot change/);
  }
  await assert.rejects(store.mutate(input.id, () => { throw new Error('reducer failed'); }), /reducer failed/);
  await assert.rejects(store.mutate(input.id, async (row) => ({ ...row, status: 'working' })), /synchronous reducer/);
  await assert.rejects(store.mutate(input.id, (row) => ({ ...row, status: 'unknown' })), /unknown status/);
  await assert.rejects(store.mutate(input.id, (row) => ({ ...row, deliveries: [{ text: undefined }] })), /expected a JSON value/);
  assert.deepEqual(await readFile(file), bytes);
  assert.deepEqual(store.get(input.id), input);
  await store.mutate(input.id, (row) => ({ ...row, status: 'needs_you', question: 'Which branch?' }));
  assert.equal(store.get(input.id).question, 'Which branch?');
});

test('malformed data, an unknown version, and duplicate rows fail closed', async (t) => {
  const { file } = location(t);
  const store = await openHandoffStore(file);
  await store.create(handoff());
  const valid = await readFile(file, 'utf8');
  const data = JSON.parse(valid);
  for (const corrupt of [
    '{invalid json',
    JSON.stringify({ version: 999, entries: [] }),
    JSON.stringify({ ...data, entries: [data.entries[0], data.entries[0]] }),
    JSON.stringify({ ...data, entries: [{ ...data.entries[0], fingerprint: 'invalid' }] }),
    JSON.stringify({ ...data, entries: [{ ...data.entries[0], row: { ...data.entries[0].row, status: 'invalid' } }] }),
  ]) {
    await writeFile(file, corrupt);
    await assert.rejects(openHandoffStore(file), rejectsWith('HANDOFF_CORRUPT_STORE'));
    await assert.rejects(store.create(handoff('new')), rejectsWith('HANDOFF_CORRUPT_STORE'));
    assert.equal(await readFile(file, 'utf8'), corrupt);
  }
  await writeFile(file, valid);
  const recovered = await openHandoffStore(file);
  assert.deepEqual(recovered.list(), [handoff()]);
});

test('failed commits never publish and are removed from the write queue', async (t) => {
  const { directory, file } = location(t);
  const store = await openHandoffStore(file);
  await mkdir(file); // Force rename to fail after writing the temporary file.
  await assert.rejects(store.create(handoff()));
  assert.deepEqual(store.list(), []);
  assert.deepEqual(await readdir(directory), ['handoffs.json']);
  await rmdir(file);
  assert.deepEqual(await store.create(handoff()), handoff());
});

test('rejects oversized coordinator payloads without dropping or retaining part of them', async (t) => {
  const { file } = location(t);
  const store = await openHandoffStore(file);
  const input = handoff();
  await store.create(input);
  await assert.rejects(store.mutate(input.id, (row) => ({
    ...row,
    deliveries: [...row.deliveries, { kind: 'result', text: 'x'.repeat(256 * 1024) }],
  })), /size limit/);
  assert.deepEqual((await openHandoffStore(file)).list(), [input]);
});
