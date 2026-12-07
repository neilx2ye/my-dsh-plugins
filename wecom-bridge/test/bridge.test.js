import assert from 'node:assert/strict';
import { setTimeout as sleep } from 'node:timers/promises';
import test from 'node:test';
import { BridgeError, RECORD_KEY, WecomBridge } from '../lib/bridge.js';

const initial = { botId: 'bot-A', secret: 'test-secret', allowedUsers: ['Alice', 'Bob'], identityId: '' };
const message = (id, from = 'Alice', chatType = 'single') => ({ id, from, chatType, text: `prompt ${id}` });
const provider = { supportsChannel: (channel) => channel === 'wecom', listIdentities: () => [{ id: 'ada', name: 'Ada' }] };

function setup(t, { record, getIdentityService = () => provider, handleMessage, maxPerUser } = {}) {
  const effects = { transports: [], handled: [], replies: [] };
  const credentials = {
    async readRecord(key) { assert.equal(key, RECORD_KEY); return record; },
    async modifyRecord(key, change) { assert.equal(key, RECORD_KEY); record = change(record); },
    async deleteRecord(key) { assert.equal(key, RECORD_KEY); record = undefined; },
  };
  const bridge = new WecomBridge({
    credentials, getIdentityService, maxPerUser,
    createTransport(options) {
      const transport = {
        options,
        start() { options.onStatus({ phase: 'connecting' }); },
        stop() { transport.stopped = true; },
        async reply(message, text) { effects.replies.push([message, text]); },
        connect() { options.onStatus({ phase: 'connected' }); },
        receive(message) { options.onMessage(message); },
      };
      effects.transports.push(transport);
      return transport;
    },
    handleMessage: handleMessage ?? (async (message, { identityId }) => {
      effects.handled.push([message.id, identityId]);
      return 'hello';
    }),
  });
  t.after(() => bridge.stop());
  const save = (draft) => bridge.save({ ...draft, revision: bridge.status().revision });
  return { bridge, effects, credentials, save };
}

async function until(predicate) {
  const end = Date.now() + 1200;
  while (!predicate()) {
    if (Date.now() > end) assert.fail('Bridge did not settle');
    await sleep(5);
  }
}

test('stores credentials in the credential record, never in the status, and stops superseded connections', async (t) => {
  const { bridge, effects, credentials, save } = setup(t);
  await bridge.start();
  assert.equal(bridge.status().phase, 'unlinked');
  await assert.rejects(save({ ...initial, secret: '' }), { code: 'missing-secret' });
  await assert.rejects(save({ ...initial, allowedUsers: ['has space'] }), BridgeError);
  await save({ ...initial, allowedUsers: ['Alice', 'Alice'] });
  assert.equal(bridge.status().phase, 'connecting');
  assert.deepEqual(bridge.status().allowedUsers, ['Alice']);
  assert.equal(bridge.status().linked, true);
  assert.doesNotMatch(JSON.stringify(bridge.status()), /test-secret|secret/);
  const [first] = effects.transports;
  first.connect();
  assert.equal(bridge.status().phase, 'connected');
  await assert.rejects(save({ ...initial, botId: 'bot-B', secret: '' }), { code: 'missing-secret' });
  await save({ ...initial, secret: '', identityId: 'ada' });
  assert.equal(first.stopped, true);
  first.connect();
  assert.equal(bridge.status().phase, 'connecting');
  assert.equal((await credentials.readRecord(RECORD_KEY)).payload.secret, 'test-secret');
  first.receive(message('stale'));
  assert.deepEqual(effects.handled, []);
  await bridge.unlink(bridge.status().revision);
  assert.equal(effects.transports[1].stopped, true);
  assert.equal(await credentials.readRecord(RECORD_KEY), undefined);
  assert.equal(bridge.status().linked, false);
});

