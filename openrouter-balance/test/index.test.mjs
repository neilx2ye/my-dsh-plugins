import assert from 'node:assert/strict';
import test from 'node:test';
import { createMonitor, parseCredits, queryCredits, readKey } from '../index.js';

const KEY = 'test-fixture-openrouter-key-0000000000000000';
const signal = () => new AbortController().signal;
const json = (body, status = 200, headers = {}) => new Response(JSON.stringify(body), { status, headers });
const clock = () => 1_700_000_000_000;

test('readKey accepts an OpenRouter key and trims surrounding space', () => {
  assert.deepEqual(readKey({ apiKey: `  ${KEY}\n` }), { apiKey: KEY });
});

test('readKey rejects missing, short and malformed keys', () => {
  assert.equal(readKey(undefined), null);
  assert.equal(readKey({ apiKey: 'short' }), null);
  assert.equal(readKey({ apiKey: 'test-fixture-key-with space' }), null);
  assert.equal(readKey({ apiKey: 'test-fixture-key-with\ttab' }), null);
});

test('parseCredits subtracts usage from purchased credits', () => {
  assert.deepEqual(parseCredits({ data: { total_credits: 10, total_usage: 2.5 } }, 123), {
    total: 10, used: 2.5, remaining: 7.5, sampledAt: 123,
  });
});

test('parseCredits accepts numeric strings and never goes negative', () => {
  assert.deepEqual(parseCredits({ data: { total_credits: '5.00', total_usage: '6.10' } }, 1), {
    total: 5, used: 6.1, remaining: 0, sampledAt: 1,
  });
});

test('parseCredits rejects missing or invalid figures', () => {
  assert.equal(parseCredits({}, 1), null);
  assert.equal(parseCredits({ data: { total_credits: 1 } }, 1), null);
  assert.equal(parseCredits({ data: { total_credits: -1, total_usage: 0 } }, 1), null);
  assert.equal(parseCredits({ data: { total_credits: 'many', total_usage: 0 } }, 1), null);
});

test('queryCredits reads a successful body', async () => {
  const result = await queryCredits(KEY, signal(), async () => json({
    data: { total_credits: 20, total_usage: 7.25 },
  }), clock);
  assert.equal(result.status, 'ok');
  assert.deepEqual(result.sample, { total: 20, used: 7.25, remaining: 12.75, sampledAt: clock() });
});

test('queryCredits classifies a rejected key', async () => {
  const result = await queryCredits(KEY, signal(), async () => json({
    error: { message: 'no auth credentials', code: 401 },
  }, 401), clock);
  assert.equal(result.status, 'unauthorized');
  assert.deepEqual(result.diagnostic, { code: 'auth', httpStatus: 401 });
});

test('queryCredits honours Retry-After and backs off on 429', async () => {
  const result = await queryCredits(KEY, signal(), async () => new Response('{}', {
    status: 429, headers: { 'retry-after': '120' },
  }), clock);
  assert.equal(result.status, 'unavailable');
  assert.equal(result.retryAt, clock() + 120_000);
});

test('queryCredits reports invalid JSON and unusable figures', async () => {
  const badJson = await queryCredits(KEY, signal(), async () => new Response('<html>', { status: 200 }), clock);
  assert.equal(badJson.diagnostic.code, 'non-json');
  const badFields = await queryCredits(KEY, signal(), async () => json({ data: { total_usage: 1 } }), clock);
  assert.equal(badFields.diagnostic.code, 'fields');
});

test('queryCredits reports connection failures as transient', async () => {
  const result = await queryCredits(KEY, signal(), async () => { throw new TypeError('fetch failed') }, clock);
  assert.equal(result.status, 'unavailable');
  assert.equal(result.diagnostic.code, 'network');
});

test('the monitor publishes one successful reading and keeps it', async () => {
  const timers = { setTimeout: () => 0, clearTimeout() {} };
  const monitor = createMonitor({
    clock,
    timers,
    query: async () => ({ status: 'ok', sample: { total: 10, used: 4, remaining: 6, sampledAt: clock() } }),
  });
  monitor.bind(KEY);
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  const view = monitor.read();
  assert.equal(view.status, 'ok');
  assert.equal(view.sample.remaining, 6);
  monitor.dispose();
});

