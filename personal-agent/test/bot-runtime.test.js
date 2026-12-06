import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { botNotices, boundedBotLookup, createBotRuntimeStore, flattenBotModelCatalog, normalizeBotRuntimePatch, seedBotModel, validateBotModel } from '../lib/bot-runtime.js';

const defaults = { paused: false, model: null, notifications: { needsYou: true, done: true, failed: true } };
const selection = { provider: 'other', model: 'same/model-id', reasoningEffort: 'high' };

async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(), 'personal-agent-bot-runtime-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

test('runtime defaults are detached and patches write only the requested Bot fields', async (t) => {
  const dir = await temporary(t);
  const file = join(dir, 'bot-runtime.json');
  const store = createBotRuntimeStore(file);
  const detached = store.get('ada');
  assert.deepEqual(detached, defaults);
  detached.notifications.failed = false;
  assert.deepEqual(store.get('ada'), defaults);
  await Promise.all([
    store.update('ada', { model: selection }),
    createBotRuntimeStore(file).update('ada', { paused: true }),
    store.update('ada', { notifications: { done: false } }),
    store.update('other', { notifications: { failed: false } }),
  ]);
  assert.deepEqual(store.get('ada'), { paused: true, model: selection, notifications: { needsYou: true, done: false, failed: true } });
  assert.deepEqual(store.get('other'), { ...defaults, notifications: { needsYou: true, done: true, failed: false } });
  assert.deepEqual((await readdir(dir)).sort(), ['bot-runtime.json']);
  if (process.platform !== 'win32') assert.equal((await stat(file)).mode & 0o777, 0o600);

  // A different module generation has no shared store cache, like a Host restart.
  const reopened = (await import('../lib/bot-runtime.js?test-restart')).createBotRuntimeStore(file);
  assert.deepEqual(reopened.get('ada'), store.get('ada'));
  await reopened.update('ada', { model: null });
  assert.equal(reopened.get('ada').model, null);
  assert.equal(reopened.get('ada').paused, true);
  await reopened.remove('ada');
  assert.deepEqual(reopened.get('ada'), defaults);
});

test('corrupt stores are never silently overwritten; a failed write does not publish a value', async (t) => {
  const dir = await temporary(t);
  const corrupt = join(dir, 'bad.json');
  await writeFile(corrupt, '{"version":400,"identities":[]}');
  const broken = createBotRuntimeStore(corrupt);
  assert.throws(() => broken.assertReadable(), { code: 'bot-runtime-store' });
  await assert.rejects(broken.update('ada', { paused: true }), { code: 'bot-runtime-store' });
  assert.equal(await readFile(corrupt, 'utf8'), '{"version":400,"identities":[]}');
  const other = createBotRuntimeStore(join(dir, 'regular', 'config.json'));
  await writeFile(join(dir, 'regular'), 'not a directory');
  await assert.rejects(other.update('ada', { paused: true }));
  assert.deepEqual(other.get('ada'), defaults);
});

test('runtime patches reject invalid or unknown settings and preserve exact provider-owned IDs', () => {
  assert.deepEqual(normalizeBotRuntimePatch({ model: selection }), { model: selection });
  assert.deepEqual(normalizeBotRuntimePatch({ paused: false, model: null, notifications: { done: false } }), { paused: false, model: null, notifications: { done: false } });
  for (const patch of [null, [], { provider: 'x' }, { paused: 0 }, { model: { provider: ' provider', model: 'm' } },
    { model: { provider: 'provider', model: 'm', reasoningEffort: null } }, { notifications: { needs_you: true } },
    { notifications: { failed: 'false' } }]) assert.throws(() => normalizeBotRuntimePatch(patch), { code: 'bot-runtime-invalid' });
});

test('catalog exposes only exact routable pairs and model-owned effort choices', () => {
  const models = flattenBotModelCatalog({ groups: [
    { id: 'first', models: [{ id: selection.model, name: 'Fast' }] },
    { id: 'other', models: [{ id: selection.model, name: 'Deliberate', description: 'ignored', reasoning: { efforts: [{ id: 'high' }, { id: 'high' }, { id: 'low' }] } }] },
  ], failures: [{ id: 'secret', message: 'not exposed' }] });
  assert.deepEqual(models, [ { provider: 'first', model: selection.model, label: 'Fast' },
    { provider: 'other', model: selection.model, label: 'Deliberate', reasoningEfforts: ['high', 'low'] } ]);
  assert.doesNotThrow(() => validateBotModel(selection, models));
  assert.throws(() => validateBotModel({ ...selection, provider: 'first' }, models), { code: 'bot-effort-unavailable' });
  assert.throws(() => validateBotModel({ ...selection, provider: 'missing' }, models), { code: 'bot-model-unavailable' });
  assert.doesNotThrow(() => validateBotModel(null, []));
});

test('only a blank unseeded Session gets its exact saved model selected', () => {
  const calls = [];
  let events = [];
  const agent = { session: { header: {}, snapshotEvents: () => events }, model: { select: (model) => calls.push(model) } };
  assert.equal(seedBotModel(agent, selection), true);
  assert.deepEqual(calls, [selection]);
  for (const type of ['model/selection', 'turn/start', 'request/header']) {
    events = [{ type }];
    assert.equal(seedBotModel(agent, selection), false);
  }
  events = [];
  agent.session.header.isSeeded = true;
  assert.equal(seedBotModel(agent, selection), false);
  agent.session.header.isSeeded = false;
  agent.session.header.origin = 'subagent';
  assert.equal(seedBotModel(agent, selection), false);
  assert.equal(seedBotModel(agent, null), false);
  assert.equal(calls.length, 1);
});

test('model discovery is bounded even when the adapter never resolves', async () => {
  const controller = new AbortController();
  const run = boundedBotLookup(() => new Promise(() => {}), controller.signal);
  const reason = new Error('deadline');
  controller.abort(reason);
  await assert.rejects(run, /deadline/);
});

test('committed notices are ordered, bounded, and expose title rather than task report', () => {
  const rows = [
    { id: 'a', toIdentityId: 'ada', title: 'First', result: 'private', notices: [null, { id: 'old', kind: 'needsYou', at: '2026-11-28T01:00:00Z' }, { id: 'bad', kind: 'invented', at: '2026-12-01T00:00:00Z' }] },
    { id: 'b', toIdentityId: 'ada', title: 'Second', notices: [{ id: 'new', kind: 'failed', at: '2026-11-29T01:00:00Z' }] },
    { id: 'c', toIdentityId: 'deleted', title: 'Deleted', notices: [{ id: 'x', kind: 'done', at: '2026-12-01T00:00:00Z' }] },
  ];
  const identity = (id) => id === 'ada' ? { id, name: 'Ada' } : undefined;
  assert.deepEqual(botNotices(rows, identity, 1), [{ id: 'new', kind: 'failed', at: '2026-11-29T01:00:00Z', taskId: 'b', title: 'Second', botId: 'ada', botName: 'Ada' }]);
  assert.deepEqual(botNotices(rows, identity).map(({ id }) => id), ['new', 'old']);
});
