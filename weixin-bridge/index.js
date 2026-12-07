import { join } from 'node:path';
import QRCode from 'qrcode';
import { BridgeError, WeixinBridge } from './lib/bridge.js';
import { ILinkClient } from './lib/ilink.js';
import { createSessionHandler } from './lib/session.js';

export const inject = ['sessionController', 'credentials', 'tools', 'connection', 'profileContext'];

const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const json = (data, status = 200) => Response.json(data, { status, headers });

export function apply(ctx) {
  const dir = join(ctx.profileContext.dir, 'weixin-bridge');
  const protectedSessions = new Set();
  const bridge = new WeixinBridge({
    credentials: ctx.credentials,
    dir,
    protectedSessions,
    client: (options) => new ILinkClient(options),
    renderQr: (url) => QRCode.toDataURL(url, { width: 280, margin: 4, errorCorrectionLevel: 'M' }),
    handleMessage: createSessionHandler(ctx, join(dir, 'home'), protectedSessions),
    getIdentityService: () => ctx.get('personalAgentChannels'),
  });
  ctx.effect(() => {
    const removeGuard = ctx.tools.guard(({ agent }) => protectedSessions.has(agent?.session?.id)
      ? '微信 Bot 会话仅支持聊天，不执行工具。' : undefined);
    void bridge.start();
    // Keep the guard installed until the in-flight bridge work has stopped.
    return async () => {
      await bridge.stop();
      removeGuard();
    };
  }, 'weixin-bridge: connection and tool guard');

  function register(suffix, method, operation) {
    ctx.effect(() => ctx.connection.fetch.register({
      path: `/api/weixin-bridge/${suffix}`,
      methods: [method],
      requestBody: 'buffered',
      async fetch(request) {
        // Route uses Harness's default owner-only access. Non-simple header also
        // prevents a third-party page from submitting a mutation via form POST.
        if (method !== 'GET' && (request.headers.get('x-dsh-weixin') !== '1'
          || request.headers.get('sec-fetch-site') === 'cross-site')) return json({ code: 'forbidden' }, 403);
        try {
          await operation(request);
          return json(bridge.status());
        } catch (error) {
          return error instanceof BridgeError
            ? json({ code: error.code }, error.status)
            : json({ code: 'operation-error' }, 500);
        }
      },
    }), `weixin-bridge: ${suffix}`);
  }

  register('state', 'GET', () => {});
  register('login', 'POST', () => bridge.beginLogin());
  register('cancel', 'POST', () => bridge.cancelLogin());
  register('code', 'POST', async (request) => {
    const raw = await request.text();
    if (raw.length > 128) throw new BridgeError('invalid-code', 400);
    let body;
    try { body = JSON.parse(raw); } catch { throw new BridgeError('invalid-code', 400); }
    if (typeof body?.code !== 'string') throw new BridgeError('invalid-code', 400);
    bridge.submitCode(body.code);
  });
  register('identity', 'POST', async (request) => {
    const raw = await request.text();
    if (raw.length > 2048) throw new BridgeError('identity-unavailable', 400);
    let body;
    try { body = JSON.parse(raw); } catch { throw new BridgeError('identity-unavailable', 400); }
    await bridge.selectIdentity(body?.identityId);
  });
  register('unlink', 'POST', () => bridge.unlink());
}
