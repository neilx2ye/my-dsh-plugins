import assert from 'node:assert/strict';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { apply, createHandler, routePath } from '../index.js';
import { createVaultCrypto } from '../src/vault.js';
import { createFolderSync } from '../src/folder.js';

const cryptoBox = createVaultCrypto();
const img = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+WVvUAAAAASUVORK5CYII=', 'base64'));
const meta = { name: '测试图.png', bytes: img.byteLength, mediaType: 'image/png', time: 1000 };

async function host(t, options) {
  const parent = resolve(tmpdir());
  const target = await mkdtemp(join(parent, 'dsh-transfer-test-'));
  t.after(() => {
    assert.equal(dirname(target), parent);
    assert.match(target, /[/\\]dsh-transfer-test-[^/\\]+$/u);
    return rm(target, { recursive: true });
  });
  const root = join(target, 'data');
  const handle = createHandler(root, options);
  const call = (op, token, { id, payload, meta, site = 'same-origin', declared, type, name } = {}) => {
    const url = new URL(`${routePath}?op=${op}`, 'http://dsh.internal');
    const headers = { 'sec-fetch-site': site, 'x-dsh-transfer-key': token };
    if (id) url.searchParams.set('id', id);
    if (payload) Object.assign(headers, { 'content-type': type ?? 'application/octet-stream',
      'content-length': String(declared ?? payload.byteLength) });
    if (meta !== undefined) headers['x-dsh-transfer-meta'] = meta;
    if (name !== undefined) headers['x-dsh-transfer-name'] = Buffer.from(name).toString('base64url');
    return handle(new Request(url, { method: 'POST', headers, body: payload }));
  };
  return { root, call };
}

test('Host registers an owner-only Connection Fetch route', () => {
  let installed;
  apply({ profileContext: { dir: '/example/profile' }, connection: { fetch: { register: value => { installed = value; } } } });
  assert.equal(installed.path, routePath);
  assert.deepEqual(installed.methods, ['POST']);
  assert.equal(installed.requestBody, 'streaming');
});

test('paired browsers round-trip encrypted original bytes and vaults cannot see or remove each other’s images', async t => {
  const { call, root } = await host(t);
  const vault = await cryptoBox.openCode(cryptoBox.newCode());
  const paired = await cryptoBox.openCode(vault.code);
  const other = await cryptoBox.openCode(cryptoBox.newCode());
  const id = crypto.randomUUID();
  const encrypted = await cryptoBox.encrypt(vault, id, meta, img);
  assert.equal((await call('init', vault.token)).status, 201);
  assert.deepEqual(await (await call('list', paired.token)).json(), []);
  assert.equal((await call('put', vault.token, { id, ...encrypted })).status, 201);
  assert.equal((await call('put', vault.token, { id, ...encrypted })).status, 409);
  assert.equal((await call('list', other.token)).status, 404);
  assert.equal((await call('read', other.token, { id })).status, 404);
  assert.equal((await call('remove', other.token, { id })).status, 204);
  const response = await call('list', paired.token);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  const [{ id: returned, meta: cipherText }] = await response.json();
  assert.equal(returned, id);
  assert.equal(cipherText, encrypted.meta);
  const record = await cryptoBox.decryptMetadata(paired, returned, cipherText);
  assert.deepEqual(record, { id, ...meta });
  const bytes = new Uint8Array(await (await call('read', paired.token, { id })).arrayBuffer());
  assert.notDeepEqual(bytes, img);
  const blob = await cryptoBox.decryptImage(paired, record, bytes);
  assert.deepEqual(new Uint8Array(await blob.arrayBuffer()), img);
  await assert.rejects(cryptoBox.decryptImage(other, record, bytes));
  await assert.rejects(cryptoBox.decryptMetadata(paired, crypto.randomUUID(), cipherText));
  assert.equal((await call('remove', paired.token, { id })).status, 204);
  assert.equal((await call('read', paired.token, { id })).status, 404);
  const [directory] = await readdir(root);
  assert.deepEqual(await readdir(join(root, directory)), []);
});

