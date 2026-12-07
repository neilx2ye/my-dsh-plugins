import { randomUUID } from 'node:crypto';

export const RECORD_KEY = 'wecom-bridge/account';
const PHASES = new Set(['connecting', 'connected', 'retrying', 'error']);
const CONNECTION_ERRORS = new Set(['connect-error', 'auth-error', 'sdk-unavailable', 'connection-replaced']);
const MAX_USERS = 100;
const MAX_INPUT = 16_000;
const asciiToken = (value, max) => typeof value === 'string' && value.length > 0 && value.length <= max && /^[\x21-\x7e]+$/.test(value);
const validUser = (value) => typeof value === 'string' && value.length > 0 && value.length <= 512 && !/[\s\p{Cc}\p{Cf}]/u.test(value);
const IGNORED_USER_TTL = 5 * 60_000;

export class BridgeError extends Error {
  constructor(code, status = 409) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

function validateConfig(draft, previous) {
  if (!draft || typeof draft !== 'object' || Array.isArray(draft) || !asciiToken(draft.botId, 256) ||
    !Array.isArray(draft.allowedUsers) || draft.allowedUsers.length > MAX_USERS || !draft.allowedUsers.every(validUser) ||
    typeof draft.identityId !== 'string' || draft.identityId.length > 256 ||
    (draft.secret !== undefined && typeof draft.secret !== 'string')) {
    throw new BridgeError('invalid-config', 400);
  }
  const secret = draft.secret || (draft.botId === previous?.botId ? previous.secret : '');
  if (!secret) throw new BridgeError('missing-secret', 400);
  if (!asciiToken(secret, 1024)) throw new BridgeError('invalid-config', 400);
  return { botId: draft.botId, secret, allowedUsers: [...new Set(draft.allowedUsers)], identityId: draft.identityId };
}

export class WecomBridge {
  constructor({ credentials, createTransport, handleMessage, getIdentityService = () => undefined, maxPerUser = 3, maxPending = 20 }) {
    Object.assign(this, { credentials, createTransport, handleMessage, getIdentityService, maxPerUser, maxPending });
    this.phase = 'loading';
    this.revision = randomUUID();
    this.lifetime = new AbortController();
    this.seen = new Set();
  }

  provider() {
    const service = this.getIdentityService();
    return service?.supportsChannel?.('wecom') ? service : undefined;
  }

  identities(service = this.provider()) {
    return (service?.listIdentities() ?? []).map(({ id, name, role }) => ({ id, name, role }));
  }

  status() {
    const provider = this.provider();
    const identities = this.identities(provider);
    const identityId = this.config?.identityId ?? '';
    if (this.ignored && Date.now() >= this.ignored.until) this.ignored = undefined;
    return {
      ignoredUserId: this.ignored?.id,
      revision: this.revision,
      phase: this.phase,
      linked: Boolean(this.config),
      botId: this.config?.botId ?? '',
      allowedUsers: this.config ? [...this.config.allowedUsers] : [],
      identityId,
      identityProvider: Boolean(provider),
      identityUnavailable: identityId !== '' && !identities.some(({ id }) => id === identityId),
      identities,
      lastError: this.lastError,
      receivedAt: this.receivedAt,
      repliedAt: this.repliedAt,
    };
  }

  async start() {
    try {
      const record = await this.credentials.readRecord(RECORD_KEY);
      if (this.lifetime.signal.aborted) return;
      if (!record) { this.phase = 'unlinked'; return; }
      if (record.kind !== 'grant') throw new Error('Invalid saved credential record');
      this.config = validateConfig(record.payload);
      if (asciiToken(record.payload.revision, 64)) this.revision = record.payload.revision;
      await this.connect(this.config);
    } catch {
      if (!this.lifetime.signal.aborted) { this.phase = 'error'; this.lastError = 'storage-error'; }
    }
  }

  async save(draft) {
    return this.mutate(async () => {
      this.requireRevision(draft?.revision);
      const next = validateConfig(draft, this.config);
      if (this.config && this.config.botId !== next.botId && (next.allowedUsers.length || next.identityId)) {
        throw new BridgeError('bot-change-reset', 400);
      }
      if (next.identityId && !this.identities().some(({ id }) => id === next.identityId)) throw new BridgeError('identity-unavailable', 400);
      const revision = randomUUID();
      try {
        await this.credentials.modifyRecord(RECORD_KEY, () => ({ kind: 'grant', payload: { ...next, revision } }));
      } catch {
        throw new BridgeError('storage-error', 500);
      }
      // Updating the identity or allowlist invalidates queued work from the old policy.
      const sameBot = this.config?.botId === next.botId;
      this.config = next;
      this.revision = revision;
      this.ignored = undefined;
      this.receivedAt = this.repliedAt = undefined;
      if (!sameBot) this.seen.clear();
      await this.disconnect();
      if (!this.lifetime.signal.aborted) await this.connect(next);
    });
  }

  requireRevision(revision) {
    if (revision !== this.revision) throw new BridgeError('settings-changed');
  }

