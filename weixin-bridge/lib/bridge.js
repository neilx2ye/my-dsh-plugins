import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export const RECORD_KEY = 'weixin-bridge/account';
const LOGIN_MS = 5 * 60_000;
const usable = (value) => typeof value === 'string' && value.length > 0;
const validGrant = (value) => value && ['token', 'botId', 'ownerId'].every((key) => usable(value[key]));

function statePath(dir, grant) {
  const hash = createHash('sha256').update(JSON.stringify([grant.botId, grant.ownerId])).digest('hex');
  return join(dir, `${hash}.json`);
}

async function loadState(path) {
  try {
    const saved = JSON.parse(await readFile(path, 'utf8'));
    return {
      cursor: typeof saved.cursor === 'string' ? saved.cursor : '',
      sessionId: usable(saved.sessionId) ? saved.sessionId : undefined,
      identitySessions: Array.isArray(saved.identitySessions) ? saved.identitySessions
        .filter((row) => usable(row?.identityId) && usable(row.sessionId)) : [],
    };
  } catch (error) {
    if (error?.code === 'ENOENT') return { cursor: '', sessionId: undefined, identitySessions: [] };
    throw error;
  }
}

async function saveState(path, state) {
  const temp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, JSON.stringify(state), { flag: 'wx', mode: 0o600 });
    await rename(temp, path);
  } finally {
    await rm(temp, { force: true });
  }
}

export class BridgeError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export class WeixinBridge {
  constructor({ credentials, dir, client, renderQr, handleMessage, protectedSessions, getIdentityService = () => undefined, pause = sleep }) {
    Object.assign(this, { credentials, dir, client, renderQr, handleMessage, protectedSessions, getIdentityService, pause });
    this.selectionPath = join(dir, 'identity-selection.json');
    this.identityId = '';
    this.identityRevision = 0;
    this.phase = 'loading';
    this.root = new AbortController();
    this.seen = new Set();
  }

  identities() {
    const service = this.getIdentityService();
    const entries = service?.listIdentities() ?? [];
    return entries.filter((item) => usable(item?.id) && typeof item.name === 'string')
      .map(({ id, name, role }) => ({ id, name, ...(typeof role === 'string' ? { role } : {}) }));
  }

  async selectIdentity(id) {
    if (this.root.signal.aborted || this.phase === 'loading' || this.selectionWrite) throw new BridgeError('busy');
    if (typeof id !== 'string' || id.length > 256 || (id !== '' && !this.identities().some((item) => item.id === id))) {
      throw new BridgeError('identity-unavailable', 400);
    }
    const write = (async () => {
      try {
        await mkdir(this.dir, { recursive: true, mode: 0o700 });
        await saveState(this.selectionPath, { identityId: id });
        if (this.identityId !== id) this.identityRevision++;
        this.identityId = id;
      } catch {
        throw new BridgeError('storage-error', 500);
      }
    })();
    this.selectionWrite = write;
    try { await write; } finally { this.selectionWrite = undefined; }
  }

  status() {
    const login = this.login;
    const identities = this.identities();
    return {
      identities,
      identityProvider: Boolean(this.getIdentityService()),
      identityId: this.identityId,
      identityUnavailable: this.identityId !== '' && !identities.some(({ id }) => id === this.identityId),
      phase: this.phase,
      linked: Boolean(this.grant),
      lastError: this.lastError,
      receivedAt: this.receivedAt,
      repliedAt: this.repliedAt,
      scanning: Boolean(login && this.phase !== 'binding'),
      ...(login?.image && !['binding', 'missing-owner'].includes(this.phase) ? { qrImage: login.image, expiresAt: login.expiresAt } : {}),
    };
  }

  async start() {
    try {
      try {
        const selection = JSON.parse(await readFile(this.selectionPath, 'utf8'));
        if (typeof selection?.identityId !== 'string' || selection.identityId.length > 256) throw new Error('Invalid identity selection');
        this.identityId = selection.identityId;
      } catch (error) {
        if (error?.code !== 'ENOENT') throw error;
      }
      const record = await this.credentials.readRecord(RECORD_KEY);
      this.root.signal.throwIfAborted();
      if (record?.kind === 'grant' && validGrant(record.payload)) {
        this.grant = record.payload;
        this.startPoll();
      } else {
        this.phase = 'unlinked';
      }
    } catch {
      if (!this.root.signal.aborted) {
        this.phase = 'error';
        this.lastError = 'storage-error';
      }
    }
  }

