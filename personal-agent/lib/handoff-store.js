import { createHash, randomUUID } from 'node:crypto';
import { mkdir, open, rename, unlink } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';

const VERSION = 1;
const MAX_ROWS = 4000;
const MAX_FILE_BYTES = 16 * 1024 * 1024;
const MAX_ROW_BYTES = 256 * 1024;
const MAX_DELIVERIES = 256;
const MAX_DEPTH = 32;
const MAX_NODES = 20000;
const STATUSES = new Set(['queued', 'working', 'needs_you', 'done', 'failed']);
const ID_FIELDS = ['id', 'fromIdentityId', 'fromSessionId', 'toIdentityId', 'toSessionId'];
const IMMUTABLE_FIELDS = [...ID_FIELDS, 'originKey', 'createdAt'];

// Handles for the same resolved path in this module share one queue and committed
// state, including during a reopen. This is not an inter-process file lock.
const liveStores = new Map();
const retiredStores = new FinalizationRegistry(({ file, ref }) => {
  if (liveStores.get(file) === ref) liveStores.delete(file);
});

function scopeFor(file) {
  const existing = liveStores.get(file)?.deref();
  if (existing !== undefined) return existing;
  const scope = { state: undefined, loadError: undefined, tail: Promise.resolve() };
  const ref = new WeakRef(scope);
  liveStores.set(file, ref);
  retiredStores.register(scope, { file, ref });
  return scope;
}

function enqueue(scope, work) {
  const result = scope.tail.then(work);
  scope.tail = result.then(() => undefined, () => undefined);
  return result;
}

function errorWithCode(code, message, cause) {
  return Object.assign(new Error(`handoff store: ${message}`, { cause }), { code });
}

function invalid(message) {
  return new TypeError(`handoff store: ${message}`);
}

function plainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

// Clone and canonicalize actual JSON data. In particular, don't silently drop
// coordinator metadata (undefined, holes, accessors, NaN, etc.) during a write.
function jsonCopy(input) {
  let nodes = 0;
  let textBytes = 0;
  const countText = (text) => {
    textBytes += Buffer.byteLength(text);
    if (textBytes > MAX_ROW_BYTES) throw invalid('row exceeds its size limit');
  };
  const dataProperty = (obj, key) => {
    const desc = Object.getOwnPropertyDescriptor(obj, key);
    if (!desc?.enumerable || !Object.hasOwn(desc, 'value')) throw invalid('expected enumerable JSON data');
    return desc.value;
  };
  const visit = (value, depth) => {
    if (++nodes > MAX_NODES || depth > MAX_DEPTH) throw invalid('row exceeds its JSON complexity limit');
    if (typeof value === 'string') {
      countText(value);
      return value;
    }
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value === 0 ? 0 : value;
    if (Array.isArray(value)) {
      if (value.length > MAX_NODES || Reflect.ownKeys(value).length !== value.length + 1) {
        throw invalid('expected a dense JSON array');
      }
      return Array.from({ length: value.length }, (_, i) => visit(dataProperty(value, String(i)), depth + 1));
    }
    if (!plainObject(value)) throw invalid('expected a JSON value');
    const keys = Reflect.ownKeys(value);
    if (keys.length > MAX_NODES || keys.some((key) => typeof key !== 'string')) {
      throw invalid('expected JSON object keys');
    }
    return Object.fromEntries(keys.sort().map((key) => {
      countText(key);
      return [key, visit(dataProperty(value, key), depth + 1)];
    }));
  };
  return visit(input, 0);
}

function requireText(row, field, maxBytes) {
  const text = Object.hasOwn(row, field) ? row[field] : undefined;
  if (typeof text !== 'string' || !text.trim() || Buffer.byteLength(text) > maxBytes) {
    throw invalid(`${field} must be nonempty text of at most ${maxBytes} bytes`);
  }
}

function timestamp(value) {
  if (Number.isSafeInteger(value) && value >= 0) return value;
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/.test(value)) {
    return Date.parse(value);
  }
  return NaN;
}

function snapshot(input) {
  if (!plainObject(input)) throw invalid('row must be a JSON object');
  const row = jsonCopy(input);
  for (const field of ID_FIELDS) requireText(row, field, 256);
  requireText(row, 'originKey', 1024);
  requireText(row, 'title', 1024);
  requireText(row, 'instructions', 64 * 1024);
  if (!STATUSES.has(row.status)) throw invalid('unknown status');
  if (!Number.isFinite(timestamp(row.createdAt)) || !Number.isFinite(timestamp(row.updatedAt))) {
    throw invalid('createdAt and updatedAt must be ISO dates or epoch milliseconds');
  }
  if (!Array.isArray(row.deliveries) || row.deliveries.length > MAX_DELIVERIES) {
    throw invalid(`deliveries must be an array of at most ${MAX_DELIVERIES} entries`);
  }
  const serialized = JSON.stringify(row);
  if (Buffer.byteLength(serialized) > MAX_ROW_BYTES) throw invalid('row exceeds its size limit');
  return { row, serialized };
}

function emptyState() {
  return { rows: new Map(), origins: new Map() };
}

