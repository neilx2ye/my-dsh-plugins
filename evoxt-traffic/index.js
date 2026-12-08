import { isIP } from 'node:net';

export const inject = ['connection', 'credentials'];
const KEY = 'evoxt-traffic/vps';
const ROUTE = '/api/evoxt-traffic';
const ENDPOINT = 'https://api.evoxt.com/listserver';
const HALF_HOUR = 30 * 60_000;
const HOUR = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Shanghai', hour: 'numeric', hourCycle: 'h23' });

export function inPollingWindow(now) {
  return Number(HOUR.format(now)) >= 8;
}

export function nextPollAt(now) {
  // Beijing (UTC+8) boundaries are also UTC :00/:30. Skip the entire quiet window.
  let candidate = (Math.floor(now / HALF_HOUR) + 1) * HALF_HOUR;
  while (!inPollingWindow(candidate)) candidate += HALF_HOUR;
  return candidate;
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

export async function queryTraffic(binding, signal, fetcher = fetch, clock = Date.now) {
  const url = new URL(ENDPOINT);
  url.searchParams.set('username', binding.username);
  const isAddress = isIP(binding.target);
  url.searchParams.set(isAddress ? 'serverip' : 'serviceid', binding.target);
  const token = Buffer.from(`${binding.publicKey}:${binding.privateKey}`).toString('base64');
  const timeout = AbortSignal.timeout(10_000);
  let response;
  let raw;
  try {
    response = await fetcher(url, {
      redirect: 'error',
      headers: { accept: 'application/json', authorization: `Basic ${token}` },
      signal: AbortSignal.any([signal, timeout]),
    });
    raw = await response.json();
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (timeout.aborted) return rejected('timeout', response?.status);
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

// One scheduler per Host. All browser tabs only read the published snapshot.
export function createMonitor({ clock = Date.now, query = queryTraffic, timers = globalThis } = {}) {
  let binding = null;
  let status = 'unconfigured';
  let sample = null;
  let attempt = -1;
  let active;
  let timer;
  let disposed = false;

  function tick() {
    if (disposed) return;
    timers.clearTimeout(timer);
    const now = clock();
    if (!binding) return;
    timer = timers.setTimeout(tick, nextPollAt(now) - now);
    timer?.unref?.();
    const slot = Math.floor(now / HALF_HOUR);
    if (!inPollingWindow(now) || active || slot === attempt) return;
    attempt = slot;
    const controller = new AbortController();
    active = controller;
    const current = binding;
    void (async () => {
      try {
        const result = await query(current, controller.signal);
        if (active !== controller) return;
        status = result.status;
        if (result.sample) sample = result.sample;
      } catch {
        if (active === controller) status = 'unavailable';
      } finally {
        if (active === controller) active = undefined;
      }
    })();
  }

  return {
    bind(value, validated) {
      if (disposed) return;
      active?.abort();
      active = undefined;
      binding = value;
      sample = validated?.sample ?? null;
      attempt = validated ? Math.floor(validated.startedAt / HALF_HOUR) : -1;
      status = sample ? 'ok' : value ? 'waiting' : 'unconfigured';
      tick();
    },
    read() {
      const now = clock();
      return { status, sample, inWindow: inPollingWindow(now), nextPollAt: binding ? nextPollAt(now) : null };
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
    const monitor = createMonitor();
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
          let validated;
          // A typo must not replace a working connection during the active window.
          if (inPollingWindow(startedAt)) {
            let result;
            try { result = await queryTraffic(binding, request.signal); } catch { /* Return a safe error below. */ }
            if (result?.status !== 'ok') {
              return reply({
                error: result?.status === 'unauthorized' ? 'unauthorized' : 'unavailable',
                diagnostic: result?.diagnostic,
              }, 422);
            }
            validated = { startedAt, sample: result.sample };
          }
          if (disposed || request.signal.aborted) return reply({ error: 'save-failed' }, 503);
          await ctx.credentials.modifyRecord(KEY, () => ({ kind: 'grant', payload: binding }));
          monitor.bind(binding, validated);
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
