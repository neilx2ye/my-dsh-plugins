import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createDesktopSink } from './desktop.js';
import { createVaultCrypto } from './src/vault.js';

export const inject = ['connection', 'profileContext'];
export const routePath = '/api/local-private-image-transfer.v1';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const maxImageBytes = 8 * 1024 * 1024 + 28; // IV and authentication tag.
const maxMetadataBytes = 2048;
const maxVaultBytes = 64 * 1024 * 1024;
const maxImages = 100;
const maxVaults = 16;
const { allowed, matchesImage } = createVaultCrypto();
const responseHeaders = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

const reply = (status, code) => new Response(null, {
  status, headers: { ...responseHeaders, ...(code ? { 'x-dsh-transfer-error': code } : {}) },
});

class Rejected extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

async function readExact(request, min = 29, max = maxImageBytes) {
  const declared = request.headers.get('content-length');
  const bytes = declared === null ? undefined : Number(declared);
  if (!request.body || (bytes !== undefined && (!Number.isSafeInteger(bytes) || bytes < min || bytes > max))) {
    throw new Rejected(413, 'image-size');
  }
  const chunks = [];
  let offset = 0;
  const reader = request.body.getReader();
  try {
    while (true) {
      request.signal.throwIfAborted();
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > (bytes ?? max) - offset) throw new Rejected(413, 'image-size');
      chunks.push(value);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset < min || (bytes !== undefined && offset !== bytes)) throw new Rejected(400, 'image-size');
  return Buffer.concat(chunks, offset);
}

async function checkDirectory(path) {
  try {
    const entry = await lstat(path);
    if (!entry.isDirectory() || (typeof process.getuid === 'function'
      && (entry.uid !== process.getuid() || (entry.mode & 0o077) !== 0))) throw new Error('Unexpected storage entry');
    return true;
  } catch (error) {
    if (error?.code === 'ENOENT') return false;
    throw error;
  }
}

