import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { createTransport } from '../lib/transport.js';

const BOT = 'private-bot';
const SECRET = 'private-secret';
const clock = () => {
  let time = 0;
  const timers = new Map();
  return {
    timers,
    now: () => time,
    schedule(fn, duration) {
      const token = {};
      timers.set(token, [time + duration, fn]);
      return token;
    },
    cancel(token) { timers.delete(token); },
    advance(ms, fire = true) {
      time += ms;
      if (!fire) return;
      for (const [token, [at, fn]] of timers) {
        if (at > time) continue;
        timers.delete(token);
        fn();
      }
    },
  };
};

class FakeClient {
  constructor(options, send) {
    this.options = options;
    this.handlers = new Map();
    this.sent = [];
    this.send = send;
    this.connects = 0;
    this.disconnects = 0;
    this.retryTimer = false;
  }
  on(name, fn) {
    const list = this.handlers.get(name) ?? new Set();
    list.add(fn);
    this.handlers.set(name, list);
  }
  off(name, fn) { this.handlers.get(name)?.delete(fn); }
  emit(name, ...args) { for (const fn of this.handlers.get(name) ?? []) fn(...args); }
  retry() {
    // SDK v1.0.7 emits before setting the new timer.
    this.emit('reconnecting', 1);
    this.retryTimer = true;
  }
  connect() { this.connects++; this.emit('connected'); }
  disconnect() { this.disconnects++; this.retryTimer = false; this.emit('disconnected', SECRET); }
  replyStream(frame, streamId, text, finish) {
    this.sent.push({ frame, streamId, text, finish });
    return this.send?.(frame, streamId, text, finish) ?? Promise.resolve({ errcode: 0 });
  }
}

function input(overrides = {}, req = 'req-private') {
  return {
    cmd: 'aibot_msg_callback', headers: { req_id: req, raw_sensitive: 'private-header' },
    body: {
      msgid: 'message-1', aibotid: BOT, chattype: 'single', from: { userid: 'alice' }, msgtype: 'text',
      text: { content: '你好' }, response_url: 'https://example.test/private', quote: { text: { content: '引用内容' } },
      ...overrides,
    },
  };
}

async function setup(t, { options = {}, send, scheduler = clock() } = {}) {
  const statuses = [];
  const messages = [];
  const logs = [];
  const clients = [];
  const bridge = createTransport({
    botId: BOT, secret: SECRET, onStatus: (status) => statuses.push(status),
    onMessage: (msg) => messages.push(msg), logger: { warn: (msg) => logs.push(msg) }, allowedUsers: ['alice'], ...options,
  }, {
    ...scheduler, createClient(opts) { const client = new FakeClient(opts, send); clients.push(client); return client; },
  });
  t.after(() => bridge.stop());
  await bridge.start();
  return { bridge, statuses, messages, client: clients[0], clients, logs, scheduler };
}

test('start does not await auth; lifecycle maps only authenticated to connected and redacts SDK errors', async (t) => {
  const { client, bridge, statuses, messages, logs } = await setup(t);
  assert.equal(client.connects, 1);
  assert.equal(client.options.botId, BOT);
  assert.equal(client.options.secret, SECRET);
  assert.deepEqual(statuses, [{ phase: 'connecting' }]);
  await bridge.start();
  assert.equal(client.connects, 1);
  client.emit('message.text', input());
  client.options.logger.error(SECRET);
  assert.equal(messages.length, 0);
  client.emit('authenticated');
  client.emit('error', Object.assign(new Error(SECRET), { code: SECRET }));
  client.emit('disconnected', SECRET);
  client.retry();
  await setImmediate();
  client.emit('connected');
  client.emit('authenticated');
  client.emit('error', Object.assign(new Error(SECRET), { code: 'WS_AUTH_FAILURE_EXHAUSTED' }));
  assert.deepEqual(statuses, [
    { phase: 'connecting' }, { phase: 'connected' }, { phase: 'error', code: 'connect-error' },
    { phase: 'retrying' }, { phase: 'connected' }, { phase: 'error', code: 'auth-error' },
  ]);
  assert.deepEqual(logs, []);
  assert.doesNotMatch(JSON.stringify(statuses), /private/);
  assert.equal(client.disconnects, 1);
  assert.equal(client.retryTimer, false);
});