  beginLogin() {
    if (this.root.signal.aborted || this.phase === 'loading' || this.phase === 'binding' || this.phase === 'unlinking') throw new BridgeError('busy');
    if (this.poll) throw new BridgeError('already-linked');
    this.login?.controller.abort();
    const controller = new AbortController();
    const login = { controller, expiresAt: Date.now() + LOGIN_MS };
    this.login = login;
    this.phase = 'requesting-qr';
    this.lastError = undefined;
    login.task = this.runLogin(login);
  }

  cancelLogin() {
    if (!this.login || this.phase === 'binding') throw new BridgeError('busy');
    this.login.controller.abort();
    this.login = undefined;
    this.phase = this.grant ? 'session-expired' : 'unlinked';
    this.lastError = undefined;
  }

  submitCode(code) {
    if (this.phase !== 'need_verifycode' || !this.login) throw new BridgeError('code-not-requested');
    if (!/^\d{4,8}$/.test(code)) throw new BridgeError('invalid-code', 400);
    this.login.verifyCode = code;
    this.phase = 'verifying';
  }

  async runLogin(login) {
    const { controller, expiresAt } = login;
    const deadline = AbortSignal.timeout(Math.max(1, expiresAt - Date.now()));
    const signal = AbortSignal.any([this.root.signal, controller.signal, deadline]);
    const current = () => this.login === login && !this.root.signal.aborted && !controller.signal.aborted;
    try {
      const api = this.client();
      const qr = await api.getQrCode({ signal });
      const image = await this.renderQr(qr.url);
      signal.throwIfAborted();
      login.image = image;
      this.phase = 'wait';
      for (;;) {
        if (this.phase === 'need_verifycode' && !login.verifyCode) {
          await this.pause(250, undefined, { signal });
          continue;
        }
        const verifyCode = login.verifyCode;
        login.verifyCode = undefined;
        const result = await api.getQrStatus(qr.id, { signal, verifyCode });
        signal.throwIfAborted();
        if (result.timedOut) {
          if (verifyCode) {
            this.phase = 'need_verifycode';
            this.lastError = 'code-timeout';
          }
          await this.pause(750, undefined, { signal });
          continue;
        }
        this.lastError = undefined;
        if (result.status === 'confirmed') {
          if (!validGrant(result)) {
            this.phase = 'missing-owner';
            return;
          }
          const { token, botId, ownerId, baseUrl } = result;
          const grant = { token, botId, ownerId, ...(baseUrl ? { baseUrl } : {}) };
          this.phase = 'binding';
          this.client(grant); // Validate the returned base URL before storing it.
          await this.credentials.modifyRecord(RECORD_KEY, () => ({ kind: 'grant', payload: grant }));
          if (current()) {
            this.grant = grant;
            this.receivedAt = this.repliedAt = undefined;
            this.startPoll();
          }
          return;
        }
        this.phase = result.status;
        if (['expired', 'verify_code_blocked', 'binded_redirect'].includes(result.status)) return;
        await this.pause(750, undefined, { signal });
      }
    } catch {
      if (current()) {
        const saving = this.phase === 'binding';
        this.phase = deadline.aborted && !saving ? 'expired' : 'error';
        this.lastError = saving ? 'storage-error' : deadline.aborted ? undefined : 'login-error';
      }
    } finally {
      if (this.login === login) this.login = undefined;
    }
  }

  startPoll() {
    const controller = new AbortController();
    const poll = { controller, task: undefined };
    this.poll = poll;
    this.seen.clear();
    this.phase = 'connecting';
    poll.task = this.runPoll(this.grant, controller.signal).finally(() => {
      if (this.poll === poll) this.poll = undefined;
    });
  }