test('only authenticated allowed private senders are admitted, and redelivery is deduplicated', async (t) => {
  const { bridge, effects } = setup(t, { record: { kind: 'grant', payload: initial } });
  await bridge.start();
  const [transport] = effects.transports;
  transport.receive(message('before-auth'));
  transport.connect();
  transport.receive(message('stranger', 'Mallory'));
  transport.options.onIgnoredUser('Mallory');
  transport.options.onIgnoredUser('Alice');
  assert.equal(bridge.status().ignoredUserId, 'Mallory');
  assert.doesNotMatch(JSON.stringify(bridge.status()), /prompt stranger/);
  transport.receive(message('wrong-case', 'alice'));
  transport.receive(message('group', 'Alice', 'group'));
  transport.receive({ ...message('empty'), text: '   ' });
  const ok = message('ok');
  transport.receive(ok);
  transport.receive(ok);
  await until(() => effects.replies.length === 1);
  assert.deepEqual(effects.handled, [['ok', '']]);
  assert.equal(effects.replies[0][0], ok); // preserves the adapter's reply-context identity
  assert.ok(bridge.status().receivedAt);
  assert.ok(bridge.status().repliedAt);
});

test('requires explicit identity availability and refuses fallback when the identity disappears', async (t) => {
  let current = provider;
  const { bridge, effects, save } = setup(t, { getIdentityService: () => current });
  await bridge.start();
  await assert.rejects(save({ ...initial, identityId: 'unknown' }), { code: 'identity-unavailable' });
  await save({ ...initial, identityId: 'ada' });
  current = undefined;
  assert.equal(bridge.status().identityUnavailable, true);
  effects.transports[0].connect();
  effects.transports[0].receive(message('for-ada'));
  await until(() => effects.replies.length === 1);
  assert.deepEqual(effects.handled, []);
  assert.match(effects.replies[0][1], /身份已不可用/);
});

test('serializes each private sender independently and cancels old configuration work', async (t) => {
  const started = [];
  const first = Promise.withResolvers();
  const { bridge, effects, save } = setup(t, {
    record: { kind: 'grant', payload: initial },
    handleMessage: async (msg, _config, _service, signal) => {
      started.push(msg.id);
      if (msg.id === 'a1') await Promise.race([first.promise, sleep(30_000, undefined, { signal })]).catch(() => undefined);
      return 'old';
    },
  });
  await bridge.start();
  const [transport] = effects.transports;
  transport.connect();
  transport.receive(message('a1'));
  transport.receive(message('a2'));
  transport.receive(message('b1', 'Bob'));
  await until(() => effects.replies.length === 1);
  assert.deepEqual(started, ['a1', 'b1']);
  assert.equal(effects.replies[0][0].id, 'b1');
  await save({ ...initial, identityId: 'ada' });
  first.resolve();
  assert.deepEqual(started, ['a1', 'b1']);
  assert.equal(effects.replies.length, 1);
});

test('a stale tab cannot revive removed users and a replacement Bot must start without an allowlist or identity', async (t) => {
  const { bridge, save, effects } = setup(t);
  await bridge.start();
  await save({ ...initial, identityId: 'ada' });
  const previous = bridge.status().revision;
  await save({ ...initial, allowedUsers: [] });
  await assert.rejects(bridge.save({ ...initial, revision: previous }), { code: 'settings-changed' });
  await assert.rejects(bridge.unlink(previous), { code: 'settings-changed' });
  assert.deepEqual(bridge.status().allowedUsers, []);
  await assert.rejects(save({ ...initial, botId: 'replacement' }), { code: 'bot-change-reset' });
  await assert.rejects(save({ ...initial, botId: 'replacement', allowedUsers: [], identityId: 'ada' }), { code: 'bot-change-reset' });
  await save({ ...initial, botId: 'replacement', allowedUsers: [], identityId: '' });
  assert.equal(bridge.status().botId, 'replacement');
  assert.deepEqual(bridge.status().allowedUsers, []);
  assert.equal(bridge.status().identityId, '');
  effects.transports.at(-1).connect();
  effects.transports.at(-1).options.onTraffic('received');
  effects.transports.at(-1).options.onTraffic('reply-open-error');
  assert.ok(bridge.status().receivedAt);
  assert.equal(bridge.status().lastError, 'reply-open-error');
  assert.equal(bridge.status().repliedAt, undefined);
});

test('configuration errors do not leak raw credential/store text', async (t) => {
  const { bridge, credentials, save } = setup(t);
  await bridge.start();
  credentials.modifyRecord = async () => { throw new Error('credential file contained sensitive text'); };
  await assert.rejects(save(initial), { message: 'storage-error' });
  assert.equal(bridge.status().phase, 'unlinked');
});
