import { realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { BridgeError, WecomBridge } from './lib/bridge.js';
import { createInputGate, createSessionHandler } from './lib/session.js';
import { createTransport } from './lib/transport.js';

export const inject = ['sessionController', 'credentials', 'tools', 'connection', 'profileContext'];
const json = (data, status = 200) => Response.json(data, {
  status, headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
});

export function apply(ctx) {
  let profile = ctx.profileContext.dir;
  try { profile = realpathSync(profile); } catch { /* Fall back to profile path. */ }
  const dir = join(profile, 'wecom-bridge');
  const defaultHome = join(dir, 'home');
  const protectedSessions = new Set();
  const requests = new Map();
  const getIdentityService = () => ctx.get('personalAgentChannels');
  const isProtected = (session) => {
    const cwd = session?.header?.cwd;
    return protectedSessions.has(session?.id) || cwd === defaultHome ||
      (typeof cwd === 'string' && cwd.startsWith(`${defaultHome}${sep}`)) ||
      getIdentityService()?.channelForCwd?.(cwd) === 'wecom';
  };
  const bridge = new WecomBridge({
    credentials: ctx.credentials, createTransport, getIdentityService,
    handleMessage: createSessionHandler(ctx, dir, protectedSessions, { requests }),
  });
  ctx.effect(() => {
    const unguard = ctx.tools.guard(({ agent }) => isProtected(agent?.session)
      ? '企微机器人的专用会话只允许聊天，不执行工具。' : undefined);
    const ungate = ctx.on('agent/pre-step', createInputGate(isProtected, requests));
    void bridge.start();
    return async () => { await bridge.stop(); ungate(); unguard(); };
  }, 'wecom-bridge: connection and session guards');

  function route(action, method, handle) {
    // The framework registers Fetch routes on the owner surface, not the visitor surface.
    ctx.effect(() => ctx.connection.fetch.register({
      path: `/api/wecom-bridge/${action}`,
      methods: [method],
      requestBody: 'buffered',
      async fetch(request) {
        if (method !== 'GET' && (request.headers.get('x-dsh-wecom') !== '1' || request.headers.get('sec-fetch-site') === 'cross-site')) {
          return json({ code: 'forbidden' }, 403);
        }
        try {
          await handle(request);
          return json(bridge.status());
        } catch (error) {
          return error instanceof BridgeError ? json({ code: error.code }, error.status) : json({ code: 'operation-error' }, 500);
        }
      },
    }), `wecom-bridge: ${action} route`);
  }

  async function readBody(request) {
    const raw = await request.text();
    if (raw.length > 160_000) throw new BridgeError('invalid-config', 400);
    try { return JSON.parse(raw); } catch { throw new BridgeError('invalid-config', 400); }
  }
  route('state', 'GET', () => {});
  route('save', 'POST', async (request) => bridge.save(await readBody(request)));
  route('unlink', 'POST', async (request) => bridge.unlink((await readBody(request))?.revision));
}
