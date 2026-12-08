import assert from 'node:assert/strict';
import test from 'node:test';
import { createImageComposer } from '../src/composer.js';
import { createVaultCrypto } from '../src/vault.js';

const format = createVaultCrypto();
const picture = (name = '截图.png') => new File([Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 1)], name, { type: 'application/octet-stream' });
let next = 0;
const composer = createImageComposer({ ...format, id: () => `draft-${++next}` });

test('selecting a file produces a typed local preview without sending or changing original bytes', async () => {
  const file = picture();
  const { items, issue } = await composer.stage([], [file]);
  assert.equal(issue, undefined);
  assert.equal(items[0].name, file.name);
  assert.equal(items[0].blob.type, 'image/png');
  assert.deepEqual(new Uint8Array(await items[0].blob.arrayBuffer()), new Uint8Array(await file.arrayBuffer()));
});

test('draft staging enforces the batch cap over several selections and declines non-raster inputs', async () => {
  const first = await composer.stage([], [picture(), new File(['<svg/>'], 'x.png'), new File([], 'empty.png')]);
  assert.equal(first.issue, 'image-type');
  assert.equal(first.items.length, 1);
  const second = await composer.stage(first.items, Array.from({ length: 8 }, () => picture()));
  assert.equal(second.issue, 'too-many');
  assert.equal(second.items.length, 8);
  assert.equal(new Set(second.items.map(item => item.id)).size, 8);
});

test('partially sent batches keep only failures, preserving IDs for retry', async () => {
  const { items } = await composer.stage([], [picture('a.png'), picture('b.png'), picture('c.png')]);
  const results = await composer.deliver(items, async item => { if (item.name === 'b.png') throw new Error('network'); });
  assert.equal(results.count, 2);
  assert.equal(results.issue, 'network');
  assert.deepEqual(results.remaining, [items[1]]);
  const retry = await composer.deliver(results.remaining, async item => { assert.equal(item.id, items[1].id); });
  assert.equal(retry.count, 1);
  assert.deepEqual(retry.remaining, []);
});

test('Enter only sends once and does not intercept IME, modified, or cancelled keystrokes', () => {
  assert.equal(composer.enterToSend({ key: 'Enter' }), true);
  for (const key of ['repeat', 'altKey', 'ctrlKey', 'metaKey', 'shiftKey', 'isComposing', 'defaultPrevented']) {
    assert.equal(composer.enterToSend({ key: 'Enter', [key]: true }), false);
  }
  assert.equal(composer.enterToSend({ key: 'Enter', keyCode: 229 }), false);
  assert.equal(composer.enterToSend({ key: 'Escape' }), false);
});

test('only a standalone /new is a clear command', () => {
  for (const value of ['/new', ' /new ', '/new\n', '/New']) {
    assert.equal(composer.isNew(value), true);
    assert.equal(composer.startsNew(value), true);
  }
  for (const value of ['/new image', '/new\n备注']) {
    assert.equal(composer.isNew(value), false);
    assert.equal(composer.startsNew(value), true);
  }
  for (const value of ['', 'type /new', '/newly', undefined]) {
    assert.equal(composer.isNew(value), false);
    assert.equal(composer.startsNew(value), false);
  }
});
