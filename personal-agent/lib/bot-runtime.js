import { randomUUID } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { mkdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const NOTICE_KINDS = ['needsYou', 'done', 'failed'];
const DEFAULTS = Object.freeze({ paused: false, model: null, notifications: Object.freeze({ needsYou: true, done: true, failed: true }) });
const VERSION = 1;
const FILE_LIMIT = 1024 * 1024;
const IDENTITY_ID = /^[a-z0-9][a-z0-9-]{0,47}$/;
const mountedStores = new Map();
const dropStore = new FinalizationRegistry(({ file, reference }) => {
  if (mountedStores.get(file) === reference) mountedStores.delete(file);
});

export class BotRuntimeError extends Error {
  constructor(code, message, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

function invalid(field, expected) {
  throw new BotRuntimeError('bot-runtime-invalid', `${field} must be ${expected}.`);
}

function objectWithKeys(input, allowed, field) {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) invalid(field, 'an object');
  for (const key of Object.keys(input)) if (!allowed.includes(key)) invalid(`${field}.${key}`, 'a supported setting');
  return input;
}

function validId(value) {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
}

/** IDs are opaque provider-owned strings: never silently rewrite a selection. */
export function normalizeBotRuntimePatch(input) {
  const patch = objectWithKeys(input, ['paused', 'model', 'notifications'], 'patch');
  const clean = {};
  if (Object.hasOwn(patch, 'paused')) {
    if (typeof patch.paused !== 'boolean') invalid('paused', 'true or false');
    clean.paused = patch.paused;
  }
  if (Object.hasOwn(patch, 'model')) {
    if (patch.model === null) clean.model = null;
    else {
      const model = objectWithKeys(patch.model, ['provider', 'model', 'reasoningEffort'], 'model');
      if (!validId(model.provider) || !validId(model.model)) invalid('model', 'an exact provider and model pair');
      if (Object.hasOwn(model, 'reasoningEffort') && !validId(model.reasoningEffort)) invalid('model.reasoningEffort', 'an exact effort ID');
      clean.model = { provider: model.provider, model: model.model, ...(model.reasoningEffort === undefined ? {} : { reasoningEffort: model.reasoningEffort }) };
    }
  }
  if (Object.hasOwn(patch, 'notifications')) {
    const notices = objectWithKeys(patch.notifications, NOTICE_KINDS, 'notifications');
    clean.notifications = {};
    for (const kind of NOTICE_KINDS) {
      if (!Object.hasOwn(notices, kind)) continue;
      if (typeof notices[kind] !== 'boolean') invalid(`notifications.${kind}`, 'true or false');
      clean.notifications[kind] = notices[kind];
    }
  }
  return clean;
}

function merge(current, patch) {
  return { ...current, ...patch, notifications: { ...current.notifications, ...patch.notifications } };
}

function readState(file) {
  let text;
  try {
    const info = statSync(file);
    if (!info.isFile() || info.size > FILE_LIMIT) throw new Error('The Bot settings file is not a regular file within the size limit.');
    text = readFileSync(file, 'utf8');
  } catch (error) {
    if (error?.code === 'ENOENT') return new Map();
    throw error;
  }
  if (Buffer.byteLength(text) > FILE_LIMIT) throw new Error('The Bot settings file exceeds the size limit.');
  const raw = JSON.parse(text);
  if (raw?.version !== VERSION || !Array.isArray(raw.identities)) throw new Error('Unknown Bot settings file format.');
  const state = new Map();
  for (const row of raw.identities) {
    if (typeof row?.id !== 'string' || !IDENTITY_ID.test(row.id) || state.has(row.id)) throw new Error('Invalid or duplicate Bot identity in settings.');
    state.set(row.id, merge(DEFAULTS, normalizeBotRuntimePatch(row.settings)));
  }
  return state;
}

async function writeState(file, rows) {
  const body = `${JSON.stringify({ version: VERSION, identities: [...rows].map(([id, settings]) => ({ id, settings })) })}\n`;
  if (Buffer.byteLength(body) > FILE_LIMIT) throw new Error('The Bot settings file exceeds the size limit.');
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temp, body, { mode: 0o600, flag: 'wx', flush: true });
    await rename(temp, file);
  } finally {
    await unlink(temp).catch(() => undefined);
  }
}

