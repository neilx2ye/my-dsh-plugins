/**
 * The per-Bot memory index remains at its legacy path. Topics and bounded,
 * owner-only Undo state live under the Host-managed memory directory.
 */
import { createHash, randomUUID } from 'node:crypto';
import { constants, lstatSync, openSync, closeSync, fstatSync, readSync, realpathSync } from 'node:fs';
import { lstat, mkdir, open, opendir, realpath, rename, unlink } from 'node:fs/promises';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { byteLength, countNotes, formatNote, normalizeMemoryText, replaceMemory } from './memory.js';

const TOPIC_BYTES = 20_000;
const MAX_DISK_TEXT = 128 * 1024;
const MAX_TOPICS = 32;
const MAX_DIRECTORY_ENTRIES = 512;
const HISTORY_BYTES = 1024 * 1024;
const MAX_HISTORY = 30;
const MAX_RESULTS = 60;
const MAX_EXCERPT = 280;
const MAX_QUERY = 256;
const HISTORY_VERSION = 1;
const NOFOLLOW = constants.O_NOFOLLOW ?? 0;
const READ_FLAGS = constants.O_RDONLY | NOFOLLOW | (constants.O_NONBLOCK ?? 0);
const SHA256 = /^[a-f0-9]{64}$/;
const SLUG = /^[\p{L}\p{N}]+(?:-[\p{L}\p{N}]+)*$/u;
const RESERVED = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])$/iu;
const actorOK = (actor) => actor === 'user' || actor === 'bot';
const absent = (error) => error?.code === 'ENOENT';
const digest = (value) => createHash('sha256').update(value).digest('hex');
const decoder = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });
const reference = (stat) => `${stat.dev}:${stat.ino}`;
const stamp = (stat) => `${reference(stat)}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`;
const missing = Object.freeze({ exists: false, raw: '', text: '', revision: digest('missing'), key: null });

class MemoryError extends Error {
  constructor(code, message, cause) {
    super(message, { cause });
    this.name = 'MemoryError';
    this.code = code;
  }
}

export class MemoryConflict extends Error {
  constructor(message = 'This memory has changed. Read it again before editing.') {
    super(message);
    this.name = 'MemoryConflict';
    this.code = 'memory-conflict';
  }
}

function unsafe() {
  return new MemoryError('memory-unsafe-path', 'Memory must be a regular file inside its configured directory, not a symlink.');
}

