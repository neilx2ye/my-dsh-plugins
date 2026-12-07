import assert from 'node:assert/strict';
import test from 'node:test';

import {
  Config,
  DEFAULT_IDENTITY,
  DEFAULT_MEMORY_POLICY,
  composeIdentitySection,
  composeMemorySection,
  createManagedIdentity,
  mergeIdentity,
  mergeMemoryPolicy,
  normalizeIdentity,
  parseConfig,
  serializeIdentity,
} from '../lib/identity.js';
import { resolveIdentityPaths } from '../lib/paths.js';

test('an empty config becomes one legacy identity with the original home', () => {
  const settings = parseConfig(undefined);
  assert.equal(settings.identities.length, 1);
  const identity = settings.identities[0];
  assert.equal(identity.id, 'default');
  assert.equal(identity.name, DEFAULT_IDENTITY.name);
  assert.deepEqual(settings.memory, DEFAULT_MEMORY_POLICY);
  assert.deepEqual(resolveIdentityPaths(identity, '/data'), {
    root: '/data/identities/default',
    home: '/data/home',
    memoryFile: '/data/memory.md',
  });
});

test('the single-identity shape maps home and memory paths onto the legacy identity', () => {
  const settings = parseConfig({
    identity: { name: 'Ada', role: 'assistant' },
    home: { directory: '/srv/ada-home' },
    memory: { file: '/srv/ada.md', includeInPrompt: false, maxBytes: 7000 },
  });
  assert.equal(settings.identities.length, 1);
  assert.equal(settings.identities[0].id, 'default');
  assert.equal(settings.identities[0].home, '/srv/ada-home');
  assert.equal(settings.identities[0].memoryFile, '/srv/ada.md');
  assert.deepEqual(settings.memory, { includeInPrompt: false, maxBytes: 7000 });
  assert.deepEqual(resolveIdentityPaths(settings.identities[0], '/data'), {
    root: '/data/identities/default',
    home: '/srv/ada-home',
    memoryFile: '/srv/ada.md',
  });
});

test('multiple identities get generated ids and per-identity homes', () => {
  const settings = parseConfig({
    identities: [{ name: 'Ada' }, { name: 'Mira' }, { name: 'Mira' }],
    memory: { maxBytes: 8000 },
  });
  assert.deepEqual(settings.identities.map((identity) => identity.id), ['ada', 'mira', 'mira-2']);
  assert.deepEqual(resolveIdentityPaths(settings.identities[1], '/data'), {
    root: '/data/identities/mira',
    home: '/data/identities/mira/home',
    memoryFile: '/data/identities/mira/memory.md',
  });
  assert.equal(settings.memory.maxBytes, 8000);
});

test('explicit ids are validated and must be unique', () => {
  assert.equal(normalizeIdentity({ name: 'One', id: 'agent-1' }).id, 'agent-1');
  assert.throws(() => normalizeIdentity({ name: 'One', id: 'Bad ID' }), /must be lowercase letters/);
  assert.throws(
    () => parseConfig({ identities: [{ id: 'same', name: 'One' }, { id: 'same', name: 'Two' }] }),
    /duplicate identity id "same"/,
  );
  assert.deepEqual(parseConfig({ identities: [] }).identities, []);
});