test('stop inside retrying status lets the SDK clear its timer and detaches callbacks', async (t) => {
  let bridge;
  const phases = [];
  const { client, bridge: transport, messages, scheduler } = await setup(t, { options: { onStatus({ phase }) {
    phases.push(phase);
    if (phase === 'retrying') bridge.stop();
  } } });
  bridge = transport;
  client.retry();
  await setImmediate();
  assert.deepEqual(phases, ['connecting', 'retrying']);
  assert.equal(client.disconnects, 1);
  assert.equal(client.retryTimer, false);
  assert.equal(scheduler.timers.size, 0);
  client.emit('authenticated');
  client.emit('message.text', input());
  client.emit('error', new Error(SECRET));
  await setImmediate();
  assert.deepEqual(phases, ['connecting', 'retrying']);
  assert.deepEqual(messages, []);
});

test('silent authentication and replacement are terminal; stopped startup never connects', async (t) => {
  const { client, bridge, clients, statuses, scheduler } = await setup(t);
  scheduler.advance(15_000);
  assert.deepEqual(statuses.at(-1), { phase: 'error', code: 'connect-error' });
  assert.equal(client.disconnects, 1);
  await bridge.start();
  clients[1].emit('authenticated');
  clients[1].emit('event.disconnected_event', { raw: SECRET });
  assert.deepEqual(statuses.at(-1), { phase: 'error', code: 'connection-replaced' });
  assert.equal(clients[1].disconnects, 1);
  assert.equal(scheduler.timers.size, 0);
  let unblock;
  const other = createTransport({ botId: BOT, secret: SECRET, onMessage() {} }, {
    createClient: () => new Promise((resolve) => { unblock = resolve; }),
  });
  const started = other.start();
  await Promise.resolve();
  other.stop();
  const unused = new FakeClient();
  unblock(unused);
  await started;
  assert.equal(unused.connects, 0);
});

test('allowlist defaults to deny; rejects wrong robot, group, unsupported sources and malformed frames', async (t) => {
  const ignored = [];
  const denied = await setup(t, { options: { allowedUsers: undefined, onIgnoredUser: (...args) => ignored.push(args) } });
  denied.client.emit('authenticated');
  denied.client.emit('message.text', input());
  denied.client.emit('message.text', input({ chattype: 'group' }));
  assert.deepEqual(ignored, [['alice']]);
  assert.deepEqual(denied.messages, []);
  assert.equal(denied.client.sent.length, 0);
  const { client, messages } = await setup(t);
  client.emit('authenticated');
  for (const frame of [null, {}, { ...input(), cmd: 'aibot_event_callback' }, input({ aibotid: 'different' }),
    input({ chattype: 'group', chatid: 'group' }), input({ chattype: undefined }), input({ compat_info: {} }),
    input({ chatid: 'other-conversation' }), input({ msgtype: 'image' }), input({ from: { userid: 'eve' } }),
    input({ text: { content: ' ' } }), input({ text: { content: '我'.repeat(7000) } }), input({ msgid: 10 }), input({}, 'bad id')]) {
    client.emit('message.text', frame);
  }
  await setImmediate();
  assert.deepEqual(messages, []);
  assert.deepEqual(client.sent, []);
});

test('opens with the callback req_id, awaits ACK and finishes using only the original immutable message', async (t) => {
  let open;
  const { bridge, client, messages, scheduler } = await setup(t, { send: (_frame, _id, _text, finish) => finish
    ? Promise.resolve({ errcode: 0, errmsg: SECRET }) : new Promise((resolve) => { open = resolve; }) });
  client.emit('authenticated');
  client.emit('message.text', input());
  client.emit('message.text', input({}, 'duplicate-id'));
  client.emit('message.text', input({ msgid: 'different-msg', text: { content: 'wrong' } }));
  assert.equal(client.sent.length, 1);
  assert.equal(client.sent[0].finish, false);
  assert.deepEqual(client.sent[0].frame, { headers: { req_id: 'req-private' } });
  assert.equal(messages.length, 0);
  open({ errcode: 0 });
  await setImmediate();
  const message = messages[0];
  assert.ok(Object.isFrozen(message));
  assert.deepEqual(message, { id: 'message-1', from: 'alice', text: '你好', chatType: 'single', chatId: 'alice' });
  await assert.rejects(bridge.reply({ ...message }, '不允许'), { code: 'unknown-message' });
  await assert.rejects(bridge.reply(message, ' '), { code: 'invalid-text' });
  const result = await bridge.reply(message, 'UTF-8 👍'.repeat(5000));
  assert.equal(result, undefined);
  assert.equal(scheduler.timers.size, 0);
  const sent = client.sent.at(-1);
  assert.equal(sent.finish, true);
  assert.equal(sent.streamId, client.sent[0].streamId);
  assert.deepEqual(sent.frame, client.sent[0].frame);
  assert.ok(Buffer.byteLength(sent.text) <= 20_480);
  assert.ok(sent.text.endsWith('…'));
  assert.ok(!sent.text.includes('�'));
  await assert.rejects(bridge.reply(message, '再发一条'), { code: 'reply-expired' });
});

