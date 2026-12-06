import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Load the module's pure view/command helpers without mounting a browser client.
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
let factory;
new Function('window', source)({ __ModuleLoader__: { load(module) { factory = module.factory; } } });
const { visibleHandoffs, handoffAnswerBody, isWorkSession, realSessionFor } = factory(() => ({ createElement() {} })).__work;

const tasks = [
  { id: 'done', fromIdentityId: 'ada', toIdentityId: 'eli', status: 'done', updatedAt: '2026-12-04T10:04:00Z' },
  { id: 'needs', fromIdentityId: 'eli', toIdentityId: 'ada', status: 'needs_you', updatedAt: '2026-12-04T10:00:00Z' },
  { id: 'queued', fromIdentityId: 'eli', toIdentityId: 'ada', status: 'queued', updatedAt: '2026-12-04T10:02:00Z' },
  { id: 'other', fromIdentityId: 'eli', toIdentityId: 'jo', status: 'working', updatedAt: '2026-12-04T10:03:00Z' },
];

const ids = (identity = '', filter = 'all') => visibleHandoffs(tasks, identity, filter).map((task) => task.id);

test('work filters are relative to the selected identity and prioritize owner questions', () => {
  assert.deepEqual(ids(), ['needs', 'done', 'other', 'queued']);
  assert.deepEqual(ids('ada'), ['needs', 'done', 'queued']);
  assert.deepEqual(ids('ada', 'incoming'), ['needs', 'queued']);
  assert.deepEqual(ids('ada', 'outgoing'), ['done']);
  assert.deepEqual(ids('jo', 'needs_you'), []);
  assert.deepEqual(ids('', 'needs_you'), ['needs']);
  assert.deepEqual(ids('', 'incoming'), []);
  assert.deepEqual(tasks.map((task) => task.id), ['done', 'needs', 'queued', 'other']);
});

test('answer requires an open question version and never sends identity or session selectors', () => {
  const task = {
    ...tasks[1], questionId: 'q1', question: 'Do it?', fromSessionId: 'private', toSessionId: 'worker',
  };
  assert.deepEqual(handoffAnswerBody(task, '  Yes, with the tests.\n'), {
    id: 'needs', questionId: 'q1', answer: 'Yes, with the tests.',
  });
  assert.equal(handoffAnswerBody(task, '   '), null);
  assert.equal(handoffAnswerBody(task, '🙂'.repeat(2001)), null);
  assert.equal(handoffAnswerBody(task, '🙂'.repeat(2000)).answer.length, 4000);
  assert.equal(handoffAnswerBody({ ...task, questionId: undefined }, 'Yes'), null);
  assert.equal(handoffAnswerBody({ ...task, status: 'working' }, 'Yes'), null);
});

test('work session IDs are excluded from normal private recency, even on stale Host or catalog responses', () => {
  const worker = 'session-handoff-12345678-1234-4321-8123-123456789abc';
  assert.equal(isWorkSession(worker), true);
  assert.equal(isWorkSession('session-handoff-not-a-worker-id'), false);
  const workspace = { workspaceId: 'home', sessionIds: [worker, 'private'] };
  const byId = { [worker]: { blank: false }, private: { blank: false } };
  const get = (service) => ({
    sessions: { list: { getSnapshot: () => ({ byId }) } },
    workspaces: { list: { getSnapshot: () => ({ items: [workspace] }) } },
  })[service];
  assert.equal(realSessionFor({ get }, 'home', worker), 'private');
  assert.equal(realSessionFor({ get: () => undefined }, 'home', worker), null);
  assert.equal(realSessionFor({ get }, null, 'private'), 'private');
});
