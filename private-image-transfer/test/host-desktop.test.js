import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, stat, unlink, chown, chmod } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import test from 'node:test';
import { createHandler, routePath } from '../index.js';
import { createDesktopSink } from '../desktop.js';
import { createVaultCrypto } from '../src/vault.js';

const cryptoBox = createVaultCrypto();
const img = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+WVvUAAAAASUVORK5CYII=', 'base64');
const metadata = { name: '桌面测试.png', bytes: img.byteLength, mediaType: 'image/png', time: 1000, caption: '本次回车发送的说明' };

async function setup(t, sink) {
  const parent = resolve(tmpdir());
  const root = await mkdtemp(join(parent, 'dsh-private-host-'));
  t.after(async () => {
    assert.equal(dirname(root), parent);
    assert.match(root, /[/\\]dsh-private-host-[^/\\]+$/u);
    await rm(root, { recursive:true });
  });
  let now = 0;
  const handle = createHandler(join(root, 'vaults'), { desktop: await sink(root), clock: () => now });
  const vault = await cryptoBox.openCode(cryptoBox.newCode());
  const id = crypto.randomUUID();
  const sealed = await cryptoBox.encrypt(vault, id, metadata, img);
  async function call(op, { token = vault.token, id: requested = id, body, name, type = 'application/octet-stream', meta } = {}) {
    const url = new URL(`${routePath}?op=${op}&id=${requested}`, 'http://dsh.internal');
    const headers = { 'sec-fetch-site':'same-origin', 'x-dsh-transfer-key':token };
    if (body) Object.assign(headers, { 'content-type':type, 'content-length':String(body.byteLength) });
    if (name) headers['x-dsh-transfer-name'] = Buffer.from(name).toString('base64url');
    if (meta) headers['x-dsh-transfer-meta'] = meta;
    return handle(new Request(url, { method:'POST', headers, body }));
  }
  const save = (body = img, options) => call('export', { body, name:metadata.name, type:metadata.mediaType, ...options });
  assert.equal((await call('init')).status, 201);
  assert.equal((await call('put', { body:sealed.payload, meta:sealed.meta })).status, 201);
  return { call, id, save, vault, now: value => { now = value; } };
}

test('default profiles never offer host-folder delivery and still retain encrypted images', async t => {
  const client = await setup(t, async () => undefined);
  const list = await client.call('list');
  assert.equal(list.headers.get('x-dsh-transfer-desktop'), 'disabled');
  const [row] = await list.json();
  assert.equal(row.desktop, undefined);
  const rejected = await client.save();
  assert.equal(rejected.status, 503);
  assert.equal(rejected.headers.get('x-dsh-transfer-error'), 'desktop-unavailable');
  assert.equal((await client.call('read')).status, 200);
});

test('host authenticates an export and only confirms after the real public file is written; local deletion updates the conversation',
  { skip: process.platform !== 'linux' }, async t => {
    let shared;
    const client = await setup(t, async root => {
      const uid = process.getuid() || 12345;
      const gid = process.getgid() || 12346;
      await chmod(root, 0o711);
      shared = join(root, 'shared');
      await mkdir(shared, { mode:0o777 });
      if (process.getuid() === 0) await chown(shared, uid, gid);
      await chmod(shared, 0o2777);
      return createDesktopSink({ directory:shared, uid, gid });
    });
    assert.equal((await client.save(img, { token:'a'.repeat(64) })).status, 404);
    assert.equal((await client.save(Buffer.from(img).fill(0))).status, 400);
    assert.equal((await client.save(Buffer.concat([img, Buffer.from('extra')]))).status, 400);
    const response = await client.save();
    assert.equal(response.status, 201);
    const { filename } = await response.json();
    assert.equal(dirname(resolve(shared, filename)), shared);
    const file = join(shared, filename);
    assert.deepEqual(await readFile(file), img);
    assert.equal((await stat(file)).mode & 0o777, 0o666);
    assert.deepEqual(await (await client.save()).json(), { filename });
    const listing = await client.call('list');
    assert.equal(listing.headers.get('x-dsh-transfer-desktop'), 'enabled');
    const [row] = await listing.json();
    assert.deepEqual(row.desktop, { state:'saved', filename });
    assert.deepEqual(await cryptoBox.decryptMetadata(client.vault, client.id, row.meta), { id:client.id, ...metadata });
    await unlink(file);
    assert.equal((await (await client.call('list')).json())[0].desktop.state, 'missing');
    client.now(3999);
    assert.equal((await (await client.call('list')).json()).length, 1);
    client.now(4001);
    assert.deepEqual(await (await client.call('list')).json(), []);
  });

