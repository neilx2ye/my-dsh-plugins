import { createHash, randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, mkdir, open, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const inject = ['connection', 'profileContext'];
export const routePath = '/api/local-private-image-transfer.v1';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
const maxImageBytes = 8 * 1024 * 1024 + 28; // IV and authentication tag.
const maxMetadataBytes = 2048;
const maxVaultBytes = 64 * 1024 * 1024;
const maxImages = 100;
const maxVaults = 16;
const responseHeaders = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };

const reply = (status, code) => new Response(null, {
  status, headers: { ...responseHeaders, ...(code ? { 'x-dsh-transfer-error': code } : {}) },
});

class Rejected extends Error {
  constructor(status, code) { super(code); this.status = status; }
}

async function readExact(request) {
  const declared = request.headers.get('content-length');
  const bytes = declared === null ? undefined : Number(declared);
  if (!request.body || (bytes !== undefined && (!Number.isSafeInteger(bytes) || bytes < 29 || bytes > maxImageBytes))) {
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
      if (value.byteLength > (bytes ?? maxImageBytes) - offset) throw new Rejected(413, 'image-size');
      chunks.push(value);
      offset += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset < 29 || (bytes !== undefined && offset !== bytes)) throw new Rejected(400, 'image-size');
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

export function createHandler(root) {
  // Serialize metadata, quota decisions and publications. Read incoming bytes
  // outside the serial section, but limit simultaneous accepted requests.
  let pending = 0;
  let tail = Promise.resolve();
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
    if (op !== 'list' && op !== 'init' && (!id || !uuid.test(id) || !['read', 'put', 'remove'].includes(op))) return reply(400, 'bad-request');
    if (pending >= 8) return reply(429, 'busy');
    pending++;
    try {
      const dir = join(root, createHash('sha256').update(cap, 'ascii').digest('hex'));
      const record = id && uuid.test(id) ? join(dir, `${id}.bin`) : undefined;
      let payload, meta;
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
          if (exists) await unlink(record).catch(error => { if (error?.code !== 'ENOENT') throw error; });
          return reply(204);
        }
        if (!exists) return reply(404, op === 'read' ? 'missing' : 'vault-missing');
        if (op === 'list') {
          const encrypted = (await list(dir)).map(({ id, meta }) => ({ id, meta }));
          return Response.json(encrypted, { headers: responseHeaders });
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
      if (error?.code === 'ENOENT' && op === 'read') return reply(404, 'missing');
      if (request.signal.aborted) return reply(408, 'interrupted');
      return reply(500, 'storage-error');
    } finally {
      pending--;
    }
  };
}

export function apply(ctx) {
  ctx.connection.fetch.register({
    path: routePath, methods: ['POST'], requestBody: 'streaming',
    fetch: createHandler(join(ctx.profileContext.dir, 'private-image-transfer-v1')),
  });
}
