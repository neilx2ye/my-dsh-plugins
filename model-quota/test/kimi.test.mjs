import assert from 'node:assert/strict'
import { afterEach, test } from 'node:test'
import { apply } from '../index.js'
import { parseKimiWindows } from '../kimi.js'

const resetTime = '2026-12-07T00:00:00Z'
const KIMI_BODY = { usages: { limit_5h: { used_ratio: '0.24', reset_time: resetTime } } }
const savedFetch = globalThis.fetch

afterEach(() => { globalThis.fetch = savedFetch })

function mount({ baseURL, codexBaseURL, key = 'fake-kimi-key', fetch } = {}) {
  let route
  const reads = []
  const ctx = {
    connection: { fetch: { register: (input) => { route = input } } },
    effect: (register) => register(),
    llm: { listConfigurableProviders: () => [{
      provider: 'kimi-coding', settingsNs: 'llm-pi-ai', defaultBaseURL: 'https://api.kimi.com/coding/v1',
    }, {
      provider: 'openai-codex', settingsNs: 'llm-pi-ai', defaultBaseURL: 'https://chatgpt.com/backend-api',
    }] },
    loader: { entries: () => [{
      options: { id: 'llm-pi-ai', name: '@deepseek-ai/dsh-llm-pi-ai' },
      fiber: { effectiveConfig: { providers: { get: () => ({
        'kimi-coding': { baseURL, apiKeyEnv: 'NAMED_KIMI' }, 'openai-codex': { baseURL: codexBaseURL },
      }) } } },
    }] },
    credentials: {
      resolve: async (ref) => { reads.push(ref); return key ? { value: key } : undefined },
      readRecord: async (record) => {
        reads.push(record)
        return { kind: 'grant', payload: { access: 'fake-codex-grant' } }
      },
    },
  }
  globalThis.fetch = fetch
  apply(ctx)
  return {
    reads,
    setKey: (next) => { key = next },
    fetch: (query, headers) => route.fetch(new Request(`http://local/api/model-quota?${query}`, { headers })),
  }
}

test('normalizes current Kimi buckets and does not invent an absent weekly limit', () => {
  const body = { usages: {
    ...KIMI_BODY.usages,
    limit_month_total: { used_ratio: 0.82, reset_time: 'unknown' },
    limit_month_code: { used_ratio: '' },
  } }
  assert.deepEqual(parseKimiWindows(body), [
    { label: '5h', lengthSeconds: 18000, usedPercent: 24, remainingPercent: 76, resetAt: Date.parse(resetTime) },
    { label: 'monthTotal', lengthSeconds: null, usedPercent: 82, remainingPercent: 18, resetAt: null },
  ])
  assert.deepEqual(parseKimiWindows({ usages: { limit_5h: { used_ratio: null } } }), [])
})

test('prefers reported 5h and weekly counts over contradictory zero ratios', () => {
  const windows = parseKimiWindows({
    usage: { limit: '100', remaining: '25', resetTime },
    limits: [{ window: { duration: 300, timeUnit: 'TIME_UNIT_MINUTE' }, detail: { limit: 100, used: 100, resetTime } }],
    usages: { limit_5h: { used_ratio: 0 }, limit_7d: { used_ratio: 0 }, limit_month_total: { used_ratio: 0.5 } },
  })
  assert.deepEqual(windows.map(({ label, remainingPercent }) => [label, remainingPercent]), [
    ['5h', 0], ['week', 25], ['monthTotal', 50],
  ])
})

test('ignores placeholder legacy usage on monthly-only plans without limit_7d', async () => {
  const body = {
    usage: { limit: '100', remaining: '100', resetTime: '2027-01-04T02:33:55.035764Z' },
    limits: [{ window: { duration: 300, timeUnit: 'TIME_UNIT_MINUTE' },
      detail: { limit: '100', used: '22', remaining: '78', resetTime: '2026-12-31T06:33:55.035764Z' } }],
    usages: {
      limit_5h: { used_ratio: 0.224, reset_time: '2026-12-31T06:33:54Z' },
      limit_month_total: { used_ratio: 0.09, reset_time: '2027-01-20T02:33:55Z' },
      limit_month_code: { used_ratio: 0.08, reset_time: '2027-01-20T02:33:55Z' },
    },
  }
  const windows = parseKimiWindows(body)
  assert.deepEqual(windows.map(({ label, remainingPercent }) => [label, remainingPercent]), [
    ['5h', 78], ['monthTotal', 91], ['monthCode', 92],
  ])

  const host = mount({ fetch: async () => Response.json(body) })
  const payload = await (await host.fetch('provider=kimi-coding&fresh=1')).json()
  assert.equal(payload.available, true)
  assert.deepEqual(payload.windows.map((entry) => entry.label), ['5h', 'monthTotal', 'monthCode'])
  assert.equal(payload.limitReached, false)
})

