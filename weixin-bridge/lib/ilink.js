import { randomBytes, randomUUID } from 'node:crypto';

// Wire reference: Tencent's published @tencent-weixin/openclaw-weixin 2.4.10
// (src/auth/login-qr.ts, src/api/{api,types}.ts and src/messaging/send.ts).
const DEFAULT_ORIGIN = 'https://ilinkai.weixin.qq.com';
const CHANNEL_VERSION = '2.4.10';
const CLIENT_VERSION = String((2 << 16) | (4 << 8) | 10);
const POLL_TIMEOUT = 35_000;
const QR_STATUS = new Set(['wait', 'scaned', 'confirmed', 'expired', 'scaned_but_redirect',
  'need_verifycode', 'verify_code_blocked', 'binded_redirect']);

function origin(value) {
  // Accept only HTTPS iLink API origins, not arbitrary hosts, URLs with paths,
  // credentials, or addresses. HTTP redirects are independently disallowed.
  if (typeof value !== 'string' ||
      !/^https:\/\/ilinkai(?:-[a-z0-9]+)*\.weixin\.qq\.com\/?$/i.test(value)) {
    throw new ILinkError('ILINK_INVALID_URL', 'Invalid Weixin iLink API origin');
  }
  return new URL(value).origin;
}

function qrUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        (url.hostname === 'weixin.qq.com' || url.hostname.endsWith('.weixin.qq.com'))) {
      return url.href;
    }
  } catch {
    // Do not carry the invalid input in the error or as its cause.
  }
  throw new ILinkError('ILINK_INVALID_URL', 'Invalid Weixin pairing URL');
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function validToken(value) {
  return hasText(value) && /^[\x21-\x7e]+$/.test(value);
}

export class ILinkError extends Error {
  constructor(code, message, httpStatus) {
    super(message);
    this.name = 'ILinkError';
    this.code = code;
    if (httpStatus !== undefined) this.httpStatus = httpStatus;
  }
}

function badResponse() {
  return new ILinkError('ILINK_PROTOCOL', 'Invalid Weixin iLink response');
}

function checkResult(data) {
  const { ret, errcode } = data;
  if (ret === -14 || errcode === -14) {
    throw new ILinkError('ILINK_SESSION_EXPIRED', 'Weixin iLink session has expired');
  }
  if ((ret !== undefined && ret !== 0) || (errcode !== undefined && errcode !== 0)) {
    // Do not include provider-controlled errmsg/response content in exceptions.
    throw new ILinkError('ILINK_REJECTED', 'Weixin iLink rejected the request');
  }
}

function normalize(message) {
  if (message?.message_type !== 1 || message.message_state === 1 || message.group_id ||
      message.delete_time_ms > 0 || !hasText(message.from_user_id) ||
      !hasText(message.context_token) || !Array.isArray(message.item_list)) return;
  const text = message.item_list.flatMap(item =>
    item?.type === 1 && hasText(item.text_item?.text) ? [item.text_item.text] : []
  ).join('\n');
  // Never traverse ref_msg: a quote is not a new command, and may contain media
  // URLs, spoofed text or recursive references.
  const id = hasText(message.message_id) ? message.message_id
    : Number.isSafeInteger(message.message_id) ? String(message.message_id)
      : hasText(message.client_id) ? message.client_id : undefined;
  if (id && text) return { id, from: message.from_user_id, text, contextToken: message.context_token };
}

export class ILinkClient {
  #fetch;
  #baseUrl;
  #token;
  #qrRedirects = new Map();
  #pollTimeout = POLL_TIMEOUT;

  constructor({ fetch = globalThis.fetch, baseUrl = DEFAULT_ORIGIN, token } = {}) {
    if (typeof fetch !== 'function') throw new TypeError('A fetch function is required');
    if (token !== undefined && !validToken(token)) {
      throw new ILinkError('ILINK_AUTH_REQUIRED', 'Invalid Weixin iLink bot token');
    }
    this.#fetch = fetch;
    this.#baseUrl = origin(baseUrl);
    this.#token = token;
  }

