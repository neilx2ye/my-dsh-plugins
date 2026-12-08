import assert from 'node:assert/strict';
import childProcess from 'node:child_process';
import crypto from 'node:crypto';
import {
  chmod, chown, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, unlink, writeFile,
} from 'node:fs/promises';
import { syncBuiltinESMExports } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test } from 'node:test';
import { createDesktopSink } from '../desktop.js';

const linux = { skip: process.platform !== 'linux', timeout: 20_000 };
const bytes = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const id = 'aaaaaaaa-1234-4000-8000-000000000000';
const validBasename = `image--${id}.png`;

async function fixture(t) {
  const base = await realpath(tmpdir());
  const prefix = join(base, 'dsh-desktop-sink-');
  const root = await mkdtemp(prefix);
  t.after(async () => {
    assert.equal(await realpath(root), root);
    assert.ok(root.startsWith(prefix) && root.length > prefix.length);
    await rm(root, { recursive: true });
  });
  const directory = join(root, 'shared');
  const rootCaller = process.getuid() === 0;
  const uid = rootCaller ? 12345 : process.getuid();
  const gid = rootCaller ? 12346 : process.getgid();
  await chmod(root, 0o711);
  await mkdir(directory);
  if (rootCaller) await chown(directory, uid, gid);
  await chmod(directory, 0o2777);
  return { root, directory, uid, gid, sink: createDesktopSink({ directory, uid, gid }) };
}

const write = (sink, options = {}) => sink.write({ id, name: 'image.png', mediaType: 'image/png', bytes, ...options });

test('validates an absolute fixed path and refuses privileged UID/GID', linux, () => {
  for (const directory of ['relative', '/', '//tmp/shared', '/tmp/shared/', '/tmp/../shared', '/tmp/./shared', '/tmp/a\0b']) {
    assert.throws(() => createDesktopSink({ directory, uid: 12345, gid: 12346 }), TypeError);
  }
  for (const [uid, gid] of [[0, 12346], [12345, 0], [-1, 1], [1, 2.1], ['12345', 12346]]) {
    assert.throws(() => createDesktopSink({ directory: '/tmp/example', uid, gid }), TypeError);
  }
});

test('opens and publishes as configured UID/GID; retains a readable basename and mode 0666', linux, async t => {
  const { directory, uid, gid, sink } = await fixture(t);
  const name = '../x\\截图 花园.PNG';
  const originalUmask = process.umask(0o077);
  let filename;
  try {
    filename = await write(sink, { name });
  } finally {
    process.umask(originalUmask);
  }
  assert.equal(filename, basename(filename));
  assert.match(filename, /^截图-花园--[0-9a-f-]{36}\.png$/u);
  const entry = await lstat(join(directory, filename));
  assert.ok(entry.isFile());
  assert.equal(entry.uid, uid);
  assert.equal(entry.gid, gid);
  assert.equal(entry.mode & 0o7777, 0o666);
  assert.equal(entry.nlink, 1);
  assert.deepEqual(await readFile(join(directory, filename)), bytes);
  assert.equal(await sink.status(filename), 'present');
  const binary = Uint8Array.of(1, 2, 3).buffer;
  const next = await write(sink, { name, bytes: binary, mediaType: 'image/jpeg' });
  assert.match(next, /^截图-花园--[0-9a-f-]{36}\.jpg$/u);
  assert.deepEqual(await readFile(join(directory, next)), Buffer.from(binary));
  assert.notEqual(next.slice(0, -4), filename.slice(0, -4));
  assert.deepEqual((await readdir(directory)).sort(), [filename, next].sort());
});

test('validates input and treats only valid missing basenames as missing', linux, async t => {
  const { directory, sink } = await fixture(t);
  assert.equal(await sink.status(validBasename), 'missing');
  for (const filename of [`../${validBasename}`, `a/${validBasename}`, `a\\${validBasename}`, `${validBasename}\n`, '.hidden', null, 7]) {
    assert.equal(await sink.status(filename), 'unavailable');
  }
  await assert.rejects(write(sink, { mediaType: 'image/svg+xml' }), TypeError);
  await assert.rejects(write(sink, { bytes: Buffer.alloc(0) }), TypeError);
  await assert.rejects(write(sink, { bytes: Buffer.alloc(8 * 1024 * 1024 + 1) }), TypeError);
  assert.deepEqual(await readdir(directory), []);
  const filename = await write(sink, { name: `${'𐐀'.repeat(100)}.exe` });
  assert.ok(Buffer.byteLength(filename) <= 255);
  assert.equal(await sink.status(filename), 'present');
  await chmod(join(directory, filename), 0);
  assert.equal(await sink.status(filename), 'present'); // Metadata only.
  await unlink(join(directory, filename));
  assert.equal(await sink.status(filename), 'missing');
});

