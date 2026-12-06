import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openHandoffStore } from '../lib/handoff-store.js';
import { HandoffError, handoffCoordinator, readHandoffJournal, workSessionTaskId } from '../lib/handoffs.js';

function fakeAgent(id) {
  const events = [];
  const nextTurn = [];
  const sent = [];
  let turn = 0;
  const agent = {
    session: { id, snapshotEvents: (offset) => events.slice(offset) },
    status: 'idle', inbox: { nextTurn }, sent,
    followup(message) {
      sent.push(message);
      nextTurn.push(message);
      events.push({ type: 'agent/inbox/spliced', data: { inserted: [message] } });
    },
    start(message = nextTurn.shift()) {
      agent.status = 'running';
      events.push({ type: 'turn/start', data: { turn: ++turn } });
      if (message) events.push({ type: 'user/message', data: message });
    },
    end(kind = 'completed') {
      events.push({ type: 'turn/end', data: { turn, reason: { kind } } });
      agent.status = 'idle';
    },
  };
  return agent;
}

async function fixture(t, policy = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'personal-handoff-test-'));
  const file = join(dir, 'handoffs.json');
  const agents = new Map([['source', fakeAgent('source')]]);
  const logs = [];
  t.after(() => rm(dir, { recursive: true, force: true }));
  const store = await openHandoffStore(file);
  let flush = async () => true;
  let originGone = false;
  const make = (currentStore = store) => {
    const controller = new AbortController();
    t.after(() => controller.abort());
    const coordinator = handoffCoordinator({ ...policy, store: currentStore, signal: controller.signal, log: (error) => logs.push(error),
      async openAgent(row, delivery) {
        const returning = delivery.kind === 'result';
        if (returning && originGone) throw new HandoffError('gone', 'Original conversation was archived.');
        const id = returning ? row.fromSessionId : row.toSessionId;
        if (!agents.has(id)) agents.set(id, fakeAgent(id));
        return agents.get(id);
      }, flush: (...args) => flush(...args),
    });
    return { coordinator, stop: () => controller.abort() };
  };
  return { ...make(), make, file, store, agents, logs, setFlush: (fn) => { flush = fn; }, removeOrigin: () => { originGone = true; } };
}

const input = { fromIdentityId: 'first', fromSessionId: 'source', toIdentityId: 'second', title: 'Check totals',
  instructions: 'Report whether the totals match.', originKey: 'source:call-a' };

async function receive(f, params = input) {
  const row = await f.coordinator.create(params);
  await f.coordinator.enqueue(row.id);
  const worker = f.agents.get(row.toSessionId);
  worker.start();
  return { row, worker };
}

function report(f, row, worker, overrides) {
  return f.coordinator.report({ id: row.id, session: worker.session, identityId: 'second', callId: 'report-1',
    status: 'done', text: 'Totals match.', ...overrides });
}

test('delegates to a reserved identity conversation and returns exactly one report to the original chat', async (t) => {
  const f = await fixture(t);
  const { row, worker } = await receive(f);
  assert.equal(workSessionTaskId(row.toSessionId), row.id);
  assert.equal(row.status, 'queued');
  assert.equal(f.store.get(row.id).status, 'working');
  assert.equal(worker.sent.length, 1);
  assert.equal(worker.sent[0].source.kind, 'agent-message');
  await assert.rejects(report(f, row, worker, { identityId: 'first' }), /Only the task/);
  await assert.rejects(report(f, row, f.agents.get('source')), /Only the task/);
  assert.equal((await report(f, row, worker)).status, 'done');
  await report(f, row, worker);
  worker.end();
  await f.coordinator.enqueue(row.id);
  const result = f.agents.get('source').sent;
  assert.equal(result.length, 1);
  assert.equal(result[0].source.senderSessionId, row.toSessionId);
  assert.match(result[0].content[0].text, /Totals match/);
  assert.equal(f.store.get(row.id).result, 'Totals match.');
  assert.equal((await f.coordinator.create(input)).id, row.id);
  await assert.rejects(f.coordinator.create({ ...input, title: 'Other' }), /different task/);
  await f.coordinator.enqueue(row.id);
  assert.equal(worker.sent.length, 1);
  assert.equal(result.length, 1);
  assert.deepEqual(f.logs, []);
});

test('needs you pauses; a versioned owner answer resumes original worker only once', async (t) => {
  const f = await fixture(t);
  const { row, worker } = await receive(f);
  const asked = await report(f, row, worker, { status: 'needs_you', text: 'Which month?' });
  assert.equal(asked.status, 'needs_you');
  worker.end();
  await f.coordinator.enqueue(row.id);
  assert.equal(f.agents.get('source').sent.length, 0);
  await assert.rejects(f.coordinator.answer({ id: row.id, questionId: 'old', answer: 'May' }), /no longer open/);
  const answer = { id: row.id, questionId: asked.questionId, answer: 'May' };
  await Promise.all([f.coordinator.answer(answer), f.coordinator.answer(answer)]);
  await f.coordinator.enqueue(row.id);
  assert.equal(worker.sent.length, 2);
  assert.match(worker.sent[1].content[0].text, /May/);
  // A human turn not carrying this task input cannot settle its work.
  worker.start({ source: { kind: 'user' }, id: 'other' });
  await assert.rejects(report(f, row, worker, { callId: 'early' }), /active task turn/);
  worker.end();
  worker.start();
  await report(f, row, worker, { callId: 'report-2' });
  await f.coordinator.enqueue(row.id);
  assert.equal(f.agents.get('source').sent.length, 1);
  assert.equal(f.store.get(row.id).status, 'done');
});

