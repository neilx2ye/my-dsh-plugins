import { isIP } from 'node:net';

export const inject = ['connection', 'credentials'];
const KEY = 'evoxt-traffic/vps';
const ROUTE = '/api/evoxt-traffic';
const ENDPOINT = 'https://api.evoxt.com/listserver';
const POLL_INTERVAL = 60_000;
// Even two slow attempts plus the retry delay fit in one polling interval.
const POLL_TIMEOUT = 25_000;
const RETRY_DELAY = 5_000;
const VALIDATION_TIMEOUT = 10_000; // Must finish before the sidebar's 12s save deadline.
const MAX_BACKOFF = 15 * POLL_INTERVAL;
const MAX_TIMER_DELAY = 2_147_483_647;

function retryAfterAt(header, now) {
  if (!header) return null;
  const deadline = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  return Number.isSafeInteger(deadline) && deadline > now ? deadline : null;
}

function field(value, max = 256) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  return text.length <= max && !/[\u0000-\u001f\u007f]/.test(text) ? text : '';
}

export function readBinding(input) {
  const username = field(input?.username);
  const target = field(input?.target, 64);
  const publicKey = field(input?.publicKey, 512);
  const privateKey = field(input?.privateKey, 512);
  if (!username || !target || !publicKey || publicKey.includes(':') || !privateKey) return null;
  if (!/^[1-9]\d{0,15}$/.test(target) && !isIP(target)) return null;
  return { username, target, publicKey, privateKey };
}

