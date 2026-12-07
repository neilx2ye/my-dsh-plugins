import assert from 'node:assert/strict';
import test from 'node:test';
import { ILinkClient } from '../lib/ilink.js';

const DEFAULT = 'https://ilinkai.weixin.qq.com';
const REGIONAL = 'https://ilinkai-sz.weixin.qq.com';
const TOKEN = 'test-bot-token';

function mocked(responses, options) {
  const calls = [];
  const client = new ILinkClient({ ...options, fetch: async (url, init) => {
    calls.push({ url: new URL(url), ...init, body: init.body ? JSON.parse(init.body) : undefined });
    assert.ok(responses.length, 'unexpected fetch');
    const next = responses.shift();
    return next instanceof Response ? next : Response.json(next);
  } });
  return { client, calls };
}

test('pairs with v2.4.10 HTTP requests without disclosing existing credentials', async () => {
  const id = 'qr? a&注';
  const url = `${DEFAULT}/ilink/q/test-secret`;
  const { client, calls } = mocked([
    { qrcode: id, qrcode_img_content: url }, { status: 'wait' }, { status: 'need_verifycode' },
    { status: 'scaned_but_redirect', redirect_host: 'ilinkai-sz.weixin.qq.com' },
    { status: 'confirmed', bot_token: 'fresh-token', ilink_bot_id: 'bot', ilink_user_id: 'owner' },
  ], { baseUrl: REGIONAL, token: TOKEN });
  assert.deepEqual(await client.getQrCode(), { id, url });
  assert.deepEqual(await client.getQrStatus(id), { status: 'wait' });
  assert.deepEqual(await client.getQrStatus(id), { status: 'need_verifycode' });
  assert.deepEqual(await client.getQrStatus(id, { verifyCode: '012345' }), { status: 'scaned' });
  assert.deepEqual(await client.getQrStatus(id), {
    status: 'confirmed', token: 'fresh-token', baseUrl: REGIONAL, botId: 'bot', ownerId: 'owner',
  });
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].url.href, `${DEFAULT}/ilink/bot/get_bot_qrcode?bot_type=3`);
  assert.deepEqual(calls[0].body, { local_token_list: [] });
  assert.equal(calls[0].headers.AuthorizationType, 'ilink_bot_token');
  for (const call of calls.slice(1)) {
    assert.equal(call.method, 'GET');
    assert.equal(call.url.pathname, '/ilink/bot/get_qrcode_status');
    assert.equal(call.url.searchParams.get('qrcode'), id);
    assert.equal(call.headers.AuthorizationType, undefined);
  }
  assert.equal(calls[3].url.searchParams.get('verify_code'), '012345');
  assert.equal(calls[4].url.origin, REGIONAL);
  for (const call of calls) {
    assert.equal(call.headers.Authorization, undefined);
    assert.equal(call.headers['iLink-App-Id'], 'bot');
    assert.equal(call.headers['iLink-App-ClientVersion'], '132106');
    assert.equal(call.redirect, 'error');
  }
});

test('returns distinct non-success pairing states and rejects malformed/unknown status', async () => {
  const { client } = mocked([
    new Response(null, { status: 524 }), { status: 'expired' }, { status: 'verify_code_blocked' },
    { status: 'binded_redirect' }, { status: 'unknown-secret' }, { status: 'confirmed', bot_token: TOKEN },
  ]);
  await assert.rejects(client.getQrStatus('id', { verifyCode: 'pin-secret' }), /^TypeError: Invalid Weixin verification code$/);
  assert.deepEqual(await client.getQrStatus('id'), { status: 'wait', timedOut: true });
  for (const status of ['expired', 'verify_code_blocked', 'binded_redirect']) {
    assert.deepEqual(await client.getQrStatus('id'), { status });
  }
  for (let i = 0; i < 2; i++) {
    await assert.rejects(client.getQrStatus('id'), { code: 'ILINK_PROTOCOL', message: 'Invalid Weixin iLink response' });
  }
});

test('compromised origins, redirect hosts and pairing URLs are rejected without disclosing values', async () => {
  for (const baseUrl of ['http://ilinkai.weixin.qq.com', 'http://127.0.0.1', 'https://[::1]',
    `${DEFAULT}.example.com`, `${DEFAULT}:8844`, `${DEFAULT}/fake`, `${DEFAULT}/?q=private`,
    'https://foo@ilinkai.weixin.qq.com', `${DEFAULT}/#fragment`, 'https://weixin.qq.com']) {
    assert.throws(() => new ILinkClient({ baseUrl, token: TOKEN }), { code: 'ILINK_INVALID_URL' });
  }
  const { client, calls } = mocked([
    { status: 'scaned_but_redirect', redirect_host: '169.254.169.254/latest/key-secret' },
    { status: 'confirmed', bot_token: TOKEN, ilink_bot_id: 'bot', baseurl: 'https://phishing.example/token-secret' },
    { qrcode: 'id', qrcode_img_content: 'javascript:alert(private_secret)' },
    { qrcode: 'id', qrcode_img_content: 'https://weixin.qq.com.example.com/pair-secret' },
    new Response(null, { status: 307, headers: { Location: 'https://phishing.example/auth' } }),
  ], { token: TOKEN });
  for (const request of [() => client.getQrStatus('id'), () => client.getQrStatus('id'),
    () => client.getQrCode(), () => client.getQrCode()]) {
    await assert.rejects(request, error => error.code === 'ILINK_INVALID_URL' && !/secret/.test(error.message));
  }
  await assert.rejects(client.getUpdates(), { code: 'ILINK_HTTP', httpStatus: 307 });
  assert.ok(calls.every(call => call.url.origin === DEFAULT && call.redirect === 'error'));
});

