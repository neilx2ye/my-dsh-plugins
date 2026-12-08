import assert from 'node:assert/strict';
import { setImmediate } from 'node:timers/promises';
import { test } from 'node:test';
import { apply, createMonitor, inPollingWindow, nextPollAt, parseTraffic, queryTraffic, readBinding } from '../index.js';

const when = (text) => Date.parse(`2026-12-08T${text}+08:00`);
const binding = { username: 'test user', target: '3879', publicKey: 'test-public', privateKey: 'test-private' };
const raw = { hostname: 'example-host', bandwidth: '125', used_bandwidth: '1.34', password: 'must-not-escape' };
const utc = ms => new Date(ms).toISOString();

test('Beijing 08:00 inclusive, midnight exclusive; no overnight poll', () => {
  assert.equal(inPollingWindow(when('00:00:00')), false);
  assert.equal(inPollingWindow(when('07:59:59')), false);
  assert.equal(inPollingWindow(when('08:00:00')), true);
  assert.equal(inPollingWindow(when('23:59:59')), true);
  assert.equal(nextPollAt(when('07:59:59')), when('08:00:00'));
  assert.equal(nextPollAt(when('08:00:00')), when('08:30:00'));
  assert.equal(nextPollAt(when('23:29:59')), when('23:30:00'));
  assert.equal(utc(nextPollAt(when('23:30:00'))), '2026-12-09T00:00:00.000Z');
});

test('binding requires credentials and a positive ID or an IP', () => {
  assert.deepEqual(readBinding(binding), binding);
  assert.deepEqual(readBinding({ ...binding, target: '2001:db8::1' })?.target, '2001:db8::1');
  for (const input of [null, { ...binding, publicKey: 'x:y' }, { ...binding, target: '0' },
    { ...binding, target: 'hostname' }, { ...binding, privateKey: ' ' }]) assert.equal(readBinding(input), null);
});

test('parse only public sample fields; do not treat an absent value as zero', () => {
  assert.deepEqual(parseTraffic(raw, 'fallback', 42), { host: 'example-host', total: 125, used: 1.34, sampledAt: 42 });
  assert.deepEqual(parseTraffic({ ...raw, hostname: '', label: 'VPS', used_bandwidth: '144' }, 'fallback', 42),
    { host: 'VPS', used: 144, total: 125, sampledAt: 42 });
  assert.equal(parseTraffic({ ...raw, used_bandwidth: '0' }, 'fallback', 42)?.used, 0);
  for (const input of [{ ...raw, bandwidth: '0' }, { ...raw, used_bandwidth: '' }, { ...raw, used_bandwidth: null },
    { ...raw, used_bandwidth: -2 }, { ...raw, error: 'Unauthorized' }]) assert.equal(parseTraffic(input, '', 42), null);
});

test('build the documented Basic Auth request and handle 200 error bodies', async () => {
  const controller = new AbortController();
  async function run(input, json, status, targetArg) {
    return queryTraffic(input, controller.signal, async (url, init) => {
      assert.equal(url.origin + url.pathname, 'https://api.evoxt.com/listserver');
      assert.equal(url.searchParams.get('username'), binding.username);
      assert.equal(url.searchParams.get(targetArg), input.target);
      assert.equal(url.searchParams.size, 2);
      assert.equal(Buffer.from(init.headers.authorization.slice(6), 'base64').toString(), 'test-public:test-private');
      assert.equal(init.redirect, 'error');
      return Response.json(json, { status });
    }, () => 42);
  }
  assert.equal((await run(binding, raw, 200, 'serviceid')).sample.host, 'example-host');
  assert.deepEqual(await run({ ...binding, target: '192.0.2.1' }, { error: 'Unauthorized' }, 200, 'serverip'),
    { status: 'unauthorized', diagnostic: { code: 'auth', httpStatus: 200 } });
  assert.deepEqual(await run(binding, {}, 429, 'serviceid'),
    { status: 'unavailable', diagnostic: { code: 'http', httpStatus: 429 } });
});

test('diagnostic uses only classified reasons, HTTP statuses and field states', async () => {
  const signal = new AbortController().signal;
  const run = response => queryTraffic(binding, signal, async () => response, () => 42);
  const check = async (body, code) => {
    const result = await run(Response.json(body));
    assert.equal(result.diagnostic.code, code);
    assert.equal(result.diagnostic.httpStatus, 200);
    assert.ok(!JSON.stringify(result).includes('must-not-escape'));
  };
  await check({ error: 'Unauthorized', 'error-msg': 'IP address is not allowed: must-not-escape' }, 'allowlist');
  await check({ error: 'Unauthorized', 'error-msg': 'Invalid username: must-not-escape' }, 'account');
  await check({ error: 'Server not found: must-not-escape' }, 'target');
  await check({ error: 'Missing Parameters', password: 'must-not-escape' }, 'parameters');
  await check({ error: 'Unrecognized reason: must-not-escape' }, 'api-error');
  const shape = await run(Response.json({ bandwidth: 'must-not-escape', password: 'must-not-escape' }));
  assert.deepEqual(shape.diagnostic, { code: 'fields', httpStatus: 200, total: 'invalid', used: 'missing' });
  const html = await run(new Response('<html>must-not-escape</html>'));
  assert.deepEqual(html.diagnostic, { code: 'non-json', httpStatus: 200 });
  const failure = await queryTraffic(binding, signal, async () => { throw Error('must-not-escape'); });
  assert.equal(failure.diagnostic.code, 'network');
  assert.ok(!JSON.stringify(failure).includes('must-not-escape'));
});

