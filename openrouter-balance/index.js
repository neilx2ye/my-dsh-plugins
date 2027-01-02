/**
 * Host half of the OpenRouter balance bundle.
 *
 * One browser-admitted Fetch route reports the remaining OpenRouter credit
 * balance for the key the user saved. The key never reaches the page: the Host
 * queries `GET https://openrouter.ai/api/v1/credits` itself and the route
 * returns only amounts, the sample time and a locally classified error.
 *
 * The scheduler runs per Host, not per tab: one immediate query on start or on
 * save, then one every five minutes. Transient failures retry once; HTTP 429
 * backs off exponentially and honours `Retry-After`. A failed query keeps the
 * last successful reading in memory.
 */
export const inject = ['connection', 'credentials'];

/** Credential record holding the user's write-only OpenRouter key. */
const KEY = 'openrouter-balance/key';
/** Browser-admitted route the sidebar seat polls. */
const ROUTE = '/api/openrouter-balance';
/** Upstream credits endpoint. */
const ENDPOINT = 'https://openrouter.ai/api/v1/credits';
/** Balance changes slowly; a five-minute cadence is plenty and stays polite. */
const POLL_INTERVAL = 5 * 60_000;
/** Bound one background query. */
const POLL_TIMEOUT = 15_000;
/** A transient failure gets exactly one quick second chance. */
const RETRY_DELAY = 5_000;
/** Credential validation must finish before the sidebar's 12 s save deadline. */
const VALIDATION_TIMEOUT = 10_000;
/** HTTP 429 backoff ceiling. */
const MAX_BACKOFF = 15 * POLL_INTERVAL;
const MAX_TIMER_DELAY = 2_147_483_647;

/**
 * Parse one `Retry-After` header into an absolute deadline.
 * @param header - delta seconds or an HTTP date.
 * @param now - current epoch milliseconds.
 * @returns the deadline, or null when absent or unparsable.
 */
function retryAfterAt(header, now) {
  if (!header) return null;
  const deadline = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
  return Number.isSafeInteger(deadline) && deadline > now ? deadline : null;
}

/**
 * Trim and bound one user-supplied string.
 * @param value - candidate.
 * @param max - maximum length.
 * @returns the safe string, or an empty string.
 */
function field(value, max = 512) {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return trimmed.length <= max && !/[\u0000-\u001f\u007f]/.test(trimmed) ? trimmed : '';
}

/**
 * Validate the saved-key payload from the sidebar.
 * @param input - parsed JSON body.
 * @returns a normalized key holder, or null.
 */
export function readKey(input) {
  const apiKey = field(input?.apiKey);
  if (apiKey.length < 16) return null;
  if (!/^[A-Za-z0-9._-]+$/.test(apiKey)) return null;
  return { apiKey };
}

/**
 * Read one non-negative amount, accepting the numeric strings OpenRouter uses.
 * @param value - raw JSON field.
 * @returns the amount, or null.
 */
function amount(value) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim())) value = Number(value);
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * Turn a credits payload into the three amounts the sidebar shows.
 * @param raw - parsed upstream body.
 * @param sampledAt - epoch milliseconds of the reading.
 * @returns the sample, or null when the body carries unusable figures.
 */
export function parseCredits(raw, sampledAt) {
  const data = raw?.data;
  const total = amount(data?.total_credits);
  const used = amount(data?.total_usage);
  if (total === null || used === null) return null;
  return { total, used, remaining: Math.max(0, total - used), sampledAt };
}

/**
 * Build one locally classified rejection.
 * @param code - stable diagnostic code.
 * @param httpStatus - upstream HTTP status, when there was a response.
 * @param status - route status.
 * @returns the route value.
 */
function rejected(code, httpStatus, status = 'unavailable') {
  return { status, diagnostic: { code, ...(Number.isInteger(httpStatus) ? { httpStatus } : {}) } };
}

/**
 * Query the account's credits with the saved key.
 * @param apiKey - write-only OpenRouter key.
 * @param signal - cancellation from the scheduler or the saved request.
 * @param fetcher - fetch implementation, injectable for tests.
 * @param clock - current-time source, injectable for tests.
 * @param timeoutMs - per-request deadline.
 * @returns `{ status: 'ok', sample }` or a classified rejection.
 */