// This is intentionally conservative, not a secret detector. If either side of
// a change resembles a credential, history keeps counts only and cannot Undo.
function looksSecret(text) {
  return /-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(text) ||
    /\b(?:sk-(?:proj-|ant-)?[\w-]{16,}|gh[pousr]_[\w]{16,}|github_pat_[\w]{16,}|xox[baprs]-[\w-]{12,}|AIza[\w-]{20,}|(?:AKIA|ASIA)[A-Z0-9]{16}|eyJ[\w-]{8,}\.[\w-]{8,}\.[\w-]{8,})\b/u.test(text) ||
    /\b(?:token|password|passwd|secret|(?:api|access)[ _-]?key)\s*(?:[:=]|\bis\b)\s*["'`]?\S{4,}/iu.test(text) ||
    /\bBearer\s+[\w.\-+/=]{12,}/iu.test(text);
}

/** Canonical NFC lowercase letters/numbers with single hyphens, ≤48 characters and ≤96 UTF-8 bytes. */
export function isMemoryTopicName(value) {
  return typeof value === 'string' && value.length <= 96 && Array.from(value).length <= 48 && byteLength(value) <= 96 &&
    value === value.normalize('NFC') && value === value.toLowerCase() && SLUG.test(value) &&
    !RESERVED.test(value) && !looksSecret(value);
}

function topicKey(value) {
  if (value === undefined || value === null) return null;
  if (!isMemoryTopicName(value)) throw new MemoryError('memory-invalid-topic', 'Use a lowercase topic name with letters, numbers and single hyphens.');
  return value;
}

function requireActor(value) {
  if (!actorOK(value)) throw new MemoryError('memory-invalid-actor', 'Memory actor must be user or bot.');
}

function verifyFile(stat, max) {
  if (!stat.isFile()) throw unsafe();
  if (stat.size > BigInt(max)) throw new MemoryError('memory-too-large', `The memory file exceeds the safe ${max}-byte read limit.`);
}

function decoded(bytes, stat) {
  let raw;
  try { raw = decoder.decode(bytes); }
  catch (error) { throw new MemoryError('memory-invalid-text', 'The memory file is not valid UTF-8.', error); }
  return { exists: true, raw, text: normalizeMemoryText(raw), key: reference(stat),
    revision: createHash('sha256').update(stamp(stat)).update('\0').update(bytes).digest('hex') };
}

/** Always bound the read, including a file that grows between stat and read. */
function readDiskSync(path, max) {
  let fd;
  try {
    const initial = lstatSync(path, { bigint: true });
    verifyFile(initial, max);
    fd = openSync(path, READ_FLAGS);
    const stat = fstatSync(fd, { bigint: true });
    verifyFile(stat, max);
    if (reference(stat) !== reference(initial)) throw new MemoryConflict();
    const bytes = Buffer.allocUnsafe(Number(stat.size) + 1);
    let size = 0;
    while (size < bytes.length) {
      const n = readSync(fd, bytes, size, bytes.length - size, size);
      if (n === 0) break;
      size += n;
    }
    if (BigInt(size) !== stat.size || stamp(fstatSync(fd, { bigint: true })) !== stamp(stat)) throw new MemoryConflict();
    return decoded(bytes.subarray(0, size), stat);
  } catch (error) {
    if (absent(error) && fd === undefined) return missing;
    if (error?.code === 'ELOOP') throw unsafe();
    throw error;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

async function readDisk(path, max) {
  let handle;
  try {
    const initial = await lstat(path, { bigint: true });
    verifyFile(initial, max);
    handle = await open(path, READ_FLAGS);
    const stat = await handle.stat({ bigint: true });
    verifyFile(stat, max);
    if (reference(stat) !== reference(initial)) throw new MemoryConflict();
    const bytes = Buffer.allocUnsafe(Number(stat.size) + 1);
    let size = 0;
    while (size < bytes.length) {
      const { bytesRead } = await handle.read(bytes, size, bytes.length - size, size);
      if (bytesRead === 0) break;
      size += bytesRead;
    }
    if (BigInt(size) !== stat.size || stamp(await handle.stat({ bigint: true })) !== stamp(stat)) throw new MemoryConflict();
    return decoded(bytes.subarray(0, size), stat);
  } catch (error) {
    if (absent(error) && handle === undefined) return missing;
    if (error?.code === 'ELOOP') throw unsafe();
    throw error;
  } finally {
    if (handle !== undefined) await handle.close();
  }
}

async function ensureDirectory(path, create, recursive = false) {
  try {
    if (!(await lstat(path)).isDirectory()) throw unsafe();
    return true;
  } catch (error) {
    if (!absent(error)) throw error;
    if (!create) return false;
    try { await mkdir(path, { mode: 0o700, recursive }); }
    catch (error) { if (error?.code !== 'EEXIST') throw error; }
    if (!(await lstat(path)).isDirectory()) throw unsafe();
    return true;
  }
}

// Resolve the existing parent, not the last component. This serializes aliases
// of a configured path without following a symlink on a managed file. The queue
// is process-local. A guarded pre-rename read catches ordinary outside edits;
// concurrent uncooperative processes are not a filesystem transaction.
function lockPath(path) {
  try { return join(realpathSync(dirname(path)), basename(path)); }
  catch (error) {
    const parent = dirname(path);
    return absent(error) && parent !== path ? join(lockPath(parent), basename(path)) : path;
  }
}
const pathCase = (path) => process.platform === 'win32' ? path.toLowerCase() : path;
const samePath = (a, b) => pathCase(a) === pathCase(b);
function within(root, path) {
  const child = relative(root, path);
  return child !== '..' && !child.startsWith(`..${sep}`) && !isAbsolute(child);
}
const queues = new Map();
const indexCaches = new Map();
const cacheFinalizer = new FinalizationRegistry(({ path, reference }) => {
  if (indexCaches.get(path) === reference) indexCaches.delete(path);
});

function cacheAt(path, initialize) {
  const current = indexCaches.get(path)?.deref();
  if (current) return current;
  const cache = { value: initialize() };
  const reference = new WeakRef(cache);
  indexCaches.set(path, reference);
  cacheFinalizer.register(cache, { path, reference });
  return cache;
}

function ordered(paths, op) {
  const run = Promise.all(paths.map((path) => queues.get(path))).then(op);
  const tail = run.then(() => undefined, () => undefined);
  for (const path of paths) queues.set(path, tail);
  return run.finally(() => {
    for (const path of paths) if (queues.get(path) === tail) queues.delete(path);
  });
}

async function guardedWrite(path, text, before, max, prepare) {
  await prepare(true);
  const temp = join(dirname(path), `.memory-${randomUUID()}.tmp`);
  let staged = false;
  try {
    const handle = await open(temp, 'wx', 0o600);
    staged = true;
    let key;
    try {
      await handle.writeFile(text, 'utf8');
      await handle.sync();
      key = reference(await handle.stat({ bigint: true }));
    } finally {
      await handle.close();
    }
    if (!(await prepare(false)) || (await readDisk(path, max)).revision !== before.revision) throw new MemoryConflict();
    await rename(temp, path);
    staged = false;
    return key;
  } finally {
    if (staged) await unlink(temp).catch(() => undefined);
  }
}

function historyState(disk) {
  if (!disk.exists) return [];
  let doc;
  try { doc = JSON.parse(disk.raw); }
  catch (error) { throw new MemoryError('memory-history-invalid', 'The memory history is unreadable; no changes were written.', error); }
  if (doc?.version !== HISTORY_VERSION || !Array.isArray(doc.rows) || doc.rows.length > MAX_HISTORY) {
    throw new MemoryError('memory-history-invalid', 'The memory history format is unsupported; no changes were written.');
  }
  const ids = new Set();
  const rows = [];
  for (const row of doc.rows) {
    const revisionOK = row?.committed === false || (typeof row?.afterRevision === 'string' && SHA256.test(row.afterRevision));
    if (typeof row?.id !== 'string' || !/^[a-f0-9-]{36}$/.test(row.id) || ids.has(row.id) ||
        typeof row.at !== 'string' || !Number.isFinite(Date.parse(row.at)) || !actorOK(row.actor) ||
        (row.target !== null && !isMemoryTopicName(row.target)) || typeof row.committed !== 'boolean' || !revisionOK ||
        typeof row.priorExists !== 'boolean' || [row.added, row.removed].some((n) => !Number.isSafeInteger(n) || n < 0) ||
        (row.priorText !== undefined && (typeof row.priorText !== 'string' || byteLength(row.priorText) > MAX_DISK_TEXT))) {
      throw new MemoryError('memory-history-invalid', 'The memory history contains an invalid record; no changes were written.');
    }
    ids.add(row.id);
    // Do not preserve unknown fields or credential-looking private history text.
    rows.push({ id: row.id, at: row.at, actor: row.actor, target: row.target, committed: row.committed,
      priorExists: row.priorExists, added: row.added, removed: row.removed,
      ...(row.action === 'undo' ? { action: 'undo' } : {}),
      ...(row.committed ? { afterRevision: row.afterRevision } : {}),
      ...(row.committed && typeof row.priorText === 'string' && !looksSecret(row.priorText) ? { priorText: row.priorText } : {}) });
  }
  return rows;
}

function encodedHistory(input) {
  const rows = input.slice(0, MAX_HISTORY);
  do {
    const text = `${JSON.stringify({ version: HISTORY_VERSION, rows })}\n`;
    if (byteLength(text) <= HISTORY_BYTES) return text;
    rows.pop();
  } while (rows.length > 0);
  throw new MemoryError('memory-history-too-large', 'The history record exceeds its storage limit.');
}

function lineBag(text) {
  const bag = new Map();
  for (const line of text.split('\n')) {
    if (line.trim() !== '') bag.set(line, (bag.get(line) ?? 0) + 1);
  }
  return bag;
}
function lineDelta(before, after) {
  const difference = (a, b) => [...a].reduce((n, [line, count]) => n + Math.max(0, count - (b.get(line) ?? 0)), 0);
  const a = lineBag(before);
  const b = lineBag(after);
  return { added: difference(b, a), removed: difference(a, b) };
}

/** Lines in Markdown code fences are examples, not facts to deduplicate against. */
function factSlots(lines) {
  const notes = [];
  let fence = null;
  for (const [i, line] of lines.entries()) {
    const marker = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (marker && fence === null) { fence = { at: i, glyph: marker[1][0], size: marker[1].length }; continue; }
    if (fence !== null) {
      if (marker && marker[1][0] === fence.glyph && marker[1].length >= fence.size && marker[2].trim() === '') fence = null;
      continue;
    }
    if (line.startsWith('- ')) notes.push(i);
  }
  return { notes, unclosed: fence?.at };
}
const normalizedFact = (line) => line.replace(/^\s*-\s+/, '')
  .replace(/^\d{4}-\d{2}-\d{2}(?:\s*·\s*\[[^\]]*\])?(?:\s*(?:—|–|:|-|\|)\s*|\s+)/u, '')
  .replace(/\s+/gu, ' ').trim();

function prependFact(current, note, label, max) {
  const line = formatNote(note, label);
  const fact = normalizedFact(line);
  const lines = current.trimEnd().split('\n');
  const { notes, unclosed } = factSlots(lines);
  if (notes.some((i) => normalizedFact(lines[i]) === fact)) return null;
  const at = notes[0] ?? unclosed;
  if (at === undefined) return replaceMemory(current === '' ? line : `${current}\n${line}`, max);
  lines.splice(at, 0, line);
  return replaceMemory(lines.join('\n'), max);
}

function promptPrefix(text, maxBytes) {
  const bytes = Buffer.from(text);
  if (bytes.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end -= 1;
  const prefix = bytes.subarray(0, end).toString('utf8');
  const newline = prefix.lastIndexOf('\n');
  return newline < 0 ? prefix : prefix.slice(0, newline + 1);
}

function excerpt(line, index) {
  if (line.length <= MAX_EXCERPT) return line;
  let start = Math.max(0, index - Math.floor(MAX_EXCERPT / 3));
  let end = Math.min(line.length, start + MAX_EXCERPT - 2);
  // Do not create broken UTF-16 surrogate halves in a preview.
  if (/[\udc00-\udfff]/.test(line[start] ?? '')) start -= 1;
  if (/[\ud800-\udbff]/.test(line[end - 1] ?? '')) end -= 1;
  return `${start > 0 ? '…' : ''}${line.slice(start, end)}${end < line.length ? '…' : ''}`;
}

/**
 * Crash boundary: write an invisible intent to History before changing text;
 * only after we verify the replacement do we promote the intent with its final
 * revision and optional Undo text. Intents surviving a crash are never exposed
 * or automatically promoted, and fence off older Undo for that same target.
 * The memory file remains authoritative. A history-promotion failure after the
 * file commit does not roll back or report the successful text write as failed.
 */
export function createMemoryRecord({ indexFile, directory, managedRoot, maxBytes, log }) {
  if (typeof indexFile !== 'string' || !indexFile || typeof directory !== 'string' || !directory ||
      (managedRoot !== undefined && (typeof managedRoot !== 'string' || !managedRoot)) ||
      !Number.isSafeInteger(maxBytes) || maxBytes < 1 || maxBytes > MAX_DISK_TEXT) {
    throw new TypeError('Expected memory file paths and a positive, bounded maxBytes.');
  }
  const index = resolve(indexFile);
  const managed = resolve(directory);
  const topics = join(managed, 'topics');
  const history = join(managed, 'history.json');
  // Ancestors outside this Host-supplied trust root may themselves be an
  // explicit supported alias (for instance a user relocating DSH_HOME).
  // Inside the root, every component must be a real, unaliased directory.
  const anchor = resolve(managedRoot ?? dirname(managed));
  if (!within(anchor, managed)) throw unsafe();
  const expectedAnchor = lockPath(anchor);
  const suffix = relative(anchor, managed).split(sep).filter(Boolean);
  const indexKey = pathCase(lockPath(index));
  const lockKeys = [...new Set([indexKey, pathCase(lockPath(managed))])];
  if (samePath(indexKey, lockPath(history)) || within(pathCase(lockPath(topics)), indexKey)) {
    throw new TypeError('The index cannot use a managed history or topic path.');
  }
  function warn(message, error) {
    try {
      if (typeof log === 'function') log(message, error);
      else log?.warn?.(message, error);
    } catch { /* Diagnostics cannot alter file commit semantics. */ }
  }
  const cache = cacheAt(indexKey, () => {
    try { return readDiskSync(index, MAX_DISK_TEXT).text; }
    catch (error) { warn('Memory index could not be loaded for the prompt.', error); return ''; }
  });
  let cachedNames = [];

  const budget = (target) => target === null ? maxBytes : TOPIC_BYTES;
  async function rootReady(create) {
    if (!(await ensureDirectory(anchor, create, true))) return false;
    if (!samePath(await realpath(anchor), expectedAnchor)) throw unsafe();
    let path = anchor;
    for (const name of suffix) {
      path = join(path, name);
      if (!(await ensureDirectory(path, create))) return false;
    }
    return true;
  }
  const topicsReady = async (create) => await rootReady(create) && ensureDirectory(topics, create);
  const indexReady = async (create) => {
    if (create) await mkdir(dirname(index), { recursive: true, mode: 0o700 });
    return true;
  };
  const pathOf = (target) => target === null ? index : join(topics, `${target}.md`);
  const prepareFor = (target) => target === null ? indexReady : topicsReady;
  async function readTarget(target) {
    if (!(await prepareFor(target)(false))) return missing;
    const disk = await readDisk(pathOf(target), MAX_DISK_TEXT);
    if (target === null) cache.value = disk.text;
    return disk;
  }
  async function readHistory() {
    const disk = await rootReady(false) ? await readDisk(history, HISTORY_BYTES) : missing;
    return { disk, rows: historyState(disk) };
  }

  async function names() {
    if (!(await topicsReady(false))) return (cachedNames = []);
    const dir = await opendir(topics);
    const found = [];
    let scanned = 0;
    for await (const entry of dir) {
      if (++scanned > MAX_DIRECTORY_ENTRIES) throw new MemoryError('memory-topic-limit', 'The memory directory contains too many entries.');
      if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
      const name = entry.name.slice(0, -3);
      if (!isMemoryTopicName(name)) continue;
      if (found.length >= MAX_TOPICS) throw new MemoryError('memory-topic-limit', `The memory directory contains more than ${MAX_TOPICS} topics.`);
      found.push(name);
    }
    return (cachedNames = found.sort());
  }

  const summary = (disk) => ({ text: disk.text, bytes: byteLength(disk.text), notes: countNotes(disk.text), revision: disk.revision });
  async function snapshotAt(target) {
    const [main, list, historyRead] = await Promise.all([readTarget(null), names(), readHistory()]);
    const viewed = new Map([[null, main]]);
    const headings = [];
    for (const name of list) {
      try {
        const disk = await readTarget(name);
        if (!disk.exists) continue;
        viewed.set(name, disk);
        headings.push({ name, bytes: byteLength(disk.text), notes: countNotes(disk.text) });
      } catch (error) {
        if (name === target) throw error;
        warn('An unreadable memory topic was omitted from the list.', error);
      }
    }
    const active = target === null ? undefined : (viewed.get(target) ?? await readTarget(target));
    const seen = new Set();
    const publicHistory = [];
    for (const row of historyRead.rows) {
      const latest = !seen.has(row.target);
      seen.add(row.target);
      if (!row.committed) continue;
      const canUndo = latest && row.priorText !== undefined && byteLength(row.priorText) <= budget(row.target);
      // Topic deletion also has an exact revision; probe a missing name rather
      // than assuming a symlink or unreadable file omitted above is absent.
      const current = canUndo ? (viewed.get(row.target) ?? (row.target === target ? active : undefined) ??
        await readTarget(row.target).catch(() => undefined)) : undefined;
      const undoable = current?.revision === row.afterRevision;
      publicHistory.push({ id: row.id, at: row.at, actor: row.actor, target: row.target, undoable,
        added: row.added, removed: row.removed,
        ...(row.action === 'undo' ? { action: 'undo' } : {}),
        ...(undoable && row.target !== null && !row.priorExists ? { undoRemovesTopic: true } : {}) });
    }
    return { index: { ...summary(main), maxBytes }, topics: headings, history: publicHistory,
      ...(active === undefined ? {} : { topic: { name: target, text: active.text, maxBytes: TOPIC_BYTES, revision: active.revision } }) };
  }

  async function change(target, before, text, actor, previous = undefined, action = undefined) {
    const deleting = text === null;
    if (deleting && target === null) throw new TypeError('The memory index is never deleted.');
    if (deleting ? !before.exists : text === before.text) return false;
    if (!deleting && target !== null && !before.exists && (await names()).length >= MAX_TOPICS) {
      throw new MemoryError('memory-topic-limit', `A Bot can have at most ${MAX_TOPICS} memory topics.`);
    }
    const { disk, rows } = previous ?? await readHistory();
    const at = new Date().toISOString();
    const row = { id: randomUUID(), at, actor, target, committed: false, priorExists: before.exists,
      ...lineDelta(before.text, text ?? ''), ...(action === 'undo' ? { action } : {}) };
    // Do not put even private Undo snapshots into an unconfirmed intent.
    const stagedText = encodedHistory([row, ...rows]);
    const stagedKey = await guardedWrite(history, stagedText, disk, HISTORY_BYTES, rootReady);
    let writtenKey;
    if (deleting) {
      if ((await readTarget(target)).revision !== before.revision) throw new MemoryConflict();
      await unlink(pathOf(target));
    } else {
      writtenKey = await guardedWrite(pathOf(target), text, before, MAX_DISK_TEXT, prepareFor(target));
    }
    // A concurrent outside writer or failed promotion leaves the intent in
    // place. No later Undo can mistake an uncertain write for a committed one.
    try {
      const refreshed = await readTarget(target);
      const stagedDisk = await rootReady(false) ? await readDisk(history, HISTORY_BYTES) : missing;
      if (stagedDisk.key !== stagedKey || stagedDisk.raw !== stagedText ||
          (deleting ? refreshed.exists : refreshed.key !== writtenKey || refreshed.raw !== text)) {
        throw new MemoryConflict('The memory changed again before history could be confirmed.');
      }
      const canKeep = byteLength(before.text) <= budget(target) && !looksSecret(before.text) && !looksSecret(text ?? '');
      const fresh = { ...row, committed: true, afterRevision: refreshed.revision, ...(canKeep ? { priorText: before.text } : {}) };
      await guardedWrite(history, encodedHistory([fresh, ...rows]), stagedDisk, HISTORY_BYTES, rootReady);
    } catch (error) {
      warn('Memory text was saved, but its history could not be confirmed.', error);
    }
    return true;
  }

  /** An independent reader failure after the authoritative text commit is not a rejected write. */
  async function afterChange(saved, readResult) {
    try { return await readResult(); }
    catch (error) {
      if (!saved) throw error;
      throw new MemoryError('memory-committed', 'Memory was saved, but the updated view could not be loaded. Refresh before editing again.', error);
    }
  }
  const run = (work) => ordered(lockKeys, work);
  return {
    read: () => promptPrefix(cache.value, maxBytes),
    maxBytes: () => maxBytes,
    topicNames: () => [...cachedNames],
    snapshot(topic) {
      return run(() => snapshotAt(topicKey(topic)));
    },
    replace({ topic, text, expectedRevision, expectedText, actor }) {
      return run(async () => {
        const target = topicKey(topic);
        requireActor(actor);
        if (typeof text !== 'string' || (expectedText !== undefined && typeof expectedText !== 'string')) {
          throw new MemoryError('memory-invalid-text', 'Memory text and any expected text must be strings.');
        }
        const before = await readTarget(target);
        if ((expectedRevision !== undefined && expectedRevision !== before.revision) ||
            (expectedText !== undefined && normalizeMemoryText(expectedText) !== before.text)) throw new MemoryConflict();
        const saved = await change(target, before, replaceMemory(text, budget(target)), actor);
        return afterChange(saved, () => snapshotAt(target));
      });
    },
    append({ topic, note, label, actor }) {
      return run(async () => {
        const target = topicKey(topic);
        requireActor(actor);
        if (typeof note !== 'string' || (label !== undefined && typeof label !== 'string')) {
          throw new MemoryError('memory-invalid-text', 'A memory note and its optional label must be text.');
        }
        if (actor === 'bot' && (looksSecret(note) || (label !== undefined && looksSecret(label)))) {
          throw new MemoryError('memory-secret', 'This note appears to contain a credential and was not added.');
        }
        const before = await readTarget(target);
        const next = prependFact(before.text, note, label, budget(target));
        const saved = next !== null && await change(target, before, next, actor);
        return afterChange(saved, async () => {
          const current = await readTarget(target);
          if (target !== null && saved) await names();
          return { saved, ...summary(current), target };
        });
      });
    },
    undo(changeId) {
      return run(async () => {
        const previous = await readHistory();
        const found = previous.rows.find((row) => row.id === changeId);
        if (!found?.committed || found.priorText === undefined) throw new MemoryConflict('This change cannot be undone.');
        const target = found.target;
        const current = await readTarget(target);
        if (previous.rows.find((row) => row.target === target) !== found || current.revision !== found.afterRevision ||
            byteLength(found.priorText) > budget(target)) throw new MemoryConflict('A later memory change prevents undo.');
        const next = target !== null && !found.priorExists ? null : found.priorText;
        const saved = await change(target, current, next, 'user', previous, 'undo');
        return afterChange(saved, () => snapshotAt(target));
      });
    },
    search(query = '', options = {}) {
      return run(async () => {
        if (typeof query !== 'string' || query.length > MAX_QUERY) throw new MemoryError('memory-invalid-query', `Use a search query of up to ${MAX_QUERY} characters.`);
        const needle = query.trim().toLowerCase();
        const limit = options.limit === undefined ? 40 : Math.max(0, Math.min(MAX_RESULTS, Number.isSafeInteger(options.limit) ? options.limit : 40));
        if (limit === 0) return [];
        const only = Object.hasOwn(options, 'topic') && options.topic !== undefined;
        const targets = only ? [topicKey(options.topic)] : [null, ...(await names())];
        const results = [];
        for (const target of targets) {
          let disk;
          try { disk = await readTarget(target); }
          catch (error) {
            if (only || target === null) throw error;
            warn('An unreadable memory topic was skipped in search.', error);
            continue;
          }
          for (const raw of disk.text.split('\n')) {
            const line = raw.trim();
            if (line === '') continue;
            const index = line.toLowerCase().indexOf(needle);
            if (index < 0) continue;
            results.push({ target, line: excerpt(line, index) });
            if (results.length === limit) return results;
          }
        }
        return results;
      });
    },
  };
}
