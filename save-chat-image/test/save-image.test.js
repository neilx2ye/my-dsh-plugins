import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const source = readFileSync(new URL('../client.js', import.meta.url), 'utf8');
const origin = 'https://dsh.example';
const target = { url: `blob:${origin}/image`, mediaType: 'image/png', name: '照片.png' };

// Exercise menu and I/O contracts without rendering or emulating the DSH page.
function setup({ secure = true, picker = true, language = 'zh', ...hooks } = {}) {
  const events = [];
  const disposers = [];
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
  let plugin, provider;
  let dictionaries;
  const window = {
    location: { origin }, isSecureContext: secure,
    __ModuleLoader__: { load({ id, factory }) {
      assert.equal(id, '@local/save-chat-image');
      plugin = factory(name => { assert.equal(name, 'react'); return {}; });
    } },
    showSaveFilePicker: picker ? hooks.pick ?? (async options => {
      events.push(['pick', options.startIn, options.suggestedName]);
      return { createWritable: async () => ({
        write: hooks.write ?? (async blob => { events.push(['write', new Uint8Array(await blob.arrayBuffer())]); }),
        close: async () => { events.push(['close']); },
        abort: async () => { events.push(['abort']); },
      }) };
    }) : undefined,
  };
  vm.runInNewContext(source, { URL, AbortController, AbortSignal, window, fetch: hooks.fetch ?? (async url => {
    events.push(['read', url]);
    return new Response(bytes, { headers: { 'Content-Type': target.mediaType } });
  }) });
  plugin.apply({
    effect: callback => { disposers.push(callback()); },
    locale: {
      register: (_key, translations) => { dictionaries = translations; return () => {}; },
      bind: () => key => dictionaries[language][key],
    },
    slots: { inject: (_owner, callback) => callback(), register: () => {} },
    contextMenus: {
      register: value => { provider = value; return () => { provider = undefined; }; },
      notify: (label, success) => events.push(['notice', label, success]),
    },
  });
  return {
    events, bytes, get provider() { return provider; },
    action: (image = target) => provider.resolve(image)[0],
    dispose() { for (const dispose of disposers.reverse()) dispose(); },
  };
}

test('opens the picker immediately, suggests desktop, and saves unchanged bytes after confirmation', async () => {
  const ui = setup();
  const action = ui.action();
  assert.equal(ui.events.length, 0);
  assert.equal(ui.provider.target, 'image');
  assert.equal(action.label, '保存图片到桌面…');
  const saving = action.run();
  assert.deepEqual(ui.events.slice(0, 2), [['pick', 'desktop', '照片.png'], ['read', target.url]]);
  await saving;
  assert.deepEqual(ui.events.slice(2), [['write', ui.bytes], ['close'], ['notice', '图片已保存到你选择的位置。', true]]);
});

test('does not contribute in unsupported browsers, or for a remote URL, draft or a workspace file', () => {
  assert.equal(setup({ picker: false }).provider, undefined);
  assert.equal(setup({ secure: false }).provider, undefined);
  const ui = setup();
  for (const invalid of [
    { url: 'blob:https://other.example/image' }, { url: `${origin}/image` },
    { url: 'data:image/png;base64,AA==' }, { url: '' },
    { mediaType: undefined }, { mediaType: 'image/svg+xml' }, { path: '/workspace/image.png' },
  ]) assert.equal(ui.action({ ...target, ...invalid }), undefined);
  assert.deepEqual(ui.events, []);
});

test('keeps the original encoding, fixes mismatched suffixes and sanitizes the suggested filename', async () => {
  for (const [input, expected] of [
    ['截图.JPG', '截图.png'], ['../../CON', '_CON.png'], ['a\\b/:*.png', '__.png'],
    [undefined, 'image.png'], ['😀'.repeat(80), '😀'.repeat(60) + '.png'],
  ]) {
    const ui = setup({ language: 'en' });
    const action = ui.action({ ...target, name: input });
    assert.equal(action.label, 'Save image to desktop…');
    await action.run();
    assert.deepEqual(ui.events[0], ['pick', 'desktop', expected]);
  }
});

test('cancelling the picker does not write or report an error', async () => {
  const ui = setup({ pick: async () => { throw new DOMException('Cancelled', 'AbortError'); } });
  await ui.action().run();
  assert.deepEqual(ui.events, [['read', target.url]]);
});

test('failed reads or permission failures never report a successful save', async () => {
  const denied = setup({ pick: async () => { throw new DOMException('Denied', 'SecurityError'); } });
  await assert.rejects(denied.action().run(), { name: 'SecurityError' });
  const gone = setup({ fetch: async () => new Response(null, { status: 404 }) });
  await assert.rejects(gone.action().run(), /Image unavailable/);
  assert.deepEqual(gone.events, [['pick', 'desktop', '照片.png']]);
});

test('failed writes abort the writable and report failure instead of success', async () => {
  const ui = setup({ write: async () => { throw new Error('Disk full'); } });
  await assert.rejects(ui.action().run(), /Disk full/);
  assert.deepEqual(ui.events, [['pick', 'desktop', '照片.png'], ['read', target.url], ['abort']]);
});

test('unloading withdraws the menu and prevents writes when an open picker completes', async () => {
  const pick = Promise.withResolvers();
  const ui = setup({ pick: () => pick.promise });
  const saving = ui.action().run();
  ui.dispose();
  assert.equal(ui.provider, undefined);
  pick.resolve({ createWritable: () => { assert.fail('must not write after disposal'); } });
  await saving;
  assert.deepEqual(ui.events, [['read', target.url]]);
});