test('the monitor reports a failure without dropping the last reading', async () => {
  const timers = { setTimeout: () => 0, clearTimeout() {} };
  let call = 0;
  const monitor = createMonitor({
    clock,
    timers,
    query: async () => {
      call += 1;
      return call === 1
        ? { status: 'ok', sample: { total: 10, used: 4, remaining: 6, sampledAt: clock() } }
        : { status: 'unavailable', diagnostic: { code: 'http', httpStatus: 500 } };
    },
  });
  monitor.bind(KEY);
  await new Promise(resolve => setImmediate(resolve));
  await new Promise(resolve => setImmediate(resolve));
  const failed = await monitor.validate(KEY, signal());
  assert.equal(failed.diagnostic.httpStatus, 500);
  await new Promise(resolve => setImmediate(resolve));
  const view = monitor.read();
  assert.equal(view.status, 'ok');
  assert.equal(view.sample.remaining, 6);
  monitor.dispose();
});

function fakeContext(records) {
  const routes = []
  const cleanups = []
  return {
    records, routes,
    credentials: {
      async readRecord(key) { return records.get(key) },
      async modifyRecord(key, mutate) {
        const next = await mutate(records.get(key))
        if (next !== undefined) records.set(key, next)
        return next
      },
    },
    connection: { fetch: { register(definition) { routes.push(definition); return () => {} } } },
    effect(setup) { cleanups.push(setup()) },
    logger: { warn() {} },
    disposeAll() { for (const cleanup of cleanups.splice(0)) cleanup?.() },
  }
}

const goodBody = () => new Response(JSON.stringify({ data: { total_credits: 20, total_usage: 7.25 } }), {
  status: 200, headers: { 'content-type': 'application/json' },
})

test('the route saves a key only after the upstream accepts it', async () => {
  const original = globalThis.fetch
  const calls = []
  globalThis.fetch = async () => { calls.push('upstream'); return goodBody() }
  try {
    const records = new Map()
    const ctx = fakeContext(records)
    const { apply } = await import('../index.js')
    await apply(ctx)
    const route = ctx.routes[0]
    assert.equal(route.path, '/api/openrouter-balance')

    const before = await (await route.fetch(new Request('http://localhost/api/openrouter-balance'))).json()
    assert.equal(before.status, 'unconfigured')
    assert.equal(records.size, 0)

    const saved = await route.fetch(new Request('http://localhost/api/openrouter-balance', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey: KEY }),
    }))
    const savedView = await saved.json()
    assert.equal(saved.status, 200)
    assert.equal(savedView.status, 'ok')
    assert.equal(savedView.sample.remaining, 12.75)
    assert.deepEqual(records.get('openrouter-balance/key'), { kind: 'grant', payload: { apiKey: KEY } })
    assert.equal(calls.length, 1)
    ctx.disposeAll()
  } finally {
    globalThis.fetch = original
  }
});

test('a rejected key is not stored and the route reports unauthorized', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({ error: { message: 'no auth credentials', code: 401 } }), {
    status: 401, headers: { 'content-type': 'application/json' },
  })
  try {
    const records = new Map()
    const ctx = fakeContext(records)
    const { apply } = await import('../index.js')
    await apply(ctx)
    const response = await ctx.routes[0].fetch(new Request('http://localhost/api/openrouter-balance', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ apiKey: KEY }),
    }))
    assert.equal(response.status, 422)
    assert.deepEqual(await response.json(), {
      error: 'unauthorized',
      diagnostic: { code: 'auth', httpStatus: 401 },
    })
    assert.equal(records.size, 0)
    ctx.disposeAll()
  } finally {
    globalThis.fetch = original
  }
});

test('a saved key is read back on the next start', async () => {
  const original = globalThis.fetch
  globalThis.fetch = async () => goodBody()
  try {
    const records = new Map([['openrouter-balance/key', { kind: 'grant', payload: { apiKey: KEY } }]])
    const ctx = fakeContext(records)
    const { apply } = await import('../index.js')
    await apply(ctx)
    await new Promise(resolve => setImmediate(resolve))
    await new Promise(resolve => setImmediate(resolve))
    const view = await (await ctx.routes[0].fetch(new Request('http://localhost/api/openrouter-balance'))).json()
    assert.equal(view.status, 'ok')
    assert.equal(view.sample.remaining, 12.75)
    ctx.disposeAll()
  } finally {
    globalThis.fetch = original
  }
});