test('does not overwrite a file, follow a symlink, or replace a same-name directory', linux, async t => {
  const { root, directory, sink } = await fixture(t);
  t.mock.method(crypto, 'randomUUID', () => id);
  syncBuiltinESMExports();
  try {
    const name = join(directory, validBasename);
    await writeFile(name, 'unchanged');
    await assert.rejects(write(sink), /desktop-unavailable/);
    assert.equal(await readFile(name, 'utf8'), 'unchanged');
    await unlink(name);

    const target = join(root, 'outside');
    await symlink(target, name); // A dangling symlink must not create its target.
    assert.equal(await sink.status(validBasename), 'unavailable');
    await assert.rejects(write(sink), /desktop-unavailable/);
    assert.ok((await lstat(name)).isSymbolicLink());
    await assert.rejects(lstat(target), { code: 'ENOENT' });
    await unlink(name);

    await mkdir(name);
    assert.equal(await sink.status(validBasename), 'unavailable');
    await assert.rejects(write(sink), /desktop-unavailable/);
    assert.ok((await lstat(name)).isDirectory());
    assert.deepEqual(await readdir(directory), [validBasename]);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test('rejects unavailable, non-directory, wrong owner/group, and symlink directory paths', linux, async t => {
  const { root, directory, uid, gid, sink } = await fixture(t);
  const check = async path => {
    const other = createDesktopSink({ directory: path, uid, gid });
    assert.equal(await other.status(validBasename), 'unavailable');
    await assert.rejects(write(other), /desktop-unavailable/);
  };
  await check(join(root, 'missing'));
  const plainFile = join(root, 'ordinary');
  await writeFile(plainFile, 'contents');
  await check(plainFile);
  const alias = join(root, 'alias');
  await symlink(directory, alias);
  await check(alias);
  const parentAlias = join(root, 'parent-alias');
  await symlink(root, parentAlias);
  await check(join(parentAlias, 'shared'));
  await chmod(directory, 0);
  assert.equal(await sink.status(validBasename), 'unavailable');
  await assert.rejects(write(sink), /desktop-unavailable/);
  await chmod(directory, 0o2777);
  if (process.getuid() === 0) {
    for (const [owner, group] of [[uid + 1, gid], [uid, gid + 1]]) {
      await chown(directory, owner, group);
      await check(directory);
    }
    await chown(directory, uid, gid);
  }
  await rename(directory, join(root, 'formerly-shared'));
  assert.equal(await sink.status(validBasename), 'unavailable');
  await assert.rejects(write(sink), /desktop-unavailable/);
});

test('pre-abort and in-flight abort close without exposing an incomplete file', linux, async t => {
  const { directory, sink } = await fixture(t);
  const reason = new Error('cancelled');
  await assert.rejects(write(sink, { signal: AbortSignal.abort(reason) }), { message: 'cancelled' });
  const controller = new AbortController();
  const started = write(sink, { signal: controller.signal, bytes: Buffer.alloc(8 * 1024 * 1024) });
  controller.abort(reason);
  await assert.rejects(started, { message: 'cancelled' });
  assert.deepEqual(await readdir(directory), []);
  await write(sink); // A cancelled worker slot is reusable.
  assert.equal((await readdir(directory)).length, 1);
});

// Patch the built-in spawn binding just for these fault-injection tests: the child
// still runs real Linux syscalls under the configured credentials in a temp directory.
function amendWorker(t, substitute) {
  const spawn = childProcess.spawn;
  t.mock.method(childProcess, 'spawn', (file, args, options) => {
    const program = args.at(-1);
    const updated = substitute(program);
    assert.notEqual(updated, program);
    return spawn(file, [...args.slice(0, -1), updated], options);
  });
  syncBuiltinESMExports();
}

function restoreMocks(t) {
  t.mock.restoreAll();
  syncBuiltinESMExports();
}

test('times out a stuck worker and leaves no staged pathname', linux, async t => {
  const { directory, sink } = await fixture(t);
  const setTimer = globalThis.setTimeout;
  amendWorker(t, source => source.replace('os.fchmod(image, 0o666)', 'import time; time.sleep(30)\n            os.fchmod(image, 0o666)'));
  t.mock.method(globalThis, 'setTimeout', (fn, delay, ...args) => setTimer(fn, delay === 10_000 ? 250 : delay, ...args));
  try {
    await assert.rejects(write(sink), /desktop-timeout/);
    assert.deepEqual(await readdir(directory), []);
  } finally {
    restoreMocks(t);
  }
  await write(sink);
  assert.equal((await readdir(directory)).length, 1);
});

test('detects replacement of the published inode and does not remove the replacement', linux, async t => {
  const { directory, sink } = await fixture(t);
  const publication = "os.link('/proc/self/fd/' + str(image), filename, dst_dir_fd=fd, follow_symlinks=True)";
  amendWorker(t, source => source.replace(publication, `${publication}
            os.rename(filename, 'moved-by-test', src_dir_fd=fd, dst_dir_fd=fd)
            with os.fdopen(os.open(filename, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o666, dir_fd=fd), 'wb') as contender:
                os.fchmod(contender.fileno(), 0o666)
                contender.write(b'changed!')`));
  try {
    await assert.rejects(write(sink), /desktop-unavailable/);
    const entries = await readdir(directory);
    assert.equal(entries.length, 2);
    const replacement = entries.find(entry => entry !== 'moved-by-test');
    assert.equal(await readFile(join(directory, replacement), 'utf8'), 'changed!');
    assert.deepEqual(await readFile(join(directory, 'moved-by-test')), bytes);
  } finally {
    restoreMocks(t);
  }
});