  async #request(endpoint, { base = this.#baseUrl, body, signal, auth = false, timeout = 15_000 } = {}) {
    const headers = { 'iLink-App-Id': 'bot', 'iLink-App-ClientVersion': CLIENT_VERSION };
    if (body !== undefined) Object.assign(headers, {
      'Content-Type': 'application/json',
      AuthorizationType: 'ilink_bot_token',
      'X-WECHAT-UIN': Buffer.from(String(randomBytes(4).readUInt32BE(0))).toString('base64'),
    });
    if (auth) {
      if (!this.#token) throw new ILinkError('ILINK_AUTH_REQUIRED', 'Weixin iLink bot token is required');
      headers.Authorization = `Bearer ${this.#token}`;
    }
    const deadline = AbortSignal.timeout(timeout);
    const combined = signal ? AbortSignal.any([signal, deadline]) : deadline;
    const throwIfCancelled = () => {
      if (signal?.aborted) throw Object.assign(new Error('Weixin iLink request was cancelled'), { name: 'AbortError' });
      if (deadline.aborted) throw new ILinkError('ILINK_TIMEOUT', 'Weixin iLink request timed out');
    };
    const networkError = () => new ILinkError('ILINK_NETWORK', 'Weixin iLink network request failed');
    throwIfCancelled();
    let response;
    try {
      response = await this.#fetch(new URL(`ilink/bot/${endpoint}`, `${base}/`).href, {
        method: body === undefined ? 'GET' : 'POST',
        headers,
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal: combined,
        cache: 'no-store',
        redirect: 'error',
      });
    } catch {
      throwIfCancelled();
      throw networkError();
    }
    throwIfCancelled();
    const status = Number.isInteger(response?.status) ? response.status : undefined;
    if (!response?.ok || (status !== undefined && (status < 200 || status >= 300))) {
      if (auth && status === 401) {
        throw new ILinkError('ILINK_SESSION_EXPIRED', 'Weixin iLink authentication failed', status);
      }
      throw new ILinkError('ILINK_HTTP', 'Weixin iLink HTTP request failed', status);
    }
    let raw;
    try {
      raw = await response.text();
    } catch {
      throwIfCancelled();
      throw networkError();
    }
    throwIfCancelled();
    let data;
    try {
      data = JSON.parse(raw, (key, value, context) =>
        key === 'message_id' && typeof value === 'number' && /^\d+$/.test(context?.source ?? '')
          ? context.source : value
      );
    } catch {
      throw badResponse();
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) throw badResponse();
    checkResult(data);
    return data;
  }

  async getQrCode({ signal } = {}) {
    // Pairing uses the fixed iLink origin (not a previously paired bot's region).
    const response = await this.#request('get_bot_qrcode?bot_type=3', {
      base: DEFAULT_ORIGIN, body: { local_token_list: [] }, signal, timeout: 60_000,
    });
    if (!hasText(response.qrcode) || !hasText(response.qrcode_img_content)) throw badResponse();
    this.#qrRedirects.delete(response.qrcode);
    return { id: response.qrcode, url: qrUrl(response.qrcode_img_content) };
  }

  // Additional documented statuses: need_verifycode (submit phone-displayed PIN in
  // the next call), verify_code_blocked (restart pairing), binded_redirect (already
  // bound; no new credentials). IDC redirects normalize to scaned and are remembered
  // on this client for the same QR id. Pairing never sends a bot Bearer token.
  async getQrStatus(id, { signal, verifyCode } = {}) {
    if (!hasText(id) || id.length > 4096) throw new TypeError('Invalid Weixin QR id');
    const query = new URLSearchParams({ qrcode: id });
    if (verifyCode !== undefined) {
      if (typeof verifyCode !== 'string' || !/^\d{1,16}$/.test(verifyCode)) {
        throw new TypeError('Invalid Weixin verification code');
      }
      query.set('verify_code', verifyCode);
    }
    const previousBase = this.#qrRedirects.get(id);
    let response;
    try {
      response = await this.#request(`get_qrcode_status?${query}`, {
        base: previousBase ?? DEFAULT_ORIGIN, signal, timeout: POLL_TIMEOUT,
      });
    } catch (error) {
      if (error.code === 'ILINK_TIMEOUT' || [408, 504, 524].includes(error.httpStatus)) return { status: 'wait', timedOut: true };
      throw error;
    }
    const { status } = response;
    if (!QR_STATUS.has(status)) throw badResponse();
    if (status === 'scaned_but_redirect') {
      if (hasText(response.redirect_host)) {
        const redirect = origin(`https://${response.redirect_host}`);
        this.#qrRedirects.delete(id);
        // Limit ephemeral redirect state even if the client abandons old codes.
        if (this.#qrRedirects.size >= 16) this.#qrRedirects.delete(this.#qrRedirects.keys().next().value);
        this.#qrRedirects.set(id, redirect);
      }
      return { status: 'scaned' };
    }
    if (['confirmed', 'expired', 'verify_code_blocked', 'binded_redirect'].includes(status)) this.#qrRedirects.delete(id);
    if (status !== 'confirmed') return { status };
    const { bot_token: token, ilink_bot_id: botId, ilink_user_id: ownerId, baseurl } = response;
    if (!validToken(token) || !hasText(botId)) throw badResponse();
    const baseUrl = baseurl === undefined || baseurl === '' ? previousBase ?? DEFAULT_ORIGIN : origin(baseurl);
    return { status, token, baseUrl, botId, ...(hasText(ownerId) ? { ownerId } : {}) };
  }

  async getUpdates(cursor = '', { signal } = {}) {
    if (typeof cursor !== 'string') throw new TypeError('Invalid Weixin updates cursor');
    let data;
    try {
      data = await this.#request('getupdates', {
        signal, auth: true, timeout: this.#pollTimeout + 5_000,
        body: { get_updates_buf: cursor, base_info: { channel_version: CHANNEL_VERSION, bot_agent: 'DSH/0.1.0' } },
      });
    } catch (error) {
      if (error.code === 'ILINK_TIMEOUT') return { cursor, messages: [], timedOut: true };
      throw error;
    }
    const { get_updates_buf: next, msgs, longpolling_timeout_ms: suggestedTimeout } = data;
    if ((next !== undefined && typeof next !== 'string') || (msgs !== undefined && !Array.isArray(msgs))) throw badResponse();
    if (Number.isFinite(suggestedTimeout) && suggestedTimeout > 0) {
      this.#pollTimeout = Math.max(5_000, Math.min(120_000, suggestedTimeout));
    }
    return { cursor: next ?? cursor, messages: (msgs ?? []).flatMap(msg => {
      const message = normalize(msg);
      return message ? [message] : [];
    }) };
  }

  async sendText({ to, text, contextToken, signal } = {}) {
    if (!hasText(to) || !hasText(text) || !hasText(contextToken)) throw new TypeError('Invalid Weixin iLink text reply');
    await this.#request('sendmessage', {
      auth: true, signal,
      body: {
        msg: {
          from_user_id: '', to_user_id: to, client_id: `dsh-${randomUUID()}`,
          message_type: 2, message_state: 2, context_token: contextToken,
          item_list: [{ type: 1, text_item: { text } }],
        },
        base_info: { channel_version: CHANNEL_VERSION, bot_agent: 'DSH/0.1.0' },
      },
    });
  }
}
