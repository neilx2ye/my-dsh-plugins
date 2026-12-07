import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rename, rm, stat, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { createMemoryRecord, isMemoryTopicName, MemoryConflict } from '../lib/memory-record.js';

async function fixture(t, maxBytes = 6000) {
  const root = await mkdtemp(join(tmpdir(), 'personal-memory-record-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const indexFile = join(root, 'legacy.md');
  const directory = join(root, 'managed');
  const options = { indexFile, directory, maxBytes };
  return { root, indexFile, directory, options, topicDir: join(directory, 'topics'), history: join(directory, 'history.json') };
}

function conflicts(promise) {
  return assert.rejects(promise, (error) => error instanceof MemoryConflict && error.code === 'memory-conflict');
}

test('construction and empty snapshot write nothing; existing index stays at its legacy path', async (t) => {
  const f = await fixture(t);
  const memory = createMemoryRecord(f.options);
  const blank = await memory.snapshot('release-notes');
  assert.equal(memory.read(), '');
  assert.equal(memory.maxBytes(), 6000);
  assert.deepEqual(memory.topicNames(), []);
  assert.deepEqual(await readdir(f.root), []);
  assert.match(blank.index.revision, /^[a-f0-9]{64}$/);
  assert.deepEqual(blank.topics, []);
  assert.equal(blank.topic.text, '');
  const fresh = await memory.replace({ text: 'Rules\r\n- Keep tests.', actor: 'user', expectedRevision: blank.index.revision });
  assert.equal(fresh.index.text, 'Rules\n- Keep tests.\n');
  assert.equal(fresh.index.notes, 1);
  assert.equal(await readFile(f.indexFile, 'utf8'), fresh.index.text);
  assert.equal(memory.read(), fresh.index.text);
  assert.equal(createMemoryRecord(f.options).read(), fresh.index.text);
  assert.deepEqual(await readdir(f.directory), ['history.json']);
  if (process.platform !== 'win32') {
    assert.equal((await stat(f.indexFile)).mode & 0o777, 0o600);
    assert.equal((await stat(f.history)).mode & 0o777, 0o600);
  }
});

test('prepend preserves existing prose and ignores stale timestamps and example code when deduplicating facts', async (t) => {
  const f = await fixture(t);
  const old = '# Owner notes\n\nHeader paragraph.\n\n```md\n- 2018-01-01 — This demo repeats\n```\n\n- 2018-01-01 · [release] — Keep a record\n- Existing fact\n\nFooter paragraph.\n';
  await writeFile(f.indexFile, old);
  const memory = createMemoryRecord(f.options);
  assert.equal((await memory.append({ note: ' Keep a  record ', label: 'other', actor: 'bot' })).saved, false);
  assert.equal(await readFile(f.indexFile, 'utf8'), old);
  const newer = await memory.append({ note: 'This demo repeats', actor: 'bot' });
  assert.equal(newer.saved, true);
  assert.equal(newer.target, null);
  const note = newer.text.split('\n').findLast((line) => /^- \d{4}-\d\d-\d\d — This demo repeats$/.test(line));
  assert.ok(note);
  assert.equal(newer.text.replace(`${note}\n`, ''), old);
  assert.ok(newer.text.indexOf(note) < newer.text.indexOf('Keep a record'));
  assert.equal((await memory.append({ note: 'Keep a', actor: 'bot' })).saved, true, 'a substring is not an exact duplicate');
  const history = (await memory.snapshot()).history;
  assert.equal(history[0].actor, 'bot');
  assert.equal(history[0].added, 1);
  assert.equal(history[0].removed, 0);
  assert.equal(Object.hasOwn(history[0], 'priorText'), false);
});

test('topic snapshots and searches are isolated, bounded, and case-insensitive', async (t) => {
  const f = await fixture(t, 100);
  const memory = createMemoryRecord(f.options);
  await memory.append({ note: 'Project defaults', actor: 'bot' });
  const draft = await memory.snapshot('项目-1');
  const long = `- ${'x'.repeat(300)}TARGET${'y'.repeat(310)}\n- Project backup\n`;
  const saved = await memory.replace({ topic: '项目-1', text: long, expectedRevision: draft.topic.revision, actor: 'user' });
  assert.equal(saved.topic.text, long);
  assert.ok(saved.topic.maxBytes > saved.index.maxBytes);
  assert.equal(saved.topics[0].bytes, Buffer.byteLength(long));
  assert.deepEqual(memory.topicNames(), ['项目-1']);
  assert.equal(memory.read().includes('Project backup'), false);
  assert.equal(Object.hasOwn(await memory.snapshot(), 'topic'), false);
  assert.deepEqual((await memory.search('pRoJeCt')).map(({ target }) => target), [null, '项目-1']);
  const matches = await memory.search('target', { topic: '项目-1', limit: 1 });
  assert.equal(matches.length, 1);
  assert.ok(matches[0].line.includes('TARGET'));
  assert.ok(matches[0].line.length <= 280);
  assert.deepEqual(await memory.search('target', { topic: null }), []);
  assert.deepEqual(await memory.search('', { limit: 0 }), []);
  assert.deepEqual(await memory.search('target', { topic: 'not-created' }), []);
});

test('same-path writes serialize across records and reject stale revisions or legacy expected text', async (t) => {
  const f = await fixture(t);
  const a = createMemoryRecord(f.options);
  const b = createMemoryRecord(f.options);
  const base = await a.snapshot();
  const first = a.replace({ text: '- First', expectedRevision: base.index.revision, actor: 'user' });
  const stale = b.replace({ text: '- Stale', expectedRevision: base.index.revision, actor: 'user' });
  const results = await Promise.allSettled([first, stale]);
  assert.equal(results[0].status, 'fulfilled');
  assert.equal(results[1].status, 'rejected');
  assert.equal(results[1].reason.code, 'memory-conflict');
  assert.equal(b.read(), '- First\n');
  await conflicts(a.replace({ text: '- No', expectedText: '', actor: 'user' }));
  await b.replace({ text: '- Legacy edit', expectedText: '- First\r\n', actor: 'user' });
  await Promise.all(Array.from({ length: 8 }, (_, i) => (i % 2 === 0 ? a : b).append({ note: `Concurrent ${i}`, actor: 'bot' })));
  const current = await a.snapshot();
  assert.equal(current.index.notes, 9);
  assert.equal(current.history.length, 10);
  const next = join(f.root, 'outside-writer.tmp');
  await writeFile(next, current.index.text);
  await rename(next, f.indexFile);
  await conflicts(a.replace({ text: '- Stale even with identical bytes', expectedRevision: current.index.revision, actor: 'user' }));
});

test('Undo is target-scoped, refuses later writes, and never removes the legacy index', async (t) => {
  const f = await fixture(t);
  const memory = createMemoryRecord(f.options);
  const one = (await memory.replace({ text: '- Index first', actor: 'user' })).history[0];
  const two = (await memory.replace({ topic: 'topic-1', text: '- Topic first', actor: 'bot' })).history[0];
  const three = (await memory.replace({ topic: 'topic-1', text: '- Topic revised', actor: 'user' })).history[0];
  assert.equal((await memory.snapshot()).history.find((row) => row.id === one.id).undoable, true);
  await conflicts(memory.undo(two.id));
  const topicUndo = await memory.undo(three.id);
  assert.equal(topicUndo.topic.name, 'topic-1');
  assert.equal(topicUndo.topic.text, '- Topic first\n');
  assert.equal(topicUndo.history[0].action, 'undo');
  await conflicts(memory.undo(two.id));
  const indexUndo = await memory.undo(one.id);
  assert.equal(indexUndo.index.text, '');
  assert.equal(await readFile(f.indexFile, 'utf8'), '');
  const created = (await memory.replace({ topic: 'topic-2', text: '- Created', actor: 'user' })).history[0];
  assert.equal(created.undoRemovesTopic, true);
  const absentTopic = await memory.undo(created.id);
  assert.equal(absentTopic.topic.text, '');
  assert.ok(absentTopic.topics.every(({ name }) => name !== 'topic-2'));
});

test('unconfirmed write-ahead intents are hidden and fence older Undo, even with identical memory', async (t) => {
  const f = await fixture(t);
  const memory = createMemoryRecord(f.options);
  const first = await memory.replace({ text: '- Original', actor: 'user' });
  const originalRow = first.history[0];
  const doc = JSON.parse(await readFile(f.history, 'utf8'));
  const stagedId = randomUUID();
  doc.rows.unshift({ id: stagedId, at: new Date().toISOString(), target: null, actor: 'bot', committed: false,
    priorExists: true, added: 1, removed: 1 });
  await writeFile(f.history, JSON.stringify(doc));
  const reopened = createMemoryRecord(f.options);
  const seen = await reopened.snapshot();
  assert.deepEqual(seen.history.map(({ id, undoable }) => ({ id, undoable })), [{ id: originalRow.id, undoable: false }]);
  await conflicts(reopened.undo(stagedId));
  await conflicts(reopened.undo(originalRow.id));
  assert.equal(await readFile(f.indexFile, 'utf8'), '- Original\n');
});

test('history does not retain recognizable credentials in private Undo data or its public metadata', async (t) => {
  const f = await fixture(t);
  const memory = createMemoryRecord(f.options);
  const value = 'sk-proj-fake_credential_do_not_use_1234';
  await assert.rejects(memory.append({ note: `api_key: ${value}`, actor: 'bot' }), { code: 'memory-secret' });
  assert.deepEqual(await readdir(f.root), []);
  const change = await memory.replace({ text: `- api_key: ${value}`, actor: 'user' });
  assert.equal(change.history[0].undoable, false);
  await conflicts(memory.undo(change.history[0].id));
  const removed = await memory.replace({ text: '- Safe now', actor: 'user' });
  assert.equal(removed.history[0].undoable, false);
  assert.ok(!JSON.stringify(removed.history).includes(value));
  assert.ok(!(await readFile(f.history, 'utf8')).includes(value));
});

test('path traversal and symlinked topics, directories and index files are refused without changing their targets', async (t) => {
  const f = await fixture(t);
  const memory = createMemoryRecord(f.options);
  const bad = ['../outside', 'sub/topic', '/absolute', 'a..b', '.dot', 'A', 'a--b', '-a', 'a-', 'nul', 'com1', '界'.repeat(33), 'a'.repeat(49), 'e\u0301'];
  for (const topic of bad) {
    assert.equal(isMemoryTopicName(topic), false, topic);
    await assert.rejects(memory.snapshot(topic), { code: 'memory-invalid-topic' });
  }
  assert.equal(isMemoryTopicName('é-1'), true);
  assert.equal(isMemoryTopicName('项目-1'), true);
  const outside = join(f.root, 'outside.md');
  await writeFile(outside, '- External content\n');
  await mkdir(f.topicDir, { recursive: true });
  await symlink(outside, join(f.topicDir, 'external.md'));
  assert.deepEqual((await memory.snapshot()).topics, []);
  await assert.rejects(memory.snapshot('external'), { code: 'memory-unsafe-path' });
  await assert.rejects(memory.append({ topic: 'external', note: 'No', actor: 'bot' }), { code: 'memory-unsafe-path' });
  await symlink(outside, f.indexFile);
  await assert.rejects(memory.snapshot(), { code: 'memory-unsafe-path' });
  assert.equal(await readFile(outside, 'utf8'), '- External content\n');
  const linkedRoot = join(f.root, 'linked-managed');
  await symlink(f.directory, linkedRoot, 'dir');
  const other = createMemoryRecord({ ...f.options, directory: linkedRoot, indexFile: join(f.root, 'second.md') });
  await assert.rejects(other.replace({ topic: 'outside', text: '- Refused', actor: 'user' }), { code: 'memory-unsafe-path' });
});

test('an explicit profile trust root fences existing symlink ancestors and recursive creation', async (t) => {
  const f = await fixture(t);
  const base = join(f.root, 'profile');
  const outside = join(f.root, 'escape');
  await mkdir(base);
  await mkdir(outside);
  await symlink(outside, join(base, 'identities'), 'dir');
  const record = createMemoryRecord({ ...f.options, directory: join(base, 'identities', 'bot', 'record'), managedRoot: base });
  await assert.rejects(record.append({ topic: 'x', note: 'Must not escape', actor: 'bot' }), { code: 'memory-unsafe-path' });
  assert.deepEqual(await readdir(outside), []);
  assert.throws(() => createMemoryRecord({ ...f.options, directory: outside, managedRoot: base }), { code: 'memory-unsafe-path' });
  const redirected = createMemoryRecord({ ...f.options, directory: join(base, 'known', 'record'), managedRoot: base });
  await redirected.append({ topic: 'legal', note: 'Inside the profile', actor: 'bot' });
  assert.equal((await redirected.snapshot('legal')).topic.name, 'legal');
});

test('oversized legacy index stays editable within the safe read cap and does not overflow prompt cache', async (t) => {
  const f = await fixture(t, 19);
  const old = `- First\n- ${'记'.repeat(40)}\n`;
  await writeFile(f.indexFile, old);
  const memory = createMemoryRecord(f.options);
  assert.equal(memory.read(), '- First\n');
  const before = await memory.snapshot();
  assert.equal(before.index.bytes, Buffer.byteLength(old));
  await assert.rejects(memory.append({ note: 'Cannot fit', actor: 'bot' }), /at most 19 bytes/);
  assert.equal(await readFile(f.indexFile, 'utf8'), old);
  const saved = await memory.replace({ text: '- New', expectedRevision: before.index.revision, actor: 'user' });
  assert.equal(saved.history[0].undoable, false);
  assert.equal(saved.index.text, '- New\n');
});

test('a separate snapshot failure after commit is reported as saved, not rejected', async (t) => {
  const f = await fixture(t);
  await mkdir(f.directory);
  const outside = join(f.root, 'wrong-directory');
  await mkdir(outside);
  await symlink(outside, f.topicDir, 'dir');
  const memory = createMemoryRecord(f.options);
  await assert.rejects(memory.replace({ text: '- Committed index', actor: 'user' }), { code: 'memory-committed' });
  assert.equal(await readFile(f.indexFile, 'utf8'), '- Committed index\n');
  assert.equal(memory.read(), '- Committed index\n');
  assert.deepEqual(await readdir(outside), []);
});

test('invalid or corrupt history fails closed and cannot overwrite the index', async (t) => {
  const f = await fixture(t);
  await mkdir(f.directory);
  await writeFile(f.indexFile, '- Original\n');
  await writeFile(f.history, '{not valid JSON');
  const memory = createMemoryRecord(f.options);
  assert.equal(memory.read(), '- Original\n');
  await assert.rejects(memory.replace({ text: '- Wrong', actor: 'user' }), { code: 'memory-history-invalid' });
  assert.equal(await readFile(f.indexFile, 'utf8'), '- Original\n');
  assert.equal(await readFile(f.history, 'utf8'), '{not valid JSON');
});