test('times out a pending stream within WeCom’s window, and never sends past the official window', async (t) => {
  const { bridge, client, messages, scheduler } = await setup(t);
  client.emit('authenticated');
  client.emit('message.text', input());
  await setImmediate();
  scheduler.advance(570_000);
  await setImmediate();
  assert.equal(client.sent.at(-1).text, '处理超时，请稍后重试。');
  assert.equal(client.sent.at(-1).finish, true);
  await assert.rejects(bridge.reply(messages[0], '太迟'), { code: 'reply-expired' });
  client.emit('message.text', input({ msgid: 'second' }, 'another-request'));
  await setImmediate();
  scheduler.advance(600_000);
  await setImmediate();
  assert.equal(client.sent.length, 3); // No second final frame: WeCom is no longer waiting.
  assert.equal(scheduler.timers.size, 0);
});

test('connection changes cancel old pending work; old SDK completion cannot dispatch late callbacks', async (t) => {
  const opensAndFinishes = [];
  const { bridge, client, messages, scheduler } = await setup(t, {
    send: () => new Promise((resolve) => opensAndFinishes.push(resolve)),
  });
  client.emit('authenticated');
  client.emit('message.text', input());
  opensAndFinishes[0]({ errcode: 0 });
  await setImmediate();
  const reply = bridge.reply(messages[0], '答复');
  await assert.rejects(bridge.reply(messages[0], '第二份答复'), { code: 'already-replying' });
  client.emit('message.text', input({ msgid: 'second' }, 'second-request'));
  client.emit('disconnected', 'wire gone');
  await assert.rejects(reply, { code: 'not-connected' });
  client.retry();
  await setImmediate();
  client.emit('connected');
  client.emit('authenticated');
  opensAndFinishes[1]({ errcode: 0 });
  opensAndFinishes[2]({ errcode: 0 });
  await setImmediate();
  assert.equal(messages.length, 1);
  await assert.rejects(bridge.reply(messages[0], '迟到的旧回执'), { code: 'not-connected' });
  bridge.stop();
  assert.equal(scheduler.timers.size, 0);
});

test('opening and final failures never echo raw SDK frames, response strings or credentials', async (t) => {
  const { bridge, client, messages, logs, statuses } = await setup(t, {
    send: (frame, _id, _text, finish) => finish || frame.headers.req_id === 'failed-open'
      ? Promise.reject(new Error(`wire said ${SECRET}`)) : Promise.resolve({ errcode: 0 }),
  });
  client.emit('authenticated');
  client.emit('message.text', input({ msgid: 'bad' }, 'failed-open'));
  client.emit('message.text', input());
  await setImmediate();
  assert.equal(messages.length, 1);
  await assert.rejects(bridge.reply(messages[0], '安全处理'), { code: 'reply-error', message: 'reply-error' });
  assert.deepEqual(logs, ['wecom-bridge: reply-open-error']);
  assert.doesNotMatch(JSON.stringify({ logs, statuses }), /private/);
});

test('invalid credentials are rejected without echoing inputs', () => {
  assert.throws(() => createTransport({ botId: BOT, secret: `${SECRET}\n`, onMessage() {} }), { code: 'invalid-credentials', message: 'invalid-credentials' });
  assert.throws(() => createTransport({ botId: BOT, secret: SECRET, allowedUsers: ['alice\n'], onMessage() {} }), { code: 'invalid-allowlist', message: 'invalid-allowlist' });
});