test('Host rejects cross-site mutations, unsafe IDs, noncanonical credentials and invalid body lengths', async t => {
  const { call } = await host(t);
  const vault = await cryptoBox.openCode(cryptoBox.newCode());
  const id = crypto.randomUUID();
  const encrypted = await cryptoBox.encrypt(vault, id, meta, img);
  assert.equal((await call('put', vault.token, { id, ...encrypted, site: 'cross-site' })).status, 403);
  assert.equal((await call('put', vault.token, { id: '../outside', ...encrypted })).status, 400);
  assert.equal((await call('put', 'not-a-cap', { id, ...encrypted })).status, 403);
  assert.equal((await call('put', vault.token, { id, ...encrypted, declared: 100_000_000 })).status, 413);
  assert.equal((await call('put', vault.token, { id, ...encrypted, declared: encrypted.payload.byteLength + 1 })).status, 400);
  assert.equal((await call('list', vault.token)).status, 404);
});

function memoryFolder() {
  const entries = new Map();
  let access = 'granted';
  return {
    entries, access: value => { access = value; },
    queryPermission: async () => access,
    async getFileHandle(name, options) {
      if (access !== 'granted') throw new DOMException('Denied', 'NotAllowedError');
      if (!entries.has(name)) {
        if (!options?.create) throw new DOMException('Not found', 'NotFoundError');
        entries.set(name, new Blob());
      }
      const value = entries.get(name);
      if (value === 'dir') throw new DOMException('Not a file', 'TypeMismatchError');
      return {
        getFile: async () => value,
        async createWritable() {
          let chunk;
          return { write: async input => { chunk = input; }, close: async () => entries.set(name, new Blob([chunk])), abort: async () => {} };
        },
      };
    },
  };
}

async function syncFixture() {
  const folder = memoryFolder();
  const sync = createFolderSync();
  const signal = new AbortController().signal;
  const binding = await sync.prepareFolder(folder, crypto.randomUUID(), signal);
  const id = crypto.randomUUID();
  const tracked = new Map();
  const missing = new Map();
  const record = { id, ...meta };
  const removed = [];
  const image = new Blob([img], { type: meta.mediaType });
  const sweep = now => sync.reconcile({ binding, records: [record], tracked, missing, signal, now,
    saveMapping: async (key, item) => { tracked.set(key, item); }, randomId: () => crypto.randomUUID(),
    backend: { read: async key => { assert.equal(key, id); return image; }, remove: async key => { removed.push(key); } },
  });
  return { folder, tracked, missing, id, sweep, removed };
}

test('saved file deletion removes only a tracked image after two observations', async () => {
  const { folder, tracked, id, sweep, removed } = await syncFixture();
  assert.deepEqual((await sweep(0)).saved, [id]);
  const file = tracked.get(id).filename;
  assert.deepEqual(new Uint8Array(await folder.entries.get(file).arrayBuffer()), img);
  folder.entries.set('unrelated.png', new Blob(['leave alone']));
  folder.entries.delete(file);
  await sweep(5000);
  await sweep(6000);
  assert.deepEqual(removed, []);
  await sweep(10000);
  assert.deepEqual(removed, [id]);
  assert.equal(await folder.entries.get('unrelated.png').text(), 'leave alone');
});

test('permission errors, missing folder marker, or replaced files cannot remove the record', async () => {
  const { folder, tracked, id, sweep, removed } = await syncFixture();
  await sweep(0);
  const file = tracked.get(id).filename;
  folder.entries.delete(file);
  await sweep(5000);
  folder.access('denied');
  await assert.rejects(sweep(10000), /permission/u);
  folder.access('granted');
  folder.entries.set(file, new Blob([img]));
  await sweep(15000);
  folder.entries.delete(file);
  await sweep(20000);
  const marker = [...folder.entries.keys()].find(name => name.startsWith('.dsh-transfer-'));
  folder.entries.delete(marker);
  await assert.rejects(sweep(25000), /folder-changed/u);
  assert.deepEqual(removed, []);
});

test('a file found at a reserved name is never overwritten or treated as deleted', async () => {
  const { folder, tracked, id, sweep, removed } = await syncFixture();
  const name = `DSH-existing-${crypto.randomUUID()}.png`;
  const existing = new Blob(['do not replace']);
  folder.entries.set(name, existing);
  tracked.set(id, { filename: name, status: 'reserved' });
  assert.deepEqual((await sweep(0)).saved, [id]);
  assert.notEqual(tracked.get(id).filename, name);
  assert.equal(folder.entries.get(name), existing);
  assert.deepEqual(removed, []);
});
