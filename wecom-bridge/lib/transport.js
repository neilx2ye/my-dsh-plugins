import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';

// Official long-connection protocol: https://developer.work.weixin.qq.com/document/path/101463
// @wecom/aibot-node-sdk@1.0.7: WSClient emits `authenticated` separately
// from the socket `connected` event, and serializes reply ACKs by req_id.
const MAX_TEXT_BYTES = 20_480;
const STREAM_WINDOW_MS = 10 * 60_000;
const STREAM_BUDGET_MS = STREAM_WINDOW_MS - 30_000; // Reserve time for the timeout frame and its ACK.
const DEDUP_MS = 10 * 60_000;
const MAX_SEEN = 4096;
const MAX_STREAMS = 64;
const noop = () => {};
const silentSdkLogger = Object.freeze({ debug: noop, info: noop, warn: noop, error: noop });

export class WecomTransportError extends Error {
  constructor(code) {
    super(code);
    this.name = 'WecomTransportError';
    this.code = code;
  }
}

const error = (code) => new WecomTransportError(code);
const id = (value, max = 512) => typeof value === 'string' && value.length > 0 && value.length <= max
  && !/[\s\x00-\x1f\x7f]/u.test(value);
const textValue = (value) => typeof value === 'string' && /\S/u.test(value);

function replyText(text) {
  if (!textValue(text)) throw error('invalid-text');
  if (Buffer.byteLength(text, 'utf8') <= MAX_TEXT_BYTES) return text;
  let end = 0;
  let remaining = MAX_TEXT_BYTES - Buffer.byteLength('…', 'utf8');
  for (const point of text) {
    remaining -= Buffer.byteLength(point, 'utf8');
    if (remaining < 0) break;
    end += point.length;
  }
  return `${text.slice(0, end)}…`;
}

async function officialClient(options) {
  const sdk = await import('@wecom/aibot-node-sdk');
  const WSClient = sdk.WSClient ?? sdk.default?.WSClient;
  return new WSClient(options);
}

/**
 * Start initiates a connection without waiting for authentication. Only an
 * `authenticated` event means connected. Stop is synchronous, detaches all
 * callbacks, closes the SDK and invalidates every outstanding request.
 * Pass the original onMessage object to reply(); copied/fabricated messages
 * cannot supply a reply context. No groups or proactive sends.
 */