export async function queryCredits(apiKey, signal, fetcher = fetch, clock = Date.now, timeoutMs = POLL_TIMEOUT) {
  const timeout = AbortSignal.timeout(timeoutMs);
  let response;
  try {
    response = await fetcher(ENDPOINT, {
      redirect: 'error',
      headers: { accept: 'application/json', authorization: `Bearer ${apiKey}` },
      signal: AbortSignal.any([signal, timeout]),
    });
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    if (timeout.aborted || error?.cause?.code === 'UND_ERR_CONNECT_TIMEOUT') return rejected('timeout');
    return rejected('network');
  }
  if (response.status === 429 || (response.status >= 500 && response.headers.has('retry-after'))) {
    void response.body?.cancel().catch(() => {});
    return { ...rejected('http', response.status), retryAt: retryAfterAt(response.headers.get('retry-after'), clock()) };
  }
  let raw;
  try {
    raw = await response.json();
  } catch (error) {
    if (signal.aborted) throw signal.reason;
    return rejected(error instanceof SyntaxError ? 'non-json' : 'network', response.status);
  }
  if (!response.ok) {
    if (response.status === 401 || response.status === 403) return rejected('auth', response.status, 'unauthorized');
    return rejected('http', response.status);
  }
  if (raw?.error) return rejected('api', response.status);
  const sample = parseCredits(raw, clock());
  if (!sample) return rejected('fields', response.status);
  return { status: 'ok', sample };
}

/**
 * Whether a failure deserves the single quick retry.
 * @param result - classified query result.
 * @returns true for timeouts, connection failures, HTTP 408 and HTTP 5xx.
 */
function isTransient({ status, diagnostic }) {
  if (status !== 'unavailable' || !diagnostic) return false;
  const { code, httpStatus } = diagnostic;
  if (httpStatus >= 400) return httpStatus === 408 || httpStatus >= 500;
  return code === 'network' || code === 'timeout';
}

/**
 * Create the one scheduler shared by every browser tab.
 * @param options - injectable clock, query, timers and failure reporter.
 * @returns validate/bind/read/dispose.
 */
export function createMonitor({ clock = Date.now, query = queryCredits, timers = globalThis, onFailure } = {}) {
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

/**
 * JSON reply helper.
 * @param value - body.
 * @param status - HTTP status.
 * @returns the response.
 */
function reply(value, status = 200) {
  return Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
}

/**
 * Register the scheduler and the browser route.
 * @param ctx - plugin context.
 */
export async function apply(ctx) {
  const saved = await ctx.credentials.readRecord(KEY);
  ctx.effect(() => {
    const monitor = createMonitor({
      onFailure(code, httpStatus) {
        ctx.logger?.warn('openrouter-balance: %s%s', code, httpStatus ? ` (HTTP ${httpStatus})` : '');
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
          binding = readKey(JSON.parse(text));
        } catch {
          return reply({ error: 'invalid' }, 400);
        }
        if (!binding) return reply({ error: 'invalid' }, 400);
        // This is an owner-only credential grant, not an agent tool. Never return it.
        const commit = queue.then(async () => {
          if (disposed || request.signal.aborted) return reply({ error: 'save-failed' }, 503);
          const startedAt = Date.now();
          // A typo must not replace a working key.
          let result;
          try { result = await monitor.validate(binding.apiKey, request.signal); } catch { /* Return a safe error below. */ }
          if (result?.status !== 'ok') {
            return reply({
              error: result?.status === 'unauthorized' ? 'unauthorized' : 'unavailable',
              diagnostic: result?.diagnostic, retryAt: result?.retryAt,
            }, 422);
          }
          if (disposed || request.signal.aborted) return reply({ error: 'save-failed' }, 503);
          await ctx.credentials.modifyRecord(KEY, () => ({ kind: 'grant', payload: binding }));
          monitor.bind(binding.apiKey, { startedAt, sample: result.sample });
          return reply(monitor.read());
        });
        queue = commit.catch(() => {});
        try { return await commit; } catch { return reply({ error: 'save-failed' }, 500); }
      },
    });
    monitor.bind(saved?.kind === 'grant' ? readKey(saved.payload)?.apiKey ?? null : null);
    return () => {
      disposed = true;
      unregister();
      monitor.dispose();
    };
  }, 'openrouter-balance: scheduler and sidebar route');
}