test('diagnostic distinguishes timeout from user cancellation', async (t) => {
  t.mock.method(AbortSignal, 'timeout', () => AbortSignal.abort(new DOMException('timed out', 'TimeoutError')));
  const fetcher = async (_url, init) => init.signal.throwIfAborted();
  const caller = new AbortController();
  const failure = await queryTraffic(binding, caller.signal, fetcher);
  assert.equal(failure.diagnostic.code, 'timeout');
  caller.abort();
  await assert.rejects(queryTraffic(binding, caller.signal, fetcher), { name: 'AbortError' });
});

function fakeTimers() {
  let now = when('07:59:59');
  let next;
  return {
    clock: () => now,
    setTimeout(fn, delay) { next = { fn, at: now + delay }; return next; },
    clearTimeout(id) { if (id === next) next = undefined; },
    async fire() { now = next.at; next.fn(); await setImmediate(); },
    next: () => next?.at,
  };
}

test('one host sampler retains last success on failures, skips nights and disposes', async () => {
  const timers = fakeTimers();
  let calls = 0;
  const monitor = createMonitor({ timers, clock: timers.clock, async query() {
    if (++calls === 1) return { status: 'ok', sample: parseTraffic(raw, 'VPS', timers.clock()) };
    throw new Error('no upstream');
  } });
  monitor.bind(binding);
  assert.equal(calls, 0);
  assert.equal(timers.next(), when('08:00:00'));
  await timers.fire();
  assert.equal(monitor.read().sample.host, 'example-host');
  for (let i = 1; i <= 31; i++) await timers.fire();
  assert.equal(calls, 32); // 08:00, 08:30, …, 23:30.
  assert.equal(monitor.read().status, 'unavailable');
  assert.equal(monitor.read().sample.sampledAt, when('08:00:00'));
  assert.equal(utc(timers.next()), '2026-12-09T00:00:00.000Z');
  for (let i = 0; i < 10; i++) monitor.read();
  assert.equal(calls, 32);
  monitor.dispose();
  assert.equal(timers.next(), undefined);
});

test('validated binding reuses that sample without polling twice in the same slot', async () => {
  const timers = fakeTimers();
  timers.setTimeout(() => {}, 1000);
  await timers.fire();
  let calls = 0;
  const monitor = createMonitor({ timers, clock: timers.clock, async query() { calls++; return { status: 'unavailable' }; } });
  const sample = parseTraffic(raw, 'VPS', timers.clock());
  monitor.bind(binding, { sample, startedAt: timers.clock() });
  assert.equal(monitor.read().sample, sample);
  assert.equal(calls, 0);
  await timers.fire();
  assert.equal(calls, 1);
  monitor.dispose();
});

test('binding route only stores validated credentials in-window and never returns them', async (t) => {
  t.mock.method(Date, 'now', () => when('16:00:00'));
  let successful = false;
  t.mock.method(globalThis, 'fetch', async () => Response.json(successful ? raw : {
    error: 'Unauthorized', 'error-msg': `Invalid username: ${binding.username}`, password: raw.password,
  }));
  let route, cleanup, saved;
  await apply({
    credentials: {
      readRecord: async () => undefined,
      modifyRecord: async (key, write) => { assert.equal(key, 'evoxt-traffic/vps'); saved = write(); },
    },
    connection: { fetch: { register(value) { route = value; return () => { route = null; }; } } },
    effect(fn) { cleanup = fn(); },
  });
  function post(value) {
    return route.fetch(new Request('http://localhost/api/evoxt-traffic', {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(value),
    }));
  }
  try {
    assert.equal((await post({})).status, 400);
    const denied = await post(binding);
    assert.equal(denied.status, 422);
    assert.deepEqual(await denied.json(), { error: 'unauthorized', diagnostic: { code: 'account', httpStatus: 200 } });
    assert.equal(saved, undefined);
    successful = true;
    const response = await post(binding);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-store');
    const body = await response.json();
    assert.deepEqual(body.sample, parseTraffic(raw, 'VPS', when('16:00:00')));
    assert.deepEqual(saved, { kind: 'grant', payload: binding });
    successful = false;
    assert.equal((await post({ ...binding, privateKey: 'typo' })).status, 422);
    assert.deepEqual(saved.payload, binding);
  } finally { cleanup(); }
  assert.equal(route, null);
});