async function readState(file) {
  let handle;
  try {
    handle = await open(file, 'r');
  } catch (error) {
    if (error?.code === 'ENOENT') return emptyState();
    throw error;
  }
  try {
    const info = await handle.stat();
    if (!info.isFile() || info.size > MAX_FILE_BYTES) throw invalid('not a regular file within the size limit');
    // Read no more than the permitted file size even if another program grows it.
    const bytes = Buffer.allocUnsafe(info.size + 1);
    let length = 0;
    while (length < bytes.length) {
      const { bytesRead } = await handle.read(bytes, length, bytes.length - length, length);
      if (bytesRead === 0) break;
      length += bytesRead;
    }
    if (length !== info.size) throw invalid('file size changed during read');
    const data = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, length)));
    if (data?.version !== VERSION || !Array.isArray(data.entries) || data.entries.length > MAX_ROWS) {
      throw invalid('unrecognized store format');
    }
    const state = emptyState();
    for (const entry of data.entries) {
      const { row } = snapshot(entry?.row);
      const fingerprint = entry.fingerprint;
      if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)) {
        throw invalid('invalid origin fingerprint');
      }
      if (state.rows.has(row.id) || state.origins.has(row.originKey)) throw invalid('duplicate handoff id or origin key');
      state.rows.set(row.id, { row, fingerprint });
      state.origins.set(row.originKey, row.id);
    }
    return state;
  } catch (cause) {
    throw errorWithCode('HANDOFF_CORRUPT_STORE', 'could not read handoffs; refusing to replace the store', cause);
  } finally {
    await handle.close();
  }
}

async function writeState(file, rows) {
  if (rows.size > MAX_ROWS) throw invalid('handoff limit reached');
  const parts = [`{"version":${VERSION},"entries":[`];
  let bytes = Buffer.byteLength(parts[0]) + 3; // Closing brackets and newline.
  for (const entry of rows.values()) {
    const part = `${parts.length === 1 ? '' : ','}${JSON.stringify(entry)}`;
    bytes += Buffer.byteLength(part);
    if (bytes > MAX_FILE_BYTES) throw invalid('store is full; no handoffs were discarded');
    parts.push(part);
  }
  parts.push(']}\n');
  const directory = dirname(file);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, `.${basename(file)}.${randomUUID()}.tmp`);
  const handle = await open(temporary, 'wx', 0o600);
  try {
    try {
      await handle.writeFile(parts.join(''), 'utf8');
      await handle.sync();
    } finally {
      await handle.close();
    }
    await rename(temporary, file);
  } catch (error) {
    await unlink(temporary).catch(() => undefined);
    throw error;
  }
}

function frozenCopy(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return Object.freeze(value.map(frozenCopy));
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, item]) => [key, frozenCopy(item)])));
}

/**
 * Opens a profile-local JSON handoff store. Only ENOENT means an empty store.
 * list/get read the committed snapshot. create/mutate return committed copies;
 * list (including each nested value) is frozen. Rows are listed by creation
 * time, with later inserts first on ties. Callers should own the path and not
 * write it outside this module while the store is open.
 */
export async function openHandoffStore(file) {
  const path = resolve(file);
  const scope = scopeFor(path);
  await enqueue(scope, async () => {
    try {
      scope.state = await readState(path);
      scope.loadError = undefined;
    } catch (error) {
      scope.loadError = error;
      throw error;
    }
  });
  const state = () => {
    if (scope.loadError !== undefined) throw scope.loadError;
    return scope.state;
  };
  return {
    list() {
      const rows = Array.from(state().rows.values(), (entry) => entry.row);
      rows.reverse().sort((a, b) => timestamp(b.createdAt) - timestamp(a.createdAt));
      return frozenCopy(rows);
    },
    listNoticeRows() {
      const rows = [];
      for (const { row } of state().rows.values()) {
        if (!Array.isArray(row.notices) || row.notices.length === 0) continue;
        const { id, title, toIdentityId, notices } = row;
        rows.push({ id, title, toIdentityId, notices });
      }
      return frozenCopy(rows);
    },
    get(id) {
      const entry = state().rows.get(id);
      return entry === undefined ? undefined : structuredClone(entry.row);
    },
    async create(input) {
      const { row, serialized } = snapshot(input);
      if (row.status !== 'queued') throw invalid('new handoffs must start queued');
      // Persist a fingerprint of the initial input, not the mutable current row.
      const fingerprint = createHash('sha256').update(serialized).digest('hex');
      return enqueue(scope, async () => {
        const { rows, origins } = state();
        const existingId = origins.get(row.originKey);
        if (existingId !== undefined) {
          const existing = rows.get(existingId);
          if (existing.fingerprint !== fingerprint) {
            throw errorWithCode('HANDOFF_ORIGIN_CONFLICT', 'origin key was already used with different input');
          }
          return structuredClone(existing.row);
        }
        if (rows.has(row.id)) throw errorWithCode('HANDOFF_ID_CONFLICT', 'handoff id already exists');
        const next = new Map(rows).set(row.id, { row, fingerprint });
        await writeState(path, next);
        scope.state = { rows: next, origins: new Map(origins).set(row.originKey, row.id) };
        return structuredClone(row);
      });
    },
    async mutate(id, fn) {
      if (typeof fn !== 'function') throw invalid('mutate requires a synchronous reducer');
      return enqueue(scope, async () => {
        const { rows, origins } = state();
        const entry = rows.get(id);
        if (entry === undefined) throw errorWithCode('HANDOFF_UNKNOWN_ID', 'unknown handoff id');
        const next = fn(structuredClone(entry.row));
        if (next === undefined) return structuredClone(entry.row);
        if (typeof next?.then === 'function') {
          // Handle rejection from an accidentally async reducer; never wait for it to commit.
          void Promise.resolve(next).catch(() => undefined);
          throw invalid('mutate requires a synchronous reducer');
        }
        const { row, serialized } = snapshot(next);
        for (const field of IMMUTABLE_FIELDS) {
          if (row[field] !== entry.row[field]) throw invalid(`${field} cannot change`);
        }
        if (serialized !== JSON.stringify(entry.row)) {
          const entries = new Map(rows).set(id, { row, fingerprint: entry.fingerprint });
          await writeState(path, entries);
          scope.state = { rows: entries, origins };
        }
        return structuredClone(row);
      });
    },
  };
}