test('polls with bot authentication and lossless IDs; only current direct user text is accepted', async () => {
  const input = { message_type: 1, message_state: 2, message_id: 7, from_user_id: 'owner', context_token: 'reply-context',
    item_list: [{ type: 1, text_item: { text: '你好' }, ref_msg: { title: 'not a command', message_item: { type: 2 } } },
      { type: 1, text_item: { text: '{"message_id":42}' } }, { type: 2, text_item: { text: 'not a text item' } }] };
  const msgs = [input, { ...input, message_type: 2 }, { ...input, message_state: 1 }, { ...input, group_id: 'group' },
    { ...input, delete_time_ms: 1 }, { ...input, context_token: '' }, null,
    { ...input, item_list: [{ type: 1, text_item: { text: '   ' }, ref_msg: { title: 'ignore this' } }] }];
  const raw = JSON.stringify({ ret: 0, get_updates_buf: 'cursor2', msgs })
    .replace('"message_id":7', '"message_id":18446744073709551615');
  const { client, calls } = mocked([new Response(raw), {}, { get_updates_buf: '' }], { token: TOKEN, baseUrl: REGIONAL });
  assert.deepEqual(await client.getUpdates('cursor1'), {
    cursor: 'cursor2', messages: [{ id: '18446744073709551615', from: 'owner', text: '你好\n{"message_id":42}', contextToken: 'reply-context' }],
  });
  assert.deepEqual(await client.getUpdates('cursor2'), { cursor: 'cursor2', messages: [] });
  assert.deepEqual(await client.getUpdates('cursor2'), { cursor: '', messages: [] });
  assert.equal(calls[0].url.href, `${REGIONAL}/ilink/bot/getupdates`);
  assert.equal(calls[0].method, 'POST');
  assert.equal(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
  assert.equal(calls[0].headers.AuthorizationType, 'ilink_bot_token');
  const uin = Buffer.from(calls[0].headers['X-WECHAT-UIN'], 'base64').toString();
  assert.match(uin, /^\d+$/);
  assert.ok(Number(uin) <= 0xffffffff);
  assert.deepEqual(calls[0].body, { get_updates_buf: 'cursor1', base_info: { channel_version: '2.4.10', bot_agent: 'DSH/0.1.0' } });
});

test('sends context-bound bot replies with unique client IDs and no implicit retry', async () => {
  const { client, calls } = mocked([{ ret: 0, message_id: '42' }, { ret: 17, errmsg: 'private body' }], { token: TOKEN });
  const params = { to: 'owner', text: '回复', contextToken: 'specific-inbound-token' };
  await assert.rejects(client.sendText({ ...params, contextToken: '' }), { name: 'TypeError' });
  await client.sendText(params);
  await assert.rejects(client.sendText(params), { code: 'ILINK_REJECTED', message: 'Weixin iLink rejected the request' });
  assert.equal(calls.length, 2);
  const { client_id, ...msg } = calls[0].body.msg;
  assert.match(client_id, /^dsh-[\da-f-]{36}$/);
  assert.notEqual(calls[1].body.msg.client_id, client_id);
  assert.equal(calls[0].url.href, `${DEFAULT}/ilink/bot/sendmessage`);
  assert.equal(calls[0].headers.Authorization, `Bearer ${TOKEN}`);
  assert.deepEqual(msg, { from_user_id: '', to_user_id: 'owner', message_type: 2, message_state: 2,
    context_token: 'specific-inbound-token', item_list: [{ type: 1, text_item: { text: '回复' } }] });
});

test('distinguishes auth expiry and redacts provider and transport error details', async () => {
  const offline = new ILinkClient({ fetch: async () => assert.fail('must not send unauthenticated request') });
  await assert.rejects(offline.getUpdates(), { code: 'ILINK_AUTH_REQUIRED' });
  assert.throws(() => new ILinkClient({ token: 'private\ninjected' }), { code: 'ILINK_AUTH_REQUIRED' });
  const { client } = mocked([
    { errcode: -14, errmsg: 'provider token-secret' }, { ret: -14 }, new Response('secret-token', { status: 401 }),
    new Response('not-json private-token'), { msgs: {} },
  ], { token: TOKEN });
  for (let i = 0; i < 3; i++) await assert.rejects(client.getUpdates(), { code: 'ILINK_SESSION_EXPIRED' });
  for (let i = 0; i < 2; i++) await assert.rejects(client.getUpdates(), { code: 'ILINK_PROTOCOL', message: 'Invalid Weixin iLink response' });
  const broken = new ILinkClient({ fetch: async (url) => { throw new Error(`network error with ${url}`); } });
  await assert.rejects(broken.getQrStatus('private-id'), error =>
    error.code === 'ILINK_NETWORK' && !JSON.stringify(error).includes('private-id') && !error.cause);
});

test('caller cancellation aborts in-flight polling and never leaks the cancellation reason', async () => {
  const controller = new AbortController();
  let calls = 0;
  const client = new ILinkClient({ token: TOKEN, fetch: (_url, { signal }) => {
    ++calls;
    return new Promise((_resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
  } });
  const polling = client.getUpdates('', { signal: controller.signal });
  controller.abort(new Error('private reason'));
  for (const result of [polling, client.getQrStatus('id', { signal: controller.signal })]) {
    await assert.rejects(result, { name: 'AbortError', message: 'Weixin iLink request was cancelled' });
  }
  assert.equal(calls, 1);
});
