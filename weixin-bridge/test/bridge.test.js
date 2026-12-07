import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { WeixinBridge } from '../lib/bridge.js';
import { createSessionHandler, waitForReply } from '../lib/session.js';

const confirm = { status: 'confirmed', token: 'secret-token', baseUrl: 'https://ilinkai.weixin.qq.com', botId: 'bot', ownerId: 'owner' };
const message = (id, from = 'owner') => ({ id, from, text: 'hello', contextToken: `context-${id}` });

async function until(predicate) {
  const end = Date.now() + 1500;
  while (!predicate()) {
    if (Date.now() >= end) assert.fail('Expected state change did not occur');
    await sleep(5);
  }
}

async function setup(t, overrides = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-wxb-'));
  const effects = { handled: [], sent: [], writes: [], deleted: 0 };
  const bridges = [];
  t.after(async () => {
    await Promise.all(bridges.map((bridge) => bridge.stop()));
    await rm(dir, { recursive: true, force: true });
  });
  let record = overrides.record;
  const api = {
    getQrCode: async () => ({ id: 'qr', url: 'https://weixin.qq.com/pairing' }),
    getQrStatus: async () => confirm,
    getUpdates: (_cursor, { signal }) => sleep(60_000, undefined, { signal }),
    sendText: async ({ signal, ...reply }) => effects.sent.push(reply),
    ...overrides.api,
  };
  const make = () => {
    const bridge = new WeixinBridge({
      dir, protectedSessions: new Set(),
      credentials: {
        readRecord: async () => record,
        modifyRecord: async (key, update) => { record = update(record); effects.writes.push(key); },
        deleteRecord: async () => { record = undefined; effects.deleted++; },
      },
      client: () => api,
      renderQr: async () => 'data:image/png;base64,test',
      getIdentityService: overrides.getIdentityService,
      handleMessage: overrides.handleMessage ?? (async (msg, state, persist) => {
        effects.handled.push(msg.id);
        state.sessionId ??= 'bridge-session';
        await persist();
        return 'hello back';
      }),
      pause: (_ms, value, options) => sleep(5, value, options),
    });
    bridges.push(bridge);
    return bridge;
  };
  const bridge = make();
  await bridge.start();
  return { bridge, effects, make };
}

test('QR login limits replies to the verified owner, deduplicates and resumes the cursor after restart', async (t) => {
  let next = true;
  const cursors = [];
  const { bridge, effects, make } = await setup(t, { api: {
    getUpdates(cursor, { signal }) {
      cursors.push(cursor);
      if (next) {
        next = false;
        return { cursor: 'next-cursor', messages: [message('1', 'stranger'), message('2'), message('2')] };
      }
      return sleep(60_000, undefined, { signal });
    },
  } });
  assert.equal(bridge.status().phase, 'unlinked');
  bridge.beginLogin();
  await until(() => cursors.length === 2);
  assert.deepEqual(effects.handled, ['2']);
  assert.deepEqual(effects.sent, [{ to: 'owner', text: 'hello back', contextToken: 'context-2' }]);
  assert.deepEqual(effects.writes, ['weixin-bridge/account']);
  const status = bridge.status();
  assert.equal(status.phase, 'connected');
  assert.ok(status.receivedAt && status.repliedAt);
  assert.doesNotMatch(JSON.stringify(status), /secret-token|qrImage|context-2/);
  await bridge.stop();
  const reopened = make();
  await reopened.start();
  await until(() => cursors.length === 3);
  assert.equal(cursors[2], 'next-cursor');
  assert.ok(reopened.protectedSessions.has('bridge-session'));
  await reopened.unlink();
  assert.equal(effects.deleted, 1);
  assert.equal(reopened.status().phase, 'unlinked');
});

