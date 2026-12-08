import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { isAbsolute, normalize } from 'node:path/posix';
import { types } from 'node:util';

const extension = new Map([
  ['image/png', 'png'], ['image/jpeg', 'jpg'], ['image/webp', 'webp'],
  ['image/gif', 'gif'], ['image/avif', 'avif'],
]);
const basenamePattern = /^[\p{L}\p{N}](?:[\p{L}\p{M}\p{N}_-]{0,38}[\p{L}\p{M}\p{N}])?--[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(?:png|jpg|webp|gif|avif)(?![\s\S])/u;
const maxImageBytes = 8 * 1024 * 1024;
const workerTimeout = 10_000;

// Inline so the unprivileged worker need not read the plugin/profile (often under /root).
// Python's dir_fd operations use Linux openat/linkat/fstatat. O_TMPFILE ensures any
// failed or cancelled write before publication leaves no pathname to clean up.
const workerSource = String.raw`
import json
import os
import stat
import sys

DIRECTORY = os.O_PATH | os.O_DIRECTORY | os.O_NOFOLLOW | os.O_CLOEXEC


def check_directory(path, uid, gid):
    fd = os.open('/', DIRECTORY)
    try:
        for part in path[1:].split('/'):
            next_fd = os.open(part, DIRECTORY, dir_fd=fd)
            os.close(fd)
            fd = next_fd
        entry = os.fstat(fd)
        if not stat.S_ISDIR(entry.st_mode) or (entry.st_uid, entry.st_gid) != (uid, gid):
            raise ValueError('directory')
        return fd, (entry.st_dev, entry.st_ino)
    except (OSError, ValueError):
        os.close(fd)
        raise


def check_name(path, uid, gid, identity):
    fd, current = check_directory(path, uid, gid)
    os.close(fd)
    if current != identity:
        raise ValueError('directory moved')


def valid_name(name):
    return isinstance(name, str) and name and name not in ('.', '..') and all(c not in name for c in ('/', '\\', '\0'))


def file_status(fd, name):
    try:
        entry = os.stat(name, dir_fd=fd, follow_symlinks=False)
        return 'present' if stat.S_ISREG(entry.st_mode) else 'unavailable'
    except FileNotFoundError:
        return 'missing'
    except OSError:
        return 'unavailable'


def run():
    op, path, uid, gid, filename, length = json.loads(sys.stdin.buffer.readline(65537))
    if uid == 0 or os.getresuid() != (uid, uid, uid) or os.getresgid() != (gid, gid, gid):
        raise ValueError('identity')
    if op == 'statuses':
        if not isinstance(filename, list) or len(filename) > 100 or not all(map(valid_name, filename)):
            raise ValueError('basename')
    elif not valid_name(filename):
        raise ValueError('basename')
    if op == 'write':
        if not 0 < length <= 8 * 1024 * 1024:
            raise ValueError('length')
        data = memoryview(sys.stdin.buffer.read(length + 1))
        if len(data) != length:
            raise ValueError('length')
    fd, identity = check_directory(path, uid, gid)
    try:
        if op in ('status', 'statuses'):
            result = file_status(fd, filename) if op == 'status' else json.dumps([file_status(fd, name) for name in filename])
            check_name(path, uid, gid, identity)
            return result
        if op != 'write':
            raise ValueError('operation')
        image = os.open('.', os.O_TMPFILE | os.O_WRONLY | os.O_CLOEXEC, 0o600, dir_fd=fd)
        try:
            while data:
                count = os.write(image, data)
                if count <= 0:
                    raise OSError('short write')
                data = data[count:]
            os.fchmod(image, 0o666)
            os.fsync(image)
            written = os.fstat(image)
            if (not stat.S_ISREG(written.st_mode) or written.st_nlink != 0
                    or (written.st_uid, written.st_gid) != (uid, gid)
                    or stat.S_IMODE(written.st_mode) != 0o666 or written.st_size != length):
                raise ValueError('image')
            check_name(path, uid, gid, identity)
            # linkat follows only the source, our own open anonymous inode. An existing
            # destination (including a dangling symlink) is never followed or replaced.
            os.link('/proc/self/fd/' + str(image), filename, dst_dir_fd=fd, follow_symlinks=True)
            check_name(path, uid, gid, identity)
            entry = os.stat(filename, dir_fd=fd, follow_symlinks=False)
            if (not stat.S_ISREG(entry.st_mode) or (entry.st_dev, entry.st_ino) != (written.st_dev, written.st_ino)
                    or (entry.st_uid, entry.st_gid) != (uid, gid) or stat.S_IMODE(entry.st_mode) != 0o666
                    or entry.st_size != length):
                raise ValueError('image moved')
            return 'written'
        finally:
            os.close(image)
    finally:
        os.close(fd)


try:
    print(run())
except (ValueError, OSError):
    print('unavailable')
`;

function worker(op, directory, uid, gid, filename, bytes, signal) {
  signal?.throwIfAborted();
  const header = Buffer.from(`${JSON.stringify([op, directory, uid, gid, filename, bytes?.length ?? 0])}\n`);
  return new Promise((resolve, reject) => {
    const child = spawn('/usr/bin/python3', ['-I', '-S', '-B', '-c', workerSource], {
      uid, gid, cwd: '/', env: {}, shell: false, stdio: ['pipe', 'pipe', 'ignore'],
    });
    let output = '';
    let failure;
    function fail(reason) {
      failure ??= { reason };
    }
    function stop(reason) {
      fail(reason);
      child.kill('SIGKILL');
    }
    const aborted = () => stop(signal.reason);
    const timeout = setTimeout(() => stop(new Error('desktop-timeout')), workerTimeout);
    signal?.addEventListener('abort', aborted, { once: true });
    child.on('error', () => fail(new Error('desktop-unavailable')));
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', chunk => {
      output += chunk;
      if (output.length > (op === 'statuses' ? 1900 : 32)) stop(new Error('desktop-unavailable'));
    });
    child.stdout.on('error', () => stop(new Error('desktop-unavailable')));
    child.stdin.on('error', () => stop(new Error('desktop-unavailable')));
    child.once('close', code => {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', aborted);
      if (failure) reject(failure.reason);
      else if (code !== 0) reject(new Error('desktop-unavailable'));
      else resolve(output.trim());
    });
    if (signal?.aborted) {
      aborted();
    } else {
      child.stdin.write(header);
      child.stdin.end(bytes);
    }
  });
}