test('only lets a legacy weekly counter override limit_7d for the same window', () => {
  const mismatched = parseKimiWindows({
    usage: { limit: '100', remaining: '100', resetTime: '2027-01-04T02:33:55Z' },
    usages: { limit_7d: { used_ratio: 0.3, reset_time: '2027-01-05T02:33:55Z' } },
  })
  assert.deepEqual(mismatched.map(({ label, remainingPercent }) => [label, remainingPercent]), [['week', 70]])

  // Payloads from before `usages` existed still use `usage` as the weekly counter.
  const legacyOnly = parseKimiWindows({
    usage: { limit: '100', remaining: '100', resetTime: '2026-08-21T01:20:19.901916Z' },
    limits: [{ window: { duration: 300, timeUnit: 'TIME_UNIT_MINUTE' },
      detail: { remaining: '80', limit: '100', resetTime: '2026-08-14T16:20:19.901916Z' } }],
    totalQuota: {},
  })
  assert.deepEqual(legacyOnly.map(({ label, remainingPercent }) => [label, remainingPercent]), [
    ['5h', 80], ['week', 100],
  ])
})

test('Kimi and Codex dispatch to their own credentials, upstreams and caches', async () => {
  const calls = []
  const host = mount({ fetch: async (url, options) => {
    calls.push(url)
    if (url === 'https://api.kimi.com/coding/v1/usages') {
      assert.equal(options.headers.authorization, 'Bearer fake-kimi-key')
      assert.equal(options.redirect, 'error')
      return Response.json(KIMI_BODY)
    }
    assert.equal(url, 'https://chatgpt.com/backend-api/codex/usage')
    assert.equal(options.headers.authorization, 'Bearer fake-codex-grant')
    return Response.json({ rate_limit: { primary_window: { used_percent: 41 } } })
  } })
  const call = async (params) => (await host.fetch(params)).json()
  const [kimi, codex] = await Promise.all([call('provider=kimi-coding'), call('provider=openai-codex')])
  assert.equal(kimi.provider, 'kimi-coding')
  assert.equal(kimi.windows[0].remainingPercent, 76)
  assert.ok(!JSON.stringify(kimi).includes('fake-kimi-key'))
  assert.equal(codex.provider, 'openai-codex')
  assert.equal(codex.windows[0].remainingPercent, 59)
  assert.deepEqual(await call('provider=kimi-coding'), kimi)
  assert.deepEqual(await call('provider=openai-codex'), codex)
  assert.deepEqual(await call('provider=aliyun-maas'), { available: false, reason: 'UNSUPPORTED' })
  assert.equal(calls.length, 2)
  assert.equal((await host.fetch('provider=kimi-coding', { 'sec-fetch-site': 'cross-site' })).status, 403)
  assert.equal(calls.length, 2)
})

test('a replacement Kimi key cannot reuse the previous account’s reading', async () => {
  const host = mount({ fetch: async (_, { headers }) => headers.authorization === 'Bearer fake-kimi-key'
    ? Response.json(KIMI_BODY) : new Response(null, { status: 403 }) })
  const call = async () => (await host.fetch('provider=kimi-coding')).json()
  assert.equal((await call()).available, true)
  host.setKey('replacement')
  assert.deepEqual(await call(), { available: false, reason: 'UNAUTHORIZED', provider: 'kimi-coding' })
})

test('a custom Codex gateway does not trigger a subscription quota lookup', async () => {
  const host = mount({ codexBaseURL: 'https://gateway.example/v1', fetch: () => assert.fail('unexpected upstream call') })
  const response = await host.fetch('provider=openai-codex')
  assert.deepEqual(await response.json(), { available: false, reason: 'UNSUPPORTED', provider: 'openai-codex' })
  assert.deepEqual(host.reads, [])
})

test('proxy routes and missing keys do not make upstream calls', async () => {
  for (const options of [{ baseURL: 'https://gateway.example/v1' }, { key: '' }]) {
    const host = mount({ ...options, fetch: () => assert.fail('unexpected upstream call') })
    const response = await host.fetch('provider=kimi-coding')
    assert.equal((await response.json()).reason, options.baseURL ? 'UNSUPPORTED' : 'NO_KEY')
    assert.deepEqual(host.reads, options.baseURL ? [] : ['NAMED_KIMI'])
  }
})