  async runPoll(grant, localSignal) {
    const signal = AbortSignal.any([this.root.signal, localSignal]);
    const path = statePath(this.dir, grant);
    const save = (state) => saveState(path, state);
    let api;
    let state;
    try {
      api = this.client(grant);
      await mkdir(this.dir, { recursive: true, mode: 0o700 });
      state = await loadState(path);
      signal.throwIfAborted();
      if (state.sessionId) this.protectedSessions.add(state.sessionId);
      for (const { sessionId } of state.identitySessions) this.protectedSessions.add(sessionId);
    } catch {
      if (!signal.aborted) {
        this.phase = 'error';
        this.lastError = 'storage-error';
      }
      return;
    }
    let backoff = 1_000;
    while (!signal.aborted) {
      try {
        const before = Date.now();
        const { cursor, messages, timedOut } = await api.getUpdates(state.cursor, { signal });
        signal.throwIfAborted();
        if (timedOut) continue; // A client timeout alone does not prove the token worked.
        this.phase = 'connected';
        if (this.lastError === 'poll-error') this.lastError = undefined;
        backoff = 1_000;
        for (const message of messages) {
          signal.throwIfAborted();
          if (message.from !== grant.ownerId || this.seen.has(message.id)) continue;
          this.remember(message.id);
          this.receivedAt = new Date().toISOString();
          try {
            const identityId = this.identityId;
            const revision = this.identityRevision;
            let binding = state;
            let text;
            const identityService = identityId === '' ? undefined : this.getIdentityService();
            const identityIsAvailable = () => identityId === '' || this.identities().some(({ id }) => id === identityId);
            const missingIdentity = !identityIsAvailable();
            const replyIsCurrent = () => revision === this.identityRevision && (missingIdentity || identityIsAvailable());
            if (missingIdentity) {
              // Never run a message addressed to a deleted/disabled identity as the default agent.
              text = '微信 Bot 绑定的智能体身份已不可用。请到 DSH 的「设置 → 微信 Bot」重新选择。';
            } else {
              if (identityId !== '') {
                binding = state.identitySessions.find((row) => row.identityId === identityId);
                if (!binding) {
                  binding = { identityId };
                  state.identitySessions.push(binding);
                }
              }
              text = await this.handleMessage(message, binding, () => save(state), signal, identityService);
            }
            signal.throwIfAborted();
            if (!replyIsCurrent()) continue;
            if (text) {
              const chars = Array.from(text);
              let start = 0;
              for (; start < chars.length && replyIsCurrent(); start += 1200) {
                const part = chars.slice(start, start + 1200).join('');
                if (part.trim()) await api.sendText({ to: message.from, text: part, contextToken: message.contextToken, signal });
              }
              if (start >= chars.length && replyIsCurrent()) this.repliedAt = new Date().toISOString();
            }
            this.lastError = undefined;
          } catch (error) {
            if (signal.aborted || error?.code === 'ILINK_SESSION_EXPIRED') throw error;
            this.lastError = 'reply-error';
          }
        }
        if (typeof cursor === 'string' && cursor !== state.cursor) {
          await save({ ...state, cursor });
          state.cursor = cursor;
        }
        // A server that repeatedly returns immediately must not create a busy loop.
        if (Date.now() - before < 300) await this.pause(300, undefined, { signal });
      } catch (error) {
        if (signal.aborted) return;
        if (error?.code === 'ILINK_SESSION_EXPIRED') {
          this.phase = 'session-expired';
          return;
        }
        this.phase = 'retrying';
        this.lastError = 'poll-error';
        await this.pause(backoff, undefined, { signal }).catch(() => undefined);
        backoff = Math.min(backoff * 2, 30_000);
      }
    }
  }

  remember(id) {
    this.seen.add(id);
    if (this.seen.size > 2048) this.seen.delete(this.seen.values().next().value);
  }

  async unlink() {
    if (this.root.signal.aborted || ['loading', 'binding', 'unlinking'].includes(this.phase)) throw new BridgeError('busy');
    this.phase = 'unlinking';
    const login = this.login;
    this.login = undefined;
    login?.controller.abort();
    const poll = this.poll;
    poll?.controller.abort();
    try {
      await poll?.task;
      await this.credentials.deleteRecord(RECORD_KEY);
      this.grant = undefined;
      this.phase = 'unlinked';
      this.lastError = undefined;
      this.receivedAt = this.repliedAt = undefined;
    } catch {
      this.phase = 'error';
      this.lastError = 'storage-error';
      throw new BridgeError('storage-error', 500);
    }
  }

  stop() {
    this.root.abort();
    return Promise.allSettled([this.poll?.task, this.login?.task, this.selectionWrite]);
  }
}