function trafficValue(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

export function parseTraffic(raw, fallbackHost, sampledAt) {
  const total = trafficValue(raw?.bandwidth);
  const used = trafficValue(raw?.used_bandwidth);
  if (raw?.error || total === null || total <= 0 || used === null || !Number.isFinite(used / total * 100)) return null;
  return {
    host: field(raw.hostname, 253) || field(raw.label, 253) || fallbackHost,
    total, used, sampledAt,
  };
}

function rejected(code, httpStatus, status = 'unavailable', fields) {
  return { status, diagnostic: { code, httpStatus, ...fields } };
}

function apiRejection(raw, httpStatus) {
  // Match privately; never return or log the provider's text or response body.
  const text = [raw?.error, raw?.['error-msg'], raw?.message]
    .filter(value => typeof value === 'string').map(value => value.slice(0, 512)).join(' ');
  if (/\bip (?:address )?(?:is )?not (?:allowed|authori[sz]ed|whitelisted)\b|\bip whitelist\b|\bunauthori[sz]ed ip\b|\binvalid ip address for (?:api|authentication)\b/i.test(text)) {
    return rejected('allowlist', httpStatus, 'unauthorized');
  }
  if (/\b(?:invalid|incorrect|unrecognized|unknown) (?:api )?user(?: ?name)?\b|\buser(?: ?name)? (?:not found|mismatch)\b/i.test(text)) {
    return rejected('account', httpStatus, 'unauthorized');
  }
  if (/\b(?:no (?:such )?(?:server|service|vps)(?: found)?|(?:server|service|vps) (?:not found|does not exist)|invalid (?:server|service)[ _-]?(?:id|ip))\b/i.test(text)) {
    return rejected('target', httpStatus);
  }
  if (/\bmissing (?:required )?parameters?\b/i.test(text)) return rejected('parameters', httpStatus);
  if (/\b(?:unauthori[sz]ed|forbidden|authentication failed|invalid (?:api )?(?:credentials|key))\b/i.test(text)) {
    return rejected('auth', httpStatus, 'unauthorized');
  }
  if (httpStatus === 401 || httpStatus === 403) return rejected('auth', httpStatus, 'unauthorized');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  if (raw.error || raw.result === 'error' || raw.result === 'failed' || raw.success === false) {
    return rejected('api-error', httpStatus);
  }
  return null;
}

function trafficField(raw, key, positive = false) {
  if (!raw || !Object.hasOwn(raw, key)) return 'missing';
  const value = trafficValue(raw[key]);
  return value === null || (positive && value === 0) ? 'invalid' : 'valid';
}

export async function queryTraffic(binding, signal, fetcher = fetch, clock = Date.now, timeoutMs = POLL_TIMEOUT) {
  const url = new URL(ENDPOINT);
  url.searchParams.set('username', binding.username);
  const isAddress = isIP(binding.target);
  url.searchParams.set(isAddress ? 'serverip' : 'serviceid', binding.target);
  const token = Buffer.from(`${binding.publicKey}:${binding.privateKey}`).toString('base64');
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  let raw;
  try {
    response = await fetcher(url, {
      redirect: 'error',
      headers: { accept: 'application/json', authorization: `Basic ${token}` },
      signal: AbortSignal.any([signal, timeout]),
    });
    if (response.status === 429 || (response.status >= 500 && response.headers.has('retry-after'))) {
      void response.body?.cancel().catch(() => {});
      return { ...rejected('http', response.status), retryAt: retryAfterAt(response.headers.get('retry-after'), clock()) };
    }
    raw = await response.json();
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (timeout.aborted || error?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT') {
      return rejected('timeout', response?.status);
    }
    if (!response) return rejected('network');
    if (!response.ok) return apiRejection(null, response.status) ?? rejected('http', response.status);
    return rejected(error instanceof SyntaxError ? 'non-json' : 'network', response.status);
  }
  const rejection = apiRejection(raw, response.status);
  if (rejection) return rejection;
  if (!response.ok) return rejected('http', response.status);
  const fallback = isAddress ? binding.target : `VPS ${binding.target}`;
  const sample = parseTraffic(raw, fallback, clock());
  if (sample) return { status: 'ok', sample };
  return rejected('fields', response.status, 'unavailable', {
    total: trafficField(raw, 'bandwidth', true), used: trafficField(raw, 'used_bandwidth'),
  });
}

function isTransient({ status, diagnostic }) {
  if (status !== 'unavailable' || !diagnostic) return false;
  const { code, httpStatus } = diagnostic;
  if (httpStatus >= 400) return httpStatus === 408 || httpStatus >= 500;
  return code === 'network' || code === 'timeout';
}

// One scheduler per Host. All browser tabs only read the published snapshot.
export function createMonitor({ clock = Date.now, query = queryTraffic, timers = globalThis, onFailure } = {}) {
  let binding = null;
  let status = 'unconfigured';
  let sample = null;
  let diagnostic;
  let retrying = false;
  let nextPollAt = null;
  let backoff = POLL_INTERVAL;
  let limitedUntil = 0;
  let limitStatus;
  let active;
  let timer;
  let disposed = false;

  function publish(result, retry = false) {
    const previous = diagnostic;
    status = result.status;
    if (result.sample) sample = result.sample;
    diagnostic = result.diagnostic;
    retrying = retry;
    if (diagnostic && (previous?.code !== diagnostic.code || previous?.httpStatus !== diagnostic.httpStatus)) {
      onFailure?.(diagnostic.code, diagnostic.httpStatus);
    }
  }

  function observeLimit(result) {
    const httpStatus = result.diagnostic?.httpStatus;
    if (httpStatus !== 429 && !result.retryAt) return false;
    if (httpStatus === 429) backoff = Math.min(backoff * 2, MAX_BACKOFF);
    const until = Math.max(httpStatus === 429 ? clock() + backoff : 0, result.retryAt ?? 0);
    if (until >= limitedUntil) {
      limitedUntil = until;
      limitStatus = httpStatus;
      if (binding) {
        nextPollAt = Math.max(nextPollAt, limitedUntil);
        publish(result);
      }
    }
    return true;
  }

  function tick() {
    timers.clearTimeout(timer);
    if (disposed || !binding || active) return;
    const now = clock();
    if (now < nextPollAt) {
      timer = timers.setTimeout(tick, Math.min(nextPollAt - now, MAX_TIMER_DELAY));
      timer?.unref?.();
      return;
    }
    const controller = new AbortController();
    active = controller;
    nextPollAt = now + POLL_INTERVAL;
    const current = binding;
    void (async () => {
      try {
        const result = await query(current, controller.signal, fetch, clock, POLL_TIMEOUT);
        // A concurrent validation may already have imposed a longer cooldown.
        if (active !== controller || observeLimit(result) || clock() < limitedUntil) return;
        backoff = POLL_INTERVAL;
        // Spend at most one extra request per outage. A success re-arms it.
        const retry = (status === 'ok' || status === 'waiting') && isTransient(result);
        if (retry) nextPollAt = clock() + RETRY_DELAY;
        publish(result, retry);
      } catch {
        if (active === controller && clock() >= limitedUntil) publish(rejected('internal'));
      } finally {
        if (active === controller) {
          active = undefined;
          tick();
        }
      }
    })();
  }

  return {
    async validate(value, signal) {
      if (clock() < limitedUntil) return { ...rejected('http', limitStatus), retryAt: limitedUntil };
      const result = await query(value, signal, fetch, clock, VALIDATION_TIMEOUT);
      if (!disposed && observeLimit(result)) {
        tick();
        return { ...result, retryAt: limitedUntil };
      }
      return result;
    },
    bind(value, validated) {
      if (disposed) return;
      active?.abort();
      active = undefined;
      binding = value;
      sample = validated?.sample ?? null;
      const firstPoll = validated ? validated.startedAt + POLL_INTERVAL : clock();
      nextPollAt = value ? Math.max(firstPoll, limitedUntil) : null;
      if (clock() >= limitedUntil) backoff = POLL_INTERVAL;
      status = sample ? 'ok' : value ? 'waiting' : 'unconfigured';
      diagnostic = undefined;
      retrying = false;
      tick();
    },
    read() {
      // Diagnostics are locally classified, never an upstream body or exception.
      return { status, sample, inWindow: true, nextPollAt,
        ...(diagnostic && { diagnostic, retrying: retrying || !!active }),
      };
    },
    dispose() {
      disposed = true;
      timers.clearTimeout(timer);
      active?.abort();
      active = undefined;
      binding = null;
    },
  };
}

function reply(value, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
}

export async function apply(ctx) {
  const saved = await ctx.credentials.readRecord(KEY);
  ctx.effect(() => {
    const monitor = createMonitor({
      onFailure(code, httpStatus) {
        ctx.logger?.warn('evoxt-traffic: %s%s', code, httpStatus ? ` (HTTP ${httpStatus})` : '');
      },
    });
    let queue = Promise.resolve();
    let disposed = false;
    const unregister = ctx.connection.fetch.register({
      path: ROUTE, methods: ['GET', 'POST'], requestBody: 'buffered',
      async fetch(request) {
        if (request.method === 'GET') return reply(monitor.read());
        if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
          return reply({ error: 'invalid' }, 415);
        }
        let binding;
        try {
          const text = await request.text();
          if (text.length > 4096) return reply({ error: 'invalid' }, 400);
          binding = readBinding(JSON.parse(text));
        } catch {
          return reply({ error: 'invalid' }, 400);
        }
        if (!binding) return reply({ error: 'invalid' }, 400);
        // This is an owner-only credential grant, not an agent tool. Never return it.
        const commit = queue.then(async () => {
          if (disposed || request.signal.aborted) return reply({ error: 'save-failed' }, 503);
          const startedAt = Date.now();
          // A typo must not replace a working connection, including at night.
          let result;
          try { result = await monitor.validate(binding, request.signal); } catch { /* Return a safe error below. */ }
          if (result?.status !== 'ok') {
            return reply({
              error: result?.status === 'unauthorized' ? 'unauthorized' : 'unavailable',
              diagnostic: result?.diagnostic, retryAt: result?.retryAt,
            }, 422);
          }
          if (disposed || request.signal.aborted) return reply({ error: 'save-failed' }, 503);
          await ctx.credentials.modifyRecord(KEY, () => ({ kind: 'grant', payload: binding }));
          monitor.bind(binding, { startedAt, sample: result.sample });
          return reply(monitor.read());
        });
        queue = commit.catch(() => {});
        try { return await commit; } catch { return reply({ error: 'save-failed' }, 500); }
      },
    });
    monitor.bind(saved?.kind === 'grant' ? readBinding(saved.payload) : null);
    return () => {
      disposed = true;
      unregister();
      monitor.dispose();
    };
  }, 'evoxt-traffic: scheduled monitor and sidebar route');
}