async function fileInfo(path, full = false) {
  const fd = await open(path, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
  try {
    const info = await fd.stat();
    if (!info.isFile() || info.size < 33 || info.size > 2 + maxMetadataBytes + maxImageBytes) throw new Error('Invalid stored record');
    const header = Buffer.alloc(2);
    if ((await fd.read(header, 0, 2, 0)).bytesRead !== 2) throw new Error('Invalid stored record');
    const length = header.readUInt16BE();
    if (length < 2 || length > maxMetadataBytes || info.size - length - 2 < 29) throw new Error('Invalid stored record');
    if (full) {
      const size = info.size - length - 2;
      if (size > maxImageBytes) throw new Error('Invalid stored record');
      const buffer = Buffer.allocUnsafe(size);
      let offset = 0;
      while (offset < size) {
        const { bytesRead } = await fd.read(buffer, offset, size - offset, length + 2 + offset);
        if (bytesRead === 0) throw new Error('Invalid stored record');
        offset += bytesRead;
      }
      return buffer;
    }
    const meta = Buffer.alloc(length);
    if ((await fd.read(meta, 0, length, 2)).bytesRead !== length) throw new Error('Invalid stored record');
    return { meta: meta.toString('ascii'), size: info.size };
  } finally {
    await fd.close();
  }
}

export function createHandler(root, { desktop, clock = Date.now } = {}) {
  // Serialize metadata, quota decisions and publications. Read incoming bytes
  // outside the serial section, but limit simultaneous accepted requests.
  let pending = 0;
  let tail = Promise.resolve();
  const missing = new Map();
  const mapPath = (dir, id) => join(dir, `${id}.desk`);
  const missingKey = (dir, id) => `${dir}/${id}`;
  async function mapped(dir, id) {
    try { return await readFile(mapPath(dir, id), 'utf8'); }
    catch (error) { if (error.code !== 'ENOENT') throw error; }
  }
  async function remove(dir, id) {
    const unlinkIfPresent = path => unlink(path).catch(error => { if (error.code !== 'ENOENT') throw error; });
    await unlinkIfPresent(join(dir, `${id}.bin`));
    await unlinkIfPresent(mapPath(dir, id));
    missing.delete(missingKey(dir, id));
  }
  async function desktopRecord(dir, id, filename, signal, observed) {
    if (!desktop) return { state: 'unavailable' };
    if (!filename) return { state: 'pending' };
    const key = missingKey(dir, id);
    const status = observed ? observed.get(filename) ?? 'unavailable' : await desktop.status(filename, signal);
    if (status !== 'missing') {
      missing.delete(key);
      return { state: status === 'present' ? 'saved' : 'unavailable', filename };
    }
    const now = clock();
    const prior = missing.get(key);
    if (prior !== undefined && now - prior >= 4000) {
      signal.throwIfAborted();
      if (await desktop.status(filename, signal) === 'missing') {
        signal.throwIfAborted();
        await remove(dir, id);
        return undefined;
      }
      missing.delete(key);
      return { state: 'unavailable', filename };
    }
    if (prior === undefined) missing.set(key, now);
    return { state: 'missing', filename };
  }
  async function locked(task) {
    const prior = tail;
    let release;
    tail = new Promise(resolve => { release = resolve; });
    await prior;
    try { return await task(); } finally { release(); }
  }

  async function list(dir) {
    const entries = await readdir(dir, { withFileTypes: true });
    const results = [];
    for (const entry of entries) {
      const id = entry.name.endsWith('.bin') ? entry.name.slice(0, -4) : '';
      if (entry.isFile() && uuid.test(id)) results.push({ id, ...await fileInfo(join(dir, `${id}.bin`)) });
    }
    return results;
  }

  return async function handle(request) {
    if (request.method !== 'POST' || request.headers.get('sec-fetch-site') !== 'same-origin') return reply(403, 'denied');
    const cap = request.headers.get('x-dsh-transfer-key');
    if (!cap || !/^[0-9a-f]{64}$/u.test(cap)) return reply(403, 'denied');
    const { searchParams } = new URL(request.url);
    const op = searchParams.get('op');
    const id = searchParams.get('id');
    if (!['list', 'init', 'clear'].includes(op) && (!id || !uuid.test(id) || !['read', 'put', 'remove', 'export'].includes(op))) return reply(400, 'bad-request');
    if (op === 'export' && !desktop) return reply(503, 'desktop-unavailable');
    if (pending >= 8) return reply(429, 'busy');
    pending++;
    try {
      const dir = join(root, createHash('sha256').update(cap, 'ascii').digest('hex'));
      const record = id && uuid.test(id) ? join(dir, `${id}.bin`) : undefined;
      let payload, meta, name, mediaType;
      if (op === 'export') {
        const encodedName = request.headers.get('x-dsh-transfer-name');
        mediaType = request.headers.get('content-type');
        if (!encodedName || encodedName.length > 560 || !/^[A-Za-z0-9_-]+$/u.test(encodedName) || !allowed.includes(mediaType)) {
          return reply(400, 'image-type');
        }
        name = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(encodedName, 'base64url'));
        payload = await readExact(request, 6, maxImageBytes - 28);
        if (!matchesImage(payload, mediaType)) return reply(400, 'image-type');
      }
      if (op === 'put') {
        meta = request.headers.get('x-dsh-transfer-meta');
        if (request.headers.get('content-type') !== 'application/octet-stream'
          || !meta || meta.length > maxMetadataBytes || !/^[A-Za-z0-9_-]+$/u.test(meta)) return reply(400, 'bad-request');
        payload = await readExact(request);
      }
      return await locked(async () => {
        request.signal.throwIfAborted();
        const exists = await checkDirectory(root) && await checkDirectory(dir);
        if (op === 'init') {
          if (exists) return reply(204);
          await mkdir(root, { mode: 0o700, recursive: true });
          await checkDirectory(root);
          const entries = await readdir(root, { withFileTypes: true });
          if (entries.filter(entry => entry.isDirectory() && /^[0-9a-f]{64}$/u.test(entry.name)).length >= maxVaults) {
            return reply(507, 'vault-limit');
          }
          await mkdir(dir, { mode: 0o700 });
          return reply(201);
        }
        if (op === 'remove') {
          if (exists) await remove(dir, id);
          return reply(204);
        }
        if (!exists) return reply(404, op === 'read' || op === 'export' ? 'missing' : 'vault-missing');
        if (op === 'clear') {
          // Only conversation records and their private tracking entries. Never
          // invoke the desktop sink, delete the vault or change its pairing code.
          const ids = new Set();
          for (const entry of await readdir(dir, { withFileTypes: true })) {
            const id = entry.name.replace(/\.(?:bin|desk)$/u, '');
            if (entry.isFile() && entry.name !== id && uuid.test(id)) ids.add(id);
          }
          request.signal.throwIfAborted();
          for (const id of ids) await remove(dir, id);
          return reply(204);
        }
        if (op === 'list') {
          const encrypted = [];
          const entries = await Promise.all((await list(dir)).map(async entry => ({
            ...entry, filename: desktop ? await mapped(dir, entry.id) : undefined,
          })));
          const observed = desktop?.statuses ? await desktop.statuses(entries.map(entry => entry.filename).filter(Boolean), request.signal) : undefined;
          request.signal.throwIfAborted();
          for (const { id, meta, filename } of entries) {
            const desktopState = await desktopRecord(dir, id, filename, request.signal, observed);
            if (desktopState) encrypted.push({ id, meta, ...(desktop && { desktop: desktopState }) });
          }
          return Response.json(encrypted, { headers: { ...responseHeaders,
             'x-dsh-transfer-desktop': desktop ? 'enabled' : 'disabled' } });
        }
        if (op === 'export') {
          const info = await fileInfo(record);
          if (info.size - info.meta.length - 2 - 28 !== payload.length) return reply(400, 'image-size');
          const existing = await mapped(dir, id);
          if (existing !== undefined) {
            if (await desktop.status(existing) !== 'present') return reply(409, 'desktop-not-present');
            return Response.json({ filename: existing }, { headers: responseHeaders });
          }
          try {
            const filename = await desktop.write({ id, name, mediaType, bytes: payload, signal: request.signal });
            await writeFile(mapPath(dir, id), filename, { flag: 'wx', mode: 0o600 });
            return Response.json({ filename }, { status: 201, headers: responseHeaders });
          } catch {
            return reply(503, 'desktop-unavailable');
          }
        }
        if (op === 'read') return new Response(await fileInfo(record, true), {
          headers: { ...responseHeaders, 'content-type': 'application/octet-stream' },
        });
        const current = await list(dir);
        if (current.some(value => value.id === id)) return reply(409, 'already-exists');
        const header = Buffer.alloc(2);
        header.writeUInt16BE(meta.length);
        const size = header.length + meta.length + payload.length;
        if (current.length >= maxImages || current.reduce((sum, image) => sum + image.size, 0) + size > maxVaultBytes) {
          return reply(507, 'vault-full');
        }
        const draft = join(dir, `pending-${randomUUID()}`);
        let created = false;
        try {
          // Open exclusively so an unrelated file is never replaced even if a name is taken.
          const fd = await open(draft, 'wx', 0o600);
          created = true;
          try {
            await writeFile(fd, Buffer.concat([header, Buffer.from(meta, 'ascii'), payload], size));
            await fd.sync();
          } finally { await fd.close(); }
          request.signal.throwIfAborted();
          await rename(draft, record);
          created = false;
          return reply(201);
        } finally {
          if (created) await unlink(draft);
        }
      });
    } catch (error) {
      if (error instanceof Rejected) return reply(error.status, error.message);
      if (error?.code === 'ENOENT' && (op === 'read' || op === 'export')) return reply(404, 'missing');
      if (request.signal.aborted) return reply(408, 'interrupted');
      return reply(500, 'storage-error');
    } finally {
      pending--;
    }
  };
}

export function apply(ctx, config = {}) {
  const desktop = config.desktop ? createDesktopSink(config.desktop) : undefined;
  ctx.connection.fetch.register({
    path: routePath, methods: ['POST'], requestBody: 'streaming',
    fetch: createHandler(join(ctx.profileContext.dir, 'private-image-transfer-v1'), { desktop }),
  });
}