test('host recovery reconciles the persisted request ID without repeating accepted work', async (t) => {
  const f = await fixture(t);
  f.setFlush(async () => { throw new Error('flush temporary'); });
  const row = await f.coordinator.create(input);
  await f.coordinator.enqueue(row.id);
  const worker = f.agents.get(row.toSessionId);
  assert.equal(worker.sent.length, 1);
  assert.equal(f.store.get(row.id).status, 'queued');
  f.stop();
  const reopened = await openHandoffStore(f.file);
  const recovered = f.make(reopened);
  f.setFlush(async () => true);
  await recovered.coordinator.sweep({ recover: true });
  assert.equal(reopened.get(row.id).status, 'working');
  assert.equal(worker.sent.length, 1);
  worker.start();
  worker.end('interrupted');
  await recovered.coordinator.sweep({ recover: true });
  assert.equal(reopened.get(row.id).status, 'failed');
  assert.match(reopened.get(row.id).error, /interrupted/);
  assert.equal(f.agents.get('source').sent.length, 1);
});

test('no report is not success; archived return destination leaves the failure visible in Work', async (t) => {
  const f = await fixture(t);
  const { row, worker } = await receive(f);
  worker.end();
  f.removeOrigin();
  await f.coordinator.enqueue(row.id);
  const saved = f.store.get(row.id);
  assert.equal(saved.status, 'failed');
  assert.match(saved.error, /without reporting/);
  assert.match(saved.deliveryError, /archived/);
  assert.equal(f.agents.get('source').sent.length, 0);
});

test('pausing denies new dispatches but not replays, reports or answers for accepted work', async (t) => {
  const paused = new Set();
  const f = await fixture(t, { assertAdmission(from, to) {
    if ([from, to].some((id) => paused.has(id))) throw new HandoffError('handoff-paused', 'Bot paused');
  } });
  const { row, worker } = await receive(f);
  paused.add(input.toIdentityId);
  await assert.rejects(f.coordinator.create({ ...input, originKey: 'new-call' }), /paused/);
  assert.equal((await f.coordinator.create(input)).id, row.id);
  const asked = await report(f, row, worker, { status: 'needs_you', text: 'Which total?' });
  worker.end();
  await f.coordinator.answer({ id: row.id, questionId: asked.questionId, answer: 'All of them.' });
  await f.coordinator.enqueue(row.id);
  worker.start();
  await report(f, row, worker, { callId: 'report-2' });
  await f.coordinator.enqueue(row.id);
  assert.equal(f.store.get(row.id).status, 'done');
  assert.equal(f.store.list().length, 1);
  paused.clear();
  paused.add(input.fromIdentityId);
  await assert.rejects(f.coordinator.create({ ...input, originKey: 'other-call' }), /paused/);
});

test('independent notification preferences control committed events, not workflow state', async (t) => {
  const enabled = { needsYou: true, done: false, failed: true };
  const f = await fixture(t, { noticeEnabled(id, kind) { assert.equal(id, input.toIdentityId); return enabled[kind]; } });
  const { row, worker } = await receive(f);
  const asked = await report(f, row, worker, { status: 'needs_you', text: 'Which week?' });
  await report(f, row, worker, { status: 'needs_you', text: 'Which week?' });
  assert.deepEqual(f.store.get(row.id).notices.map(({ kind }) => kind), ['needsYou']);
  const recordedId = f.store.get(row.id).notices[0].id;
  worker.end();
  await f.coordinator.answer({ id: row.id, questionId: asked.questionId, answer: 'Last week.' });
  await f.coordinator.enqueue(row.id);
  worker.start();
  await report(f, row, worker, { callId: 'report-2' });
  await f.coordinator.enqueue(row.id);
  assert.equal(f.store.get(row.id).status, 'done');
  assert.deepEqual(f.store.get(row.id).notices.map(({ id }) => id), [recordedId]);
  const second = await receive(f, { ...input, originKey: 'next-request' });
  second.worker.end('error');
  await f.coordinator.enqueue(second.row.id);
  const reopened = await openHandoffStore(f.file);
  assert.deepEqual(reopened.get(second.row.id).notices.map(({ kind }) => kind), ['failed']);
  assert.equal(reopened.get(row.id).notices[0].id, recordedId);
  const feed = reopened.listNoticeRows();
  assert.equal(feed.length, 2);
  assert.ok(feed.every((entry) => Object.keys(entry).sort().join(',') === 'id,notices,title,toIdentityId'));
  assert.equal(Object.isFrozen(feed[0].notices), true);
});

test('owner-turn evidence distinguishes a real owner prompt from relay and restricted remote input', () => {
  const worker = fakeAgent('current');
  worker.start({ id: 'relay', source: { kind: 'agent-message' } });
  assert.equal(readHandoffJournal(worker.session, 'relay').ownerTurn, false);
  assert.equal(readHandoffJournal(worker.session, 'relay').inWorkTurn, true);
  worker.end();
  worker.start({ id: 'guest', source: { kind: 'user', principal: { kind: 'guest' } } });
  assert.equal(readHandoffJournal(worker.session).ownerTurn, false);
  worker.end();
  worker.start({ id: 'owner', source: { kind: 'user' } });
  assert.equal(readHandoffJournal(worker.session).ownerTurn, true);
  assert.equal(readHandoffJournal(worker.session).turn, 3);
});
