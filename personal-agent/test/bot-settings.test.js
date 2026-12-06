import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

// Exercise pure helpers from the same Client factory that the plugin loads.
const source = await readFile(new URL('../client.js', import.meta.url), 'utf8');
let factory;
new Function('window', source)({ __ModuleLoader__: { load(module) { factory = module.factory; } } });
const { botSidebarOptions, visibleSidebarBots, botSettingsForm, botSettingsPatch, runtimeSettingsPatch, botRuntimeResponse, collectBotNotices } = factory(() => ({ createElement() {} })).__botSettings;

const bots = [
  { id: 'z', name: 'Zoe', latestSessionId: 'one', unread: 0 },
  { id: 'a', name: 'Ada', latestSessionId: 'two', unread: 2 },
  { id: 'm', name: 'Mia', latestSessionId: null, unread: 1 },
];
const sessions = { one: { updatedAt: 5 }, two: { updatedAt: 12 } };
const ids = (options) => visibleSidebarBots(bots, options, sessions).map((bot) => bot.id);

test('view options recover safely from stale or malformed browser preferences', () => {
  assert.deepEqual(botSidebarOptions(null), { sort: 'configured', unread: false });
  assert.deepEqual(botSidebarOptions({ sort: 'missing', unread: 'false' }), { sort: 'configured', unread: false });
  assert.deepEqual(botSidebarOptions({ sort: 'recent', unread: true, unrelated: 3 }), { sort: 'recent', unread: true });
});

test('sidebar sort and unread filtering do not mutate the configured Bot order', () => {
  assert.deepEqual(ids(), ['z', 'a', 'm']);
  assert.deepEqual(ids({ sort: 'recent' }), ['a', 'z', 'm']);
  assert.deepEqual(ids({ sort: 'name' }), ['a', 'm', 'z']);
  assert.deepEqual(ids({ sort: 'recent', unread: true }), ['a', 'm']);
  assert.deepEqual(ids({ sort: 'configured' }), ['z', 'a', 'm']);
  assert.deepEqual(visibleSidebarBots([{ ...bots[0] }], { unread: true }, sessions), []);
});

test('settings submit only fields changed for the current section', () => {
  const base = botSettingsForm({ name: 'Ada', role: 'Research', persona: 'Be brief', id: 'ada', home: { path: '/ignored' } });
  const draft = { ...base, name: 'Adele', userName: 'Owner', injected: 'ignored' };
  assert.deepEqual(botSettingsPatch(base, draft, 'profile'), { name: 'Adele' });
  assert.deepEqual(botSettingsPatch(base, draft, 'persona'), { userName: 'Owner' });
  assert.deepEqual(botSettingsPatch(base, draft, 'remove'), {});
  assert.deepEqual(botSettingsPatch(base, { ...draft, name: 'Ada' }, 'profile'), {});
  assert.equal(Object.hasOwn(base, 'id'), false);
});

const run = { paused: false, model: { provider: 'route-a', model: 'shared', reasoningEffort: 'low' }, notifications: { needsYou: true, done: false, failed: true } };

test('runtime drafts only send changed fields; provider and effort are part of the model selection', () => {
  assert.deepEqual(runtimeSettingsPatch(run, { ...run, paused: true, notifications: { ...run.notifications, done: true } }, 'agent'), { paused: true });
  assert.deepEqual(runtimeSettingsPatch(run, { ...run, model: null }, 'agent'), { model: null });
  assert.deepEqual(runtimeSettingsPatch(run, { ...run, model: { ...run.model, provider: 'route-b' } }, 'agent'), { model: { ...run.model, provider: 'route-b' } });
  assert.deepEqual(runtimeSettingsPatch(run, { ...run, model: { ...run.model, reasoningEffort: 'high' } }, 'agent'), { model: { ...run.model, reasoningEffort: 'high' } });
  assert.deepEqual(runtimeSettingsPatch(run, { ...run, paused: true, notifications: { ...run.notifications, needsYou: false } }, 'notifications'), { notifications: { needsYou: false } });
  assert.deepEqual(runtimeSettingsPatch(run, run, 'notifications'), {});
  assert.deepEqual(runtimeSettingsPatch(null, run, 'agent'), {});
});

test('the runtime pane requires a complete server response before it enables controls', () => {
  assert.equal(botRuntimeResponse({ ok: true, settings: run }), run);
  assert.equal(botRuntimeResponse({ ok: false, settings: run }), null);
  assert.equal(botRuntimeResponse({ ok: true, settings: { ...run, model: 'unsupported' } }), null);
  assert.equal(botRuntimeResponse({ ok: true, settings: { ...run, notifications: {} } }), null);
});

test('polling only displays new valid notices and deduplicates committed event IDs', () => {
  const known = new Set();
  const first = { id: 'one', taskId: 'work-one', title: 'Review notes', botName: 'Ada', kind: 'needsYou' };
  const next = { ...first, id: 'two', kind: 'done' };
  assert.deepEqual(collectBotNotices(known, [first, first]), [first]);
  assert.deepEqual(collectBotNotices(known, [next, first, { ...first, id: 'bad', kind: 'unknown' }]), [next]);
  assert.deepEqual(collectBotNotices(known, [next]), []);
});