test('verification survives a timeout and can be submitted again for the same QR', async (t) => {
  const codes = [];
  const { bridge, effects } = await setup(t, { api: {
    getQrStatus: async (id, { verifyCode }) => {
      assert.equal(id, 'qr');
      codes.push(verifyCode);
      if (codes.length === 1) return { status: 'need_verifycode' };
      if (codes.length === 2) return { status: 'wait', timedOut: true };
      return confirm;
    },
  } });
  bridge.beginLogin();
  await until(() => bridge.status().phase === 'need_verifycode');
  bridge.submitCode('123456');
  await until(() => bridge.status().lastError === 'code-timeout');
  assert.equal(bridge.status().phase, 'need_verifycode');
  assert.equal(bridge.status().scanning, true);
  bridge.submitCode('234567');
  await until(() => bridge.status().linked);
  assert.deepEqual(codes, [undefined, '123456', '234567']);
  assert.equal(effects.writes.length, 1);
});

test('unverified identity is not stored or polled; cancel only stops QR login', async (t) => {
  let missing = true;
  const { bridge, effects } = await setup(t, { api: {
    getQrStatus: async (_id, { signal }) => missing ? { ...confirm, ownerId: undefined } : sleep(60_000, undefined, { signal }),
    getUpdates: () => assert.fail('Unverified grant must not poll'),
  } });
  bridge.beginLogin();
  await until(() => bridge.status().phase === 'missing-owner');
  assert.equal(bridge.status().linked, false);
  assert.equal(effects.writes.length, 0);
  missing = false;
  bridge.beginLogin();
  await until(() => Boolean(bridge.status().qrImage));
  bridge.cancelLogin();
  assert.equal(bridge.status().phase, 'unlinked');
  assert.equal(effects.deleted, 0);
});

test('expiry does not look like a connected bridge and allows pairing again', async (t) => {
  let calls = 0;
  const { bridge } = await setup(t, { record: { kind: 'grant', payload: confirm }, api: {
    getUpdates: async () => {
      if (++calls === 1) return { cursor: '', messages: [], timedOut: true };
      throw Object.assign(new Error(), { code: 'ILINK_SESSION_EXPIRED' });
    },
  } });
  await until(() => bridge.status().phase === 'session-expired');
  assert.equal(bridge.status().receivedAt, undefined);
  bridge.beginLogin();
  await until(() => calls === 3);
});

test('persists a selected identity, isolates sessions, and never falls back when it is removed', async (t) => {
  let identities = [{ id: 'alpha', name: 'Alpha', role: 'Writer', persona: 'private data' }, { id: 'beta', name: 'Beta' }];
  const queued = [];
  const routed = [];
  let serial = 0;
  const service = { listIdentities: () => identities };
  const { bridge, effects, make } = await setup(t, {
    record: { kind: 'grant', payload: confirm },
    getIdentityService: () => service,
    api: {
      async getUpdates(cursor, { signal }) {
        while (!queued.length) await sleep(5, undefined, { signal });
        return { cursor, messages: [queued.shift()] };
      },
    },
    handleMessage: async (msg, binding, persist, _signal, provider) => {
      assert.equal(provider, binding.identityId ? service : undefined);
      binding.sessionId ??= `session-${++serial}`;
      routed.push([msg.id, binding.identityId ?? '', binding.sessionId]);
      await persist();
      return 'ok';
    },
  });
  assert.deepEqual(bridge.status().identities[0], { id: 'alpha', name: 'Alpha', role: 'Writer' });
  await assert.rejects(bridge.selectIdentity('unknown'), { code: 'identity-unavailable' });
  const each = async (id, number) => {
    await bridge.selectIdentity(id);
    queued.push(message(String(number)));
    await until(() => effects.sent.length === number);
  };
  await each('', 1);
  await each('alpha', 2);
  await each('beta', 3);
  await each('alpha', 4);
  assert.deepEqual(routed, [
    ['1', '', 'session-1'], ['2', 'alpha', 'session-2'], ['3', 'beta', 'session-3'], ['4', 'alpha', 'session-2'],
  ]);
  await bridge.stop();
  const reopened = make();
  await reopened.start();
  assert.equal(reopened.status().identityId, 'alpha');
  queued.push(message('5'));
  await until(() => effects.sent.length === 5);
  assert.deepEqual(routed.at(-1), ['5', 'alpha', 'session-2']);
  assert.deepEqual([...reopened.protectedSessions].sort(), ['session-1', 'session-2', 'session-3']);
  identities = [{ id: 'beta', name: 'Beta' }];
  queued.push(message('6'));
  await until(() => effects.sent.length === 6);
  assert.equal(reopened.status().identityUnavailable, true);
  assert.match(effects.sent.at(-1).text, /身份已不可用/);
  assert.equal(routed.length, 5);
});