test('identity fields are trimmed and validated with their config path', () => {
  const settings = parseConfig({ identities: [{ name: '  Ada  ', role: ' Assistant ', accent: '#AABBCC', avatar: ' 🜂 ' }] });
  assert.deepEqual(settings.identities[0], {
    id: 'ada',
    name: 'Ada',
    role: 'Assistant',
    userName: '',
    persona: '',
    accent: '#aabbcc',
    avatar: '🜂',
    home: '',
    memoryFile: '',
  });
  assert.throws(() => parseConfig({ identities: [{ name: '  ' }] }), /identity.name must not be empty/);
  assert.throws(() => parseConfig({ identities: [{ name: 'X', accent: 'violet' }] }), /must be a #rrggbb colour/);
  assert.throws(() => parseConfig({ identities: [{ name: 'X', home: 'relative/dir' }] }), /absolute path or start with ~/);
  assert.throws(() => parseConfig({ memory: { maxBytes: 10 } }), /memory.maxBytes must be an integer between/);
});

test('the Host config schema returns normalized values and issues', () => {
  const valid = Config['~standard'].validate({ identities: [{ name: 'Ada' }] });
  assert.equal(valid.value.identities[0].name, 'Ada');

  const invalid = Config['~standard'].validate({ identities: [{ name: '' }] });
  assert.ok(Array.isArray(invalid.issues));
  assert.match(invalid.issues[0].message, /name must not be empty/);
});

test('autoOpen defaults to true and rejects a non-boolean value', () => {
  assert.equal(parseConfig({}).autoOpen, true);
  assert.equal(parseConfig({ autoOpen: false }).autoOpen, false);
  assert.throws(() => parseConfig({ autoOpen: 'yes' }), /autoOpen must be a boolean/);
});

test('manager-created identities cannot reuse a retired id, including names sharing a slug', () => {
  const first = createManagedIdentity({ name: '小满', id: 'agent', home: '/custom', memoryFile: '/custom.md' });
  const sameNameAfterDeletingFirst = createManagedIdentity({ name: '小满', id: first.id });
  const anotherNonLatinName = createManagedIdentity({ name: '小雪' });
  for (const id of [first.id, sameNameAfterDeletingFirst.id, anotherNonLatinName.id]) {
    assert.match(id, /^agent-[a-f0-9]{32}$/);
  }
  assert.equal(new Set([first.id, sameNameAfterDeletingFirst.id, anotherNonLatinName.id]).size, 3);
  assert.notEqual(createManagedIdentity({ name: 'Ada' }).id, createManagedIdentity({ name: 'Ada' }).id);
  assert.equal(first.name, '小满');
  assert.equal(first.home, '');
  assert.equal(first.memoryFile, '');
  assert.equal(mergeIdentity(first, { name: 'Renamed' }).id, first.id);
  assert.equal(parseConfig({ identities: [serializeIdentity(first)] }).identities[0].id, first.id);
  assert.equal(parseConfig({ identities: [{ name: '小满' }] }).identities[0].id, 'agent');
});

test('a page edit merges over one identity and preserves its paths', () => {
  const current = parseConfig({ identities: [{ id: 'mira', name: 'Mira', home: '/srv/mira', memoryFile: '/srv/mira.md' }] }).identities[0];
  const next = mergeIdentity(current, { name: 'Mira Chen', userName: 'Sam', role: 'coach' });
  assert.equal(next.id, 'mira');
  assert.equal(next.name, 'Mira Chen');
  assert.equal(next.userName, 'Sam');
  assert.equal(next.home, '/srv/mira');
  assert.equal(next.memoryFile, '/srv/mira.md');
  assert.throws(() => mergeIdentity(current, { accent: 'red' }), /accent/);
});

test('serializeIdentity writes only the config fields', () => {
  const identity = parseConfig({ identities: [{ name: 'Ada' }] }).identities[0];
  assert.deepEqual(serializeIdentity(identity), {
    id: 'ada',
    name: 'Ada',
    role: 'personal assistant',
    userName: '',
    persona: '',
    accent: '#5b5bd6',
    avatar: '',
    home: '',
    memoryFile: '',
  });
});

test('memory policy edits keep the budget bounds', () => {
  assert.deepEqual(mergeMemoryPolicy({ includeInPrompt: true, maxBytes: 6000 }, { includeInPrompt: false, maxBytes: 9000 }), {
    includeInPrompt: false,
    maxBytes: 9000,
  });
  assert.throws(() => mergeMemoryPolicy({}, { maxBytes: 10 }), /must be an integer between/);
});

test('the identity section names one identity and explains the shared profile', () => {
  const single = composeIdentitySection({ ...DEFAULT_IDENTITY, name: 'Mira', userName: 'Sam', role: 'assistant', persona: 'Be brief.' });
  assert.match(single, /You are Mira, the personal agent of Sam/);
  assert.match(single, /The user is a person and you are their assistant/);
  assert.match(single, /not a project folder/);
  assert.match(single, /do not ask them to pick a workspace/);
  assert.match(single, /Be brief\./);

  const multi = composeIdentitySection({ ...DEFAULT_IDENTITY, name: 'Mira' }, { siblingCount: 3 });
  assert.match(multi, /hosts several personal agents/);
  assert.match(multi, /only your own home and memory apply/);
});

test('the memory section explains itself and quotes saved notes', () => {
  const identity = { ...DEFAULT_IDENTITY, userName: 'Sam' };
  assert.match(composeMemorySection(identity, ''), /You have not saved any notes yet/);
  const filled = composeMemorySection(identity, '- 2026-01-01 — [preferences] Likes tea');
  assert.match(filled, /=== MEMORY ===/);
  assert.match(filled, /Likes tea/);
});

test('the prompt includes a bounded, quoted index and topic names, not all stored notes', () => {
  const oversized = `- 2026-12-20 ${'很'.repeat(1800)}`;
  const facts = Array.from({ length: 32 }, (_, n) => `- 2026-11-${String(n % 28 + 1).padStart(2, '0')} fact-${n}`);
  const text = composeMemorySection(DEFAULT_IDENTITY, [oversized, '- 2026-12-15 Latest preference', ...facts].join('\n'), ['发布规则', 'inner-topic', '../escape']);
  assert.match(text, /\n> - 2026-12-15 Latest preference/);
  assert.match(text, /not in this prompt/);
  assert.match(text, /Topics \(names only\): 发布规则, inner-topic/);
  assert.doesNotMatch(text, /escape|很很很/);
  assert.ok(text.split('\n').filter((line) => line.startsWith('> ')).length <= 28);
  assert.ok(Buffer.byteLength(text) < 4100);
});

test('legacy notes that include headings stay in their authored order', () => {
  const text = composeMemorySection(DEFAULT_IDENTITY, '# A heading\n- 2026-01-01 older fact\n- 2026-12-01 newer fact');
  assert.match(text, /> # A heading\n> - 2026-01-01 older fact\n> - 2026-12-01 newer fact/);
});

test('the user label falls back to "the person you are talking to" rather than inventing a name', () => {
  const text = composeIdentitySection({ ...DEFAULT_IDENTITY, userName: '' });
  assert.match(text, /the personal agent of the person you are talking to/);
});