export function createTransport(
  { botId, secret, onStatus, onMessage, onIgnoredUser, onTraffic, logger, allowedUsers = [] },
  { createClient = officialClient, now = () => performance.now(), schedule = setTimeout, cancel = clearTimeout } = {},
) {
  if (!id(botId, 256) || !id(secret, 1024)) throw error('invalid-credentials');
  if (!Array.isArray(allowedUsers) || Array.from(allowedUsers).some((user) => !id(user))) throw error('invalid-allowlist');
  if (typeof onMessage !== 'function' || (onStatus !== undefined && typeof onStatus !== 'function')) throw error('invalid-callback');
  const allowed = new Set(allowedUsers);
  const seen = new Map();
  const receipts = new WeakMap();
  let active;

  // The SDK's own log messages can contain raw reply frames, user text or
  // provider errors. Never forward them or log caught callback exceptions.
  function report(code) {
    try { logger?.warn?.(`wecom-bridge: ${code}`); } catch { /* Logger must not interrupt cleanup. */ }
  }

  function status(run, phase, code) {
    if (active !== run || (run.phase === phase && run.code === code)) return;
    Object.assign(run, { phase, code });
    try {
      Promise.resolve(onStatus?.(Object.freeze({ phase, ...(code ? { code } : {}) })))
        .catch(() => { if (active === run) report('status-handler-error'); });
    } catch { if (active === run) report('status-handler-error'); }
  }

  function traffic(event) {
    try { onTraffic?.(event); } catch { report('status-handler-error'); }
  }

  function remember(msgId, reqId) {
    const stamp = now();
    for (const [key, time] of seen) {
      if (stamp - time < DEDUP_MS) break;
      seen.delete(key);
    }
    const keys = [`message:${msgId}`, `request:${reqId}`];
    if (keys.some((key) => seen.has(key))) return false;
    for (const key of keys) seen.set(key, stamp);
    while (seen.size > MAX_SEEN) seen.delete(seen.keys().next().value);
    return true;
  }

  function connected(context) {
    return active === context.run && context.run.connection === context.connection
      && !context.connection.signal.aborted;
  }

  function closeReceipt(context) {
    context.state = 'closed';
    cancel(context.expiry);
    context.run.pending.delete(context);
  }

  function loseConnection(run) {
    cancel(run.authWait);
    run.authWait = undefined;
    run.connection?.abort();
    run.connection = undefined;
    for (const context of run.pending) closeReceipt(context);
  }

  function deactivate(run) {
    if (active !== run) return;
    active = undefined;
    loseConnection(run);
    for (const [event, handler] of run.handlers) run.client.off(event, handler);
    try { run.client?.disconnect(); } catch { report('disconnect-error'); }
  }

  function send(context, text, finish) {
    if (!connected(context)) return Promise.reject(error('not-connected'));
    const signal = context.connection.signal;
    return new Promise((resolve, reject) => {
      const aborted = () => reject(error('not-connected'));
      const done = (callback, value) => {
        signal.removeEventListener('abort', aborted);
        callback(value);
      };
      signal.addEventListener('abort', aborted, { once: true });
      try {
        Promise.resolve(context.run.client.replyStream(context.frame, context.streamId, text, finish)).then(
          (ack) => ack?.errcode === 0 ? done(resolve) : done(reject, error('reply-error')),
          () => done(reject, error('reply-error')),
        );
      } catch { done(reject, error('reply-error')); }
    });
  }

  async function finish(context, text) {
    if (!connected(context)) throw error('not-connected');
    if (context.state === 'closed' || now() >= context.deadline) throw error('reply-expired');
    if (context.state === 'finishing') throw error('already-replying');
    context.state = 'finishing';
    try { await send(context, text, true); } finally { closeReceipt(context); }
  }

  function receive(run, frame) {
    const body = frame?.body;
    const from = body?.from?.userid;
    const reqId = frame?.headers?.req_id;
    const text = body?.text?.content;
    // compat_info identifies non-user sources such as WeCom channels or AI assistants.
    if (!run.connection || frame?.cmd !== 'aibot_msg_callback' || body?.aibotid !== botId || body?.msgtype !== 'text'
      || body.chattype !== 'single' || Object.hasOwn(body, 'compat_info')
      || (body.chatid !== undefined && body.chatid !== '' && body.chatid !== from)
      || !id(reqId) || !id(body.msgid) || !id(from) || !textValue(text)
      || Buffer.byteLength(text, 'utf8') > MAX_TEXT_BYTES) return;
    if (!allowed.has(from)) {
      try { onIgnoredUser?.(from); } catch { report('status-handler-error'); }
      return;
    }
    if (run.pending.size >= MAX_STREAMS || !remember(body.msgid, reqId)) return;
    traffic('received');

    const message = Object.freeze({ id: body.msgid, from, text, chatType: 'single', chatId: from });
    const context = {
      run, connection: run.connection, state: 'opening', deadline: now() + STREAM_BUDGET_MS,
      frame: { headers: { req_id: reqId } }, streamId: `stream_${randomUUID()}`,
    };
    run.pending.add(context);
    receipts.set(message, context);
    // Keep the original callback request valid for slow model turns. Wait for
    // the ACK before dispatching so a rejected opening frame never starts work.
    send(context, '正在处理…', false).then(() => {
      if (!connected(context)) return;
      context.state = 'open';
      const remaining = context.deadline - now();
      if (remaining <= 0) { closeReceipt(context); return; }
      // Close abandoned outputs while WeCom still accepts their final update.
      context.expiry = schedule(() => {
        if (context.state !== 'open' || !connected(context)) return;
        if (now() >= context.deadline + (STREAM_WINDOW_MS - STREAM_BUDGET_MS)) { closeReceipt(context); return; }
        context.state = 'finishing';
        void send(context, '处理超时，请稍后重试。', true)
          .catch(() => { if (connected(context)) report('reply-error'); })
          .finally(() => closeReceipt(context));
      }, remaining);
      context.expiry?.unref?.();
      async function callbackFailure() {
        if (!connected(context) || context.state !== 'open') return;
        report('message-handler-error');
        await finish(context, '暂时无法处理，请稍后重试。').catch(() => {});
      }
      try { Promise.resolve(onMessage(message)).catch(callbackFailure); }
      catch { void callbackFailure(); }
    }, () => {
      if (connected(context)) { traffic('reply-open-error'); report('reply-open-error'); }
      closeReceipt(context);
    });
  }

  function start() {
    if (active) return active.started;
    const run = { handlers: [], pending: new Set() };
    active = run;
    run.started = Promise.resolve().then(async () => {
      if (active !== run) return;
      let client;
      try {
        client = await createClient({ botId, secret, logger: silentSdkLogger, wsOptions: { handshakeTimeout: 10_000 } });
      } catch {
        if (active === run) {
          status(run, 'error', 'sdk-unavailable');
          deactivate(run);
        }
        return;
      }
      if (active !== run) return;
      run.client = client;
      const listen = (event, handler) => {
        const guarded = (...args) => { if (active === run) handler(...args); };
        client.on(event, guarded);
        run.handlers.push([event, guarded]);
      };
      try {
        listen('connected', () => {
          // Opening the socket doesn't authenticate. Bound silent handshakes;
          // regular socket/credential failures are retried by the SDK instead.
          loseConnection(run);
          run.authWait = schedule(() => {
            status(run, 'error', 'connect-error');
            deactivate(run);
          }, 15_000);
          run.authWait?.unref?.();
        });
        listen('authenticated', () => {
          loseConnection(run);
          run.connection = new AbortController();
          status(run, 'connected');
        });
        listen('disconnected', () => loseConnection(run));
        listen('reconnecting', () => {
          loseConnection(run);
          // SDK v1.0.7 emits before it installs the retry timer. Publish
          // after that stack returns so stop() can clear the timer itself.
          queueMicrotask(() => { if (!run.connection) status(run, 'retrying'); });
        });
        listen('error', (sdkError) => {
          const code = sdkError?.code;
          if (code === 'WS_AUTH_FAILURE_EXHAUSTED' || code === 'WS_RECONNECT_EXHAUSTED') {
            loseConnection(run);
            status(run, 'error', code === 'WS_AUTH_FAILURE_EXHAUSTED' ? 'auth-error' : 'connect-error');
            deactivate(run);
          } else {
            queueMicrotask(() => status(run, 'error', 'connect-error'));
          }
        });
        // Expressly do not fight a replacement connection with a reconnect loop.
        listen('event.disconnected_event', () => {
          loseConnection(run);
          status(run, 'error', 'connection-replaced');
          deactivate(run);
        });
        listen('message.text', (frame) => receive(run, frame));
        client.connect();
      } catch {
        status(run, 'error', 'connect-error');
        deactivate(run);
      }
    });
    status(run, 'connecting');
    return run.started;
  }

  function stop() { if (active) deactivate(active); }

  async function reply(message, text) {
    const context = receipts.get(message);
    if (!context) throw error('unknown-message');
    await finish(context, replyText(text));
  }

  return { start, stop, reply };
}
