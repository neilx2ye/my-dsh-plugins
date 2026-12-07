import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Test the client factory's pure draft/contract helpers without a browser or live profile.
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
let factory;
new Function('window', source)({ __ModuleLoader__: { load(module) { factory = module.factory; } } });
const { memoryTopicName, memoryNotesResponse, memoryEditorAt, memoryEditorRead, memoryEditorRebase, memoryWriteBody } =
  factory(() => ({ createElement() {} })).__memoryNotes;

const doc = (text, revision = 'a', maxBytes = 6000) => ({ text, revision: revision.repeat(64), maxBytes });
const snap = (index, topic) => ({ ok: true, index, topics: [], history: [], ...(topic ? { topic } : {}) });

test('topic input is normalized to a portable lowercase NFC slug constrained by characters and bytes', () => {
  assert.equal(memoryTopicName('  新项目-BOT42  '), '新项目-bot42');
  assert.equal(memoryTopicName('e\u0301quipe'), 'équipe');
  for (const invalid of ['', '..', 'notes/2026', 'name.md', '-leading', 'a--b', 'Con', 'LPT¹', 'a'.repeat(49), '中'.repeat(33)]) {
    assert.equal(memoryTopicName(invalid), null, invalid);
  }
  assert.equal(memoryTopicName('中'.repeat(32)), '中'.repeat(32));
});

test('topic requests require the requested document and its opaque revision', () => {
  const index = doc('one');
  const topic = { ...doc('', 'b'), name: 'working-style' };
  assert.equal(memoryNotesResponse(snap(index), null).index, index);
  assert.equal(memoryNotesResponse(snap(index), 'working-style'), null);
  assert.equal(memoryNotesResponse(snap(index, topic), 'a-different-topic'), null);
  assert.equal(memoryNotesResponse(snap(index, topic), 'working-style').topic, topic);
  assert.equal(memoryNotesResponse(snap({ ...index, revision: 'not-a-revision' }), null), null);
});

test('an empty valid topic saves with its supplied expected revision, not the index revision', () => {
  const topic = { ...doc('', 'b'), name: 'work' };
  const editor = memoryEditorRead(memoryEditorAt('topic', 'work'), snap(doc('summary'), topic));
  assert.equal(memoryWriteBody('bot', editor), null);
  assert.deepEqual(memoryWriteBody('bot', { ...editor, draft: 'longer notes' }), {
    identityId: 'bot', topic: 'work', text: 'longer notes', expectedRevision: topic.revision,
  });
});

test('conflict read preserves the draft, blocks a stale save, and requires explicit rebase', () => {
  const original = doc('- first');
  const latest = doc('- first\n- external', 'b');
  const dirty = { ...memoryEditorRead(memoryEditorAt(), snap(original)), draft: '- first\n- mine' };
  const conflicted = memoryEditorRead({ ...dirty, refreshNeeded: true }, snap(latest));
  assert.equal(conflicted.draft, dirty.draft);
  assert.equal(conflicted.baseline, original);
  assert.equal(conflicted.conflict, latest);
  assert.equal(memoryWriteBody('bot', conflicted), null);
  assert.equal(memoryEditorRebase({ ...conflicted, loading: true }).baseline, original);
  const reviewed = memoryEditorRebase({ ...conflicted, draft: '- first\n- mine\n- external' });
  assert.equal(reviewed.conflict, null);
  assert.deepEqual(memoryWriteBody('bot', reviewed), { identityId: 'bot', text: reviewed.draft, expectedRevision: latest.revision });
});

test('a successful save adopts canonical text, and a fresh read can confirm a previously uncertain save', () => {
  const dirty = { ...memoryEditorRead(memoryEditorAt(), snap(doc('old\n'))), draft: 'new  \r\n\r\n' };
  const canonical = doc('new\n', 'b');
  const saved = memoryEditorRead(dirty, snap(canonical), true);
  assert.equal(saved.draft, 'new\n');
  assert.equal(memoryWriteBody('bot', saved), null);
  const refreshed = memoryEditorRead({ ...dirty, refreshNeeded: true }, snap(canonical));
  assert.equal(memoryWriteBody('bot', refreshed), null);
  assert.equal(refreshed.conflict, null);
});

test('save respects the UTF-8 budget and never treats history or topic lists as writable', () => {
  const index = memoryEditorRead(memoryEditorAt(), snap(doc('', 'c', 4)));
  assert.equal(memoryWriteBody('bot', { ...index, draft: '中  \r\n\r\n' }).text, '中  \r\n\r\n');
  assert.equal(memoryWriteBody('bot', { ...index, baseline: doc('', 'c', 3), draft: '中' }), null);
  assert.equal(memoryWriteBody('bot', { ...index, draft: '中文' }), null);
  assert.equal(memoryWriteBody('bot', { ...index, page: 'history', draft: 'edit' }), null);
  assert.equal(memoryWriteBody('bot', { ...index, page: 'topics', draft: 'edit' }), null);
});