test('an in-flight reply is not sent after changing the binding', async (t) => {
  const queued = [message('first')];
  const active = Promise.withResolvers();
  const reply = Promise.withResolvers();
  const { bridge, effects } = await setup(t, {
    record: { kind: 'grant', payload: confirm },
    getIdentityService: () => ({ listIdentities: () => [{ id: 'alpha', name: 'Alpha' }] }),
    api: {
      async getUpdates(cursor, { signal }) {
        while (!queued.length) await sleep(5, undefined, { signal });
        return { cursor, messages: [queued.shift()] };
      },
    },
    handleMessage: async (msg, binding) => {
      if (msg.id === 'first') { active.resolve(); return reply.promise; }
      return binding.identityId;
    },
  });
  await active.promise;
  await bridge.selectIdentity('alpha');
  queued.push(message('next'));
  reply.resolve('old reply');
  await until(() => effects.sent.length > 0);
  assert.deepEqual(effects.sent, [{ to: 'owner', text: 'alpha', contextToken: 'context-next' }]);
});

test('selected identity starts a fresh personal-agent channel session before admitting the prompt', async () => {
  const protectedSessions = new Set();
  let emit;
  const ctx = {
    on(_event, listener) { emit = listener; return () => {}; },
    sessionController: {
      create: () => assert.fail('Default session should not be created'),
      rename: async ({ sessionId, title }) => assert.deepEqual([sessionId, title], ['personal-channel', '微信 Bot · Alpha']),
      prompt: async ({ sessionId, requestId }) => {
        assert.ok(protectedSessions.has(sessionId));
        const session = { id: sessionId };
        emit(session, { type: 'turn/start', data: { turn: 1 } });
        emit(session, { type: 'user/message', data: { source: { kind: 'user', rpcId: requestId } } });
        emit(session, { type: 'assistant/message', data: { turn: 1, message: { content: [{ type: 'text', text: 'identity reply' }] } } });
        emit(session, { type: 'turn/end', data: { turn: 1 } });
      },
    },
  };
  const service = {
    listIdentities: () => [{ id: 'alpha', name: 'Alpha' }],
    createSession: async ({ identityId, channel, signal }) => {
      assert.deepEqual([identityId, channel, signal.aborted], ['alpha', 'weixin', false]);
      return { sessionId: 'personal-channel' };
    },
  };
  const binding = { identityId: 'alpha' };
  const handle = createSessionHandler(ctx, '/unused', protectedSessions);
  assert.equal(await handle(message('1'), binding, async () => assert.equal(binding.sessionId, 'personal-channel'), AbortSignal.timeout(500), service), 'identity reply');
});

test('routes only the reply to the exact input receipt and suppresses mixed turns', async () => {
  const listeners = new Set();
  const ctx = { on(_event, listener) { listeners.add(listener); return () => listeners.delete(listener); } };
  const emit = (type, data, id = 'session') => {
    for (const listener of listeners) listener({ id }, { type, data });
  };
  const input = (rpcId) => emit('user/message', { source: { kind: 'user', rpcId } });
  const reply = (turn, text) => emit('assistant/message', { turn, message: { content: [{ type: 'text', text }] } });
  const wait = waitForReply(ctx, 'session', 'wechat', AbortSignal.timeout(500));
  emit('turn/start', { turn: 1 }); input('web'); reply(1, 'private web reply'); emit('turn/end', { turn: 1 });
  assert.equal(listeners.size, 1);
  emit('turn/start', { turn: 2 }); input('wechat'); reply(2, 'hello from DSH'); emit('turn/end', { turn: 2 });
  assert.equal(await wait, 'hello from DSH');
  assert.equal(listeners.size, 0);
  const mixed = waitForReply(ctx, 'session', 'wechat2', AbortSignal.timeout(500));
  emit('turn/start', { turn: 3 }); input('wechat2'); input('web'); reply(3, 'mixed reply'); emit('turn/end', { turn: 3 });
  assert.equal(await mixed, undefined);
  assert.equal(listeners.size, 0);
});