function imageBasename(name, suffix) {
  const base = name.split(/[/\\]/u).at(-1).normalize('NFKC');
  const dot = base.lastIndexOf('.');
  const stem = (dot > 0 ? base.slice(0, dot) : base)
    .replace(/[^\p{L}\p{M}\p{N}_-]+/gu, '-')
    .replace(/^[^\p{L}\p{N}]+/u, '');
  const shortened = Array.from(stem).slice(0, 40).join('').replace(/[_-]+$/u, '');
  return `${shortened || 'image'}--${randomUUID()}.${suffix}`;
}

const validId = value => Number.isInteger(value) && value > 0 && value <= 0x7fffffff;

export function createDesktopSink({ directory, uid, gid }) {
  if (typeof directory !== 'string' || !isAbsolute(directory) || directory === '/' || directory.startsWith('//')
      || directory.endsWith('/') || directory.includes('\0') || normalize(directory) !== directory
      || Buffer.byteLength(directory) > 4095 || !validId(uid) || !validId(gid)) {
    throw new TypeError('Invalid desktop sink configuration');
  }

  // A list of previously synchronized images can request many statuses at once.
  let active = 0;
  const waiting = [];
  async function run(op, filename, bytes, signal) {
    signal?.throwIfAborted();
    if (active === 4) {
      await new Promise((resolve, reject) => {
        function enter() {
          signal?.removeEventListener('abort', aborted);
          resolve();
        }
        function aborted() {
          waiting.splice(waiting.indexOf(enter), 1);
          reject(signal.reason);
        }
        waiting.push(enter);
        signal?.addEventListener('abort', aborted, { once: true });
      });
    } else active++;
    try {
      return await worker(op, directory, uid, gid, filename, bytes, signal);
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  }

  return {
    async write({ name, mediaType, bytes, signal }) {
      signal?.throwIfAborted();
      if (process.platform !== 'linux') throw new Error('desktop-unavailable');
      const suffix = extension.get(mediaType);
      if (!suffix || typeof name !== 'string' || !name || name.length > 1024
          || (!types.isUint8Array(bytes) && !types.isArrayBuffer(bytes))
          || !bytes.byteLength || bytes.byteLength > maxImageBytes) {
        throw new TypeError('Invalid desktop image');
      }
      // Do not use the caller's id as a path component, or let later mutations change queued writes.
      const filename = imageBasename(name, suffix);
      if (!basenamePattern.test(filename)) throw new Error('desktop-unavailable');
      const payload = Buffer.from(types.isArrayBuffer(bytes) ? new Uint8Array(bytes) : bytes);
      const result = await run('write', filename, payload, signal);
      if (result !== 'written') throw new Error('desktop-unavailable');
      return filename;
    },

    async statuses(filenames, signal) {
      if (!filenames.length) return new Map();
      const names = [...new Set(filenames)].filter(name => typeof name === 'string' && basenamePattern.test(name));
      if (process.platform !== 'linux' || !names.length || names.length > 100) return new Map();
      try {
        const states = JSON.parse(await run('statuses', names, undefined, signal));
        if (!Array.isArray(states) || states.length !== names.length) return new Map();
        return new Map(names.map((name, index) => [name, states[index]]));
      } catch { return new Map(); }
    },

    async status(filename, signal) {
      if (process.platform !== 'linux' || typeof filename !== 'string' || !basenamePattern.test(filename)) {
        return 'unavailable';
      }
      try {
        const result = await run('status', filename, undefined, signal);
        return result === 'present' || result === 'missing' ? result : 'unavailable';
      } catch {
        return 'unavailable';
      }
    },
  };
}