  async unlink(revision) {
    return this.mutate(async () => {
      this.requireRevision(revision);
      this.phase = 'unlinking';
      await this.disconnect();
      try {
        await this.credentials.deleteRecord(RECORD_KEY);
      } catch {
        this.phase = 'error';
        this.lastError = 'storage-error';
        throw new BridgeError('storage-error', 500);
      }
      this.config = undefined;
      this.revision = randomUUID();
      this.ignored = undefined;
      this.phase = 'unlinked';
      this.lastError = undefined;
      this.receivedAt = this.repliedAt = undefined;
      this.seen.clear();
    });
  }

  async mutate(operation) {
    if (this.lifetime.signal.aborted || this.mutation || this.phase === 'loading') throw new BridgeError('busy');
    const task = operation();
    this.mutation = task;
    try { await task; } finally { this.mutation = undefined; }
  }

  async connect(config) {
    const run = { controller: new AbortController(), pending: new Set(), notices: new Set(), users: new Map(), allow: new Set(config.allowedUsers), config };
    this.run = run;
    this.phase = 'connecting';
    this.lastError = undefined;
    try {
      run.transport = this.createTransport({
        botId: config.botId, secret: config.secret, allowedUsers: config.allowedUsers,
        onStatus: ({ phase, code }) => {
          if (this.run !== run || run.controller.signal.aborted || !PHASES.has(phase)) return;
          this.phase = phase;
          if (phase === 'connected') this.lastError = undefined;
          else if (phase === 'error') this.lastError = CONNECTION_ERRORS.has(code) ? code : 'connect-error';
        },
        onIgnoredUser: (id) => {
          if (this.run === run && !run.controller.signal.aborted && this.phase === 'connected' && validUser(id) && !run.allow.has(id)) {
            this.ignored = { id, until: Date.now() + IGNORED_USER_TTL };
          }
        },
        onTraffic: (event) => {
          if (this.run !== run || run.controller.signal.aborted || this.phase !== 'connected') return;
          if (event === 'received') this.receivedAt = new Date().toISOString();
          else if (event === 'reply-open-error') this.lastError = 'reply-open-error';
        },
        onMessage: (message) => this.enqueue(run, message),
      });
      await run.transport.start();
    } catch {
      const current = this.run === run && !run.controller.signal.aborted;
      if (current) {
        this.phase = 'error';
        this.lastError = 'connect-error';
        await this.disconnect();
      }
    }
  }

  enqueue(run, message) {
    if (this.run !== run || run.controller.signal.aborted || this.phase !== 'connected' ||
      message?.chatType !== 'single' || !run.allow.has(message.from) ||
      typeof message.id !== 'string' || !message.id || typeof message.text !== 'string' || !message.text.trim()) return;
    const key = JSON.stringify([run.config.botId, message.from, message.id]);
    if (this.seen.has(key)) return;
    this.seen.add(key);
    if (this.seen.size > 4096) this.seen.delete(this.seen.values().next().value);
    this.receivedAt = new Date().toISOString();
    const user = run.users.get(message.from) ?? { queued: 0, tail: Promise.resolve() };
    if (run.pending.size >= this.maxPending || user.queued >= this.maxPerUser) {
      // Don't admit another DSH turn; finish its brief status bubble if possible.
      if (run.notices.size >= 64) return;
      const notice = this.reply(run, message, '当前消息较多，请稍后重试。').finally(() => run.notices.delete(notice));
      run.notices.add(notice);
      return;
    }
    user.queued++;
    const task = user.tail.then(() => this.answer(run, message)).finally(() => {
      run.pending.delete(task);
      if (--user.queued === 0) run.users.delete(message.from);
    });
    user.tail = task;
    run.users.set(message.from, user);
    run.pending.add(task);
  }

  async answer(run, message) {
    const { config, controller: { signal } } = run;
    if (signal.aborted) return;
    let text;
    try {
      const provider = this.provider();
      const owns = () => !config.identityId || this.identities().some(({ id }) => id === config.identityId);
      if (!owns()) text = '绑定的智能体身份已不可用。请在 DSH 的「设置 → 企微长连接」重新选择。';
      else if (message.text.length > MAX_INPUT) text = '消息太长，请缩短后重发。';
      else {
        text = await this.handleMessage(message, config, provider, signal);
        if (!owns()) return;
      }
    } catch {
      if (signal.aborted) return;
      this.lastError = 'reply-error';
      await this.reply(run, message, 'DSH 没能处理这条消息，请检查会话或模型设置。', false);
      return;
    }
    if (text) await this.reply(run, message, text);
  }

  async reply(run, message, text, clearError = true) {
    if (run.controller.signal.aborted || this.run !== run) return;
    try {
      await run.transport.reply(message, text);
      if (this.run === run && !run.controller.signal.aborted) {
        this.repliedAt = new Date().toISOString();
        if (clearError && ['reply-error', 'reply-open-error'].includes(this.lastError)) this.lastError = undefined;
      }
    } catch {
      if (this.run === run && !run.controller.signal.aborted) this.lastError = 'reply-error';
    }
  }

  async disconnect() {
    const run = this.run;
    if (!run) return;
    this.run = undefined;
    run.controller.abort();
    await Promise.allSettled([Promise.resolve().then(() => run.transport?.stop()), ...run.pending, ...run.notices]);
  }

  async stop() {
    this.lifetime.abort();
    await Promise.allSettled([this.disconnect(), this.mutation]);
  }
}