/** Whole-document replacement is ordered within this Host and published only after rename. */
export function createBotRuntimeStore(file, log = () => {}) {
  file = resolve(file);
  const mounted = mountedStores.get(file)?.deref();
  if (mounted) return mounted;
  let rows = new Map();
  let loadFailure = null;
  try { rows = readState(file); }
  catch (error) {
    loadFailure = new BotRuntimeError('bot-runtime-store', 'Bot settings could not be read. Existing data has not been replaced.', 503);
    log(error);
  }
  let tail = Promise.resolve();
  const serial = (work) => {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  };
  const store = {
    get(id) { return structuredClone(rows.get(id) ?? DEFAULTS); },
    assertReadable() { if (loadFailure) throw loadFailure; },
    update(id, raw) {
      return serial(async () => {
        if (loadFailure) throw loadFailure;
        if (typeof id !== 'string' || !IDENTITY_ID.test(id)) invalid('identityId', 'a valid identity ID');
        const settings = merge(rows.get(id) ?? DEFAULTS, normalizeBotRuntimePatch(raw));
        const after = new Map(rows).set(id, settings);
        await writeState(file, after);
        rows = after;
        return structuredClone(settings);
      });
    },
    remove(id) {
      return serial(async () => {
        if (loadFailure) throw loadFailure;
        if (!rows.has(id)) return;
        const after = new Map(rows);
        after.delete(id);
        await writeState(file, after);
        rows = after;
      });
    },
  };
  const reference = new WeakRef(store);
  mountedStores.set(file, reference);
  dropStore.register(store, { file, reference });
  return store;
}

/** Project only browser-needed public metadata from the real DSH catalog. */
export function flattenBotModelCatalog(catalog) {
  const entries = [];
  const known = new Set();
  for (const group of catalog?.groups ?? []) {
    if (!validId(group?.id) || !Array.isArray(group.models)) continue;
    for (const model of group.models) {
      if (!validId(model?.id)) continue;
      const key = JSON.stringify([group.id, model.id]);
      if (known.has(key)) continue;
      known.add(key);
      const efforts = [...new Set(Array.isArray(model.reasoning?.efforts) ? model.reasoning.efforts.map((value) => value?.id).filter(validId) : [])];
      entries.push({ provider: group.id, model: model.id, ...(typeof model.name === 'string' && model.name.trim() ? { label: model.name } : {}),
        ...(efforts.length ? { reasoningEfforts: efforts } : {}) });
    }
  }
  return entries;
}

export function validateBotModel(selection, catalog) {
  if (!selection) return;
  const exact = catalog.find((route) => route.provider === selection.provider && route.model === selection.model);
  if (!exact) throw new BotRuntimeError('bot-model-unavailable', 'The selected provider and model are not available in the current catalog.', 409);
  if (selection.reasoningEffort !== undefined && !exact.reasoningEfforts?.includes(selection.reasoningEffort)) {
    throw new BotRuntimeError('bot-effort-unavailable', 'The selected model does not offer this reasoning effort.', 409);
  }
}

/** Bound an adapter lookup even if the adapter ignores AbortSignal. */
export async function boundedBotLookup(run, signal = AbortSignal.timeout(3000)) {
  signal.throwIfAborted();
  let cancel;
  const aborted = new Promise((_, reject) => {
    cancel = () => reject(signal.reason);
    signal.addEventListener('abort', cancel, { once: true });
  });
  try { return await Promise.race([Promise.resolve().then(() => run(signal)), aborted]); }
  finally { signal.removeEventListener('abort', cancel); }
}

/** Avoid global model defaults: Agent.model.select records only the Session's native choice. */
export function seedBotModel(agent, selection) {
  const session = agent?.session;
  if (!selection || !session || session.header?.origin === 'subagent' || session.header?.parentSession || session.header?.isSeeded ||
      typeof agent.model?.select !== 'function' || typeof session.snapshotEvents !== 'function' ||
      session.snapshotEvents().some((event) => event.type === 'model/selection' || event.type === 'turn/start' || event.type === 'request/header')) return false;
  agent.model.select(selection);
  return true;
}

/** Notices are immutable details of accepted task-state writes, never inferred from list order. */
export function botNotices(rows, identityFor, limit = 64) {
  const notices = [];
  for (const row of rows) {
    const identity = identityFor(row.toIdentityId);
    if (!identity || !Array.isArray(row.notices)) continue;
    for (const notice of row.notices) {
      if (!NOTICE_KINDS.includes(notice?.kind) || !validId(notice.id) || typeof notice.at !== 'string' ||
          !Number.isFinite(Date.parse(notice.at))) continue;
      notices.push({ id: notice.id, kind: notice.kind, at: notice.at, taskId: row.id, title: row.title, botId: identity.id, botName: identity.name });
    }
  }
  return notices.sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || b.id.localeCompare(a.id)).slice(0, limit);
}