test('clearing preserves the desktop bytes, other vaults, and the same pairing code',
  { skip: process.platform !== 'linux' }, async t => {
    let shared;
    const client = await setup(t, async root => {
      const uid = process.getuid() || 12345, gid = process.getgid() || 12346;
      await chmod(root, 0o711);
      shared = join(root, 'shared');
      await mkdir(shared, { mode:0o777 });
      if (process.getuid() === 0) await chown(shared, uid, gid);
      await chmod(shared, 0o2777);
      return createDesktopSink({ directory:shared, uid, gid });
    });
    const saved = await client.save();
    assert.equal(saved.status, 201);
    const file = join(shared, (await saved.json()).filename);
    const alternate = await cryptoBox.openCode(cryptoBox.newCode());
    const secondId = crypto.randomUUID();
    const second = await cryptoBox.encrypt(client.vault, secondId, metadata, img);
    const other = await cryptoBox.encrypt(alternate, client.id, metadata, img);
    assert.equal((await client.call('init', { token:alternate.token })).status, 201);
    assert.equal((await client.call('put', { token:alternate.token, body:other.payload, meta:other.meta })).status, 201);
    assert.equal((await client.call('put', { id:secondId, body:second.payload, meta:second.meta })).status, 201);
    assert.equal((await client.call('clear', { token:'c'.repeat(64) })).status, 404);
    assert.equal((await client.call('clear')).status, 204);
    const paired = await cryptoBox.openCode(client.vault.code);
    assert.deepEqual(await (await client.call('list', { token:paired.token })).json(), []);
    assert.equal((await client.call('read')).status, 404);
    assert.equal((await client.call('read', { id:secondId })).status, 404);
    const staleExport = await client.save(img, { id:secondId });
    assert.equal(staleExport.status, 404);
    assert.equal(staleExport.headers.get('x-dsh-transfer-error'), 'missing');
    assert.equal((await client.call('read', { token:alternate.token })).status, 200);
    assert.deepEqual(await readFile(file), img);
    assert.equal((await client.call('clear')).status, 204);
    assert.equal((await client.call('put', { id:secondId, body:second.payload, meta:second.meta })).status, 201);
  });

test('failed save leaves the private record, an unavailable folder does not delete it, and deleting history does not remove the local file', async t => {
  let state = 'present';
  let available = false;
  let writes = 0;
  const filename = 'verified-name.png';
  const client = await setup(t, () => ({
    async write() { if (!available) throw new Error('disk-denied'); writes++; return filename; },
    async status() { return state; },
  }));
  assert.equal((await client.save()).status, 503);
  assert.equal((await (await client.call('list')).json())[0].desktop.state, 'pending');
  available = true;
  assert.equal((await client.save()).status, 201);
  state = 'missing';
  assert.equal((await (await client.call('list')).json())[0].desktop.state, 'missing');
  client.now(8000); state = 'unavailable';
  assert.equal((await (await client.call('list')).json())[0].desktop.state, 'unavailable');
  client.now(16000); state = 'missing';
  assert.equal((await (await client.call('list')).json())[0].desktop.state, 'missing');
  state = 'present';
  assert.equal((await client.call('remove')).status, 204);
  assert.equal(state, 'present');
  assert.equal(writes, 1);
  assert.equal((await client.call('read')).status, 404);
});
