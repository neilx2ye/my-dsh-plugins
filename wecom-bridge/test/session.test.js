import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createInputGate, createSessionHandler, waitForReply } from '../lib/session.js';

function fakeSessionEvents() {
  const subscribers = new Set();
  return {
    on(_name, callback) { subscribers.add(callback); return () => subscribers.delete(callback); },
    emit(sessionId, type, data) { for (const callback of subscribers) callback({ id: sessionId }, { type, data }); },
    subscribers,
  };
}

test('Bot, private sender and identity each scope a persistent standalone Session', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-wecom-session-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const bus = fakeSessionEvents();
  const calls = [];
  const protectedSessions = new Set();
  let serial = 0;
  const personal = {
    listIdentities: () => [{ id: 'ada', name: 'Ada' }],
    createSession: async ({ identityId, channel, signal }) => {
      assert.deepEqual([identityId, channel, signal.aborted], ['ada', 'wecom', false]);
      return { sessionId: `identity-${++serial}` };
    },
  };
  const ctx = { ...bus, sessionController: {
    create: async ({ cwd }) => { assert.equal(cwd, join(dir, 'home')); return { sessionId: `default-${++serial}` }; },
    rename: async () => {},
    prompt: async ({ sessionId, requestId, content }) => {
      assert.ok(protectedSessions.has(sessionId));
      calls.push([sessionId, content[0].text]);
      bus.emit(sessionId, 'turn/start', { turn: 1 });
      bus.emit(sessionId, 'user/message', { source: { kind: 'user', rpcId: requestId } });
      bus.emit(sessionId, 'assistant/message', { turn: 1, message: { content: [{ type: 'text', text: 'reply' }] } });
      bus.emit(sessionId, 'turn/end', { turn: 1 });
    },
  } };
  let handle = createSessionHandler(ctx, dir, protectedSessions);
  const ask = async (id, from, botId, identityId) => {
    assert.equal(await handle({ id, from, text: id }, { botId, identityId }, personal, AbortSignal.timeout(500)), 'reply');
  };
  await ask('one', 'alice', 'bot-a', 'ada');
  await ask('two', 'bob', 'bot-a', 'ada');
  await ask('three', 'alice', 'bot-a', '');
  await ask('four', 'alice', 'bot-b', 'ada');
  handle = createSessionHandler(ctx, dir, protectedSessions);
  await ask('five', 'alice', 'bot-a', 'ada');
  assert.deepEqual(calls, [['identity-1', 'one'], ['identity-2', 'two'], ['default-3', 'three'], ['identity-4', 'four'], ['identity-1', 'five']]);
});

test('the protected DSH session only admits a matching WeCom request, even when mixed with Web input', async () => {
  const requests = new Map([['wecom-session', 'from-wecom']]);
  const gate = createInputGate((session) => session.id === 'wecom-session', requests);
  const signal = new AbortController().signal;
  const wecom = { id: 'accepted', source: { kind: 'user', rpcId: 'from-wecom' } };
  const web = { id: 'browser', source: { kind: 'user', rpcId: 'from-web' } };
  const external = { id: 'injected', source: { kind: 'schedule' } };
  const runtime = { id: 'runtime', source: { kind: 'runtime-context' } };
  const enter = async () => ({ kind: 'enter', messages: [web, wecom, external, runtime], startsRequestSeries: true });
  const request = { agent: { session: { id: 'wecom-session' } }, messages: [web, wecom, external], step: 1, signal };
  assert.deepEqual(await gate(request, enter), { kind: 'enter', messages: [wecom, runtime], startsRequestSeries: true });
  assert.deepEqual(await gate({ ...request, messages: [web] }, enter), { kind: 'reject' });
  requests.clear();
  assert.deepEqual(await gate(request, enter), { kind: 'reject' });
  assert.deepEqual(await gate({ ...request, agent: { session: { id: 'ordinary-web' } } }, enter), await enter());
});

test('only the matched remote turn can produce a reply, and mixed Web turns are not forwarded', async () => {
  const bus = fakeSessionEvents();
  const emit = (type, data) => bus.emit('session', type, data);
  const input = (rpcId) => emit('user/message', { source: { kind: 'user', rpcId } });
  const output = (turn, text) => emit('assistant/message', { turn, message: { content: [{ type: 'text', text }] } });
  const wait = waitForReply(bus, 'session', 'wecom', AbortSignal.timeout(500));
  emit('turn/start', { turn: 1 }); input('web'); output(1, 'secret from Web'); emit('turn/end', { turn: 1 });
  assert.equal(bus.subscribers.size, 1);
  emit('turn/start', { turn: 2 }); input('wecom'); input('web2'); output(2, 'mixed secret'); emit('turn/end', { turn: 2 });
  assert.match(await wait, /未将回复转发/);
  assert.equal(bus.subscribers.size, 0);
});
