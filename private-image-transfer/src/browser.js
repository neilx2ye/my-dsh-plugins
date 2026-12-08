// Persistent client state only: vault pairing code, folder handles and mappings.
export function createTransferController({ folderSync, vaultCrypto }) {
  const { newCode, openCode, encrypt, decryptMetadata, decryptImage, matchesImage, allowed, maxBytes } = vaultCrypto;
  const supported = window.isSecureContext && typeof window.showDirectoryPicker === 'function'
    && typeof navigator.locks?.request === 'function';
  const life = new AbortController();
  const missing = new Map();
  const listeners = new Set();
  let snapshot = { ready: false, records: [], status: 'idle', supported, busy: false };
  let vault, dbPromise, folder, refreshing, folderTask, folderSweep;
  let generation = 0;

  function set(values) {
    if (life.signal.aborted) return;
    snapshot = { ...snapshot, ...values };
    for (const listener of listeners) listener();
  }

  function openDb() {
    return dbPromise ??= new Promise((resolve, reject) => {
      const request = indexedDB.open('dsh-private-image-transfer-v1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('state');
      request.onsuccess = () => {
        if (life.signal.aborted) request.result.close();
        resolve(request.result);
      };
      request.onerror = () => { dbPromise = undefined; reject(request.error); };
      request.onblocked = () => { dbPromise = undefined; reject(new Error('browser-storage')); };
    });
  }

  async function db(key, value) {
    const database = await openDb();
    const read = arguments.length === 1;
    return new Promise((resolve, reject) => {
      const transaction = database.transaction('state', read ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('state');
      const request = read ? store.get(key) : store.put(value, key);
      transaction.oncomplete = () => resolve(request.result);
      transaction.onabort = () => reject(transaction.error ?? request.error ?? new Error('browser-storage'));
    });
  }

  async function api(value, op, { id, meta, payload, signal = life.signal } = {}) {
    signal.throwIfAborted();
    const url = new URL('api/local-private-image-transfer.v1', document.baseURI);
    if (url.origin !== window.location.origin) throw new Error('network');
    url.searchParams.set('op', op);
    if (id) url.searchParams.set('id', id);
    const headers = { 'x-dsh-transfer-key': value.token };
    if (meta !== undefined) {
      headers['x-dsh-transfer-meta'] = meta;
      headers['content-type'] = 'application/octet-stream';
    }
    const response = await fetch(url, { method: 'POST', headers, body: payload, credentials: 'same-origin',
      cache: 'no-store', redirect: 'error', signal });
    if (!response.ok) throw new Error(response.headers.get('x-dsh-transfer-error') || 'network');
    return response;
  }

  async function list(value, signal) {
    const response = await api(value, 'list', { signal });
    const encrypted = await response.json();
    if (!Array.isArray(encrypted) || encrypted.length > 100) throw new Error('invalid-record');
    const decoded = await Promise.all(encrypted.map(({ id, meta }) => decryptMetadata(value, id, meta)));
    return decoded.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id));
  }

  async function read(value, record, signal) {
    const response = await api(value, 'read', { id: record.id, signal });
    const data = await response.arrayBuffer();
    return decryptImage(value, record, new Uint8Array(data));
  }

  const folderKey = value => `folder:${value.token}`;
  const lockKey = value => `dsh-private-image-transfer:${value.token}`;

  function visible() { return document.visibilityState === 'visible'; }

  async function tick() {
    if (!vault || !visible() || refreshing || folderTask || snapshot.busy || life.signal.aborted) return;
    const value = vault;
    const version = generation;
    const signal = life.signal;
    const valid = () => version === generation && !signal.aborted;
    const operation = async () => {
      let records;
      try { records = await list(value, signal); }
      catch { missing.clear(); if (valid()) set({ netIssue: 'network' }); return; }
      if (!valid()) return;
      set({ records, netIssue: undefined });
      if (!supported || !visible()) return;
      const sweep = new AbortController();
      folderSweep = sweep;
      const syncSignal = AbortSignal.any([signal, sweep.signal]);
      try {
        await navigator.locks.request(lockKey(value), { ifAvailable: true }, async lock => {
          if (!lock || !valid()) return;
          const state = await db(folderKey(value));
          if (!valid()) return;
          if (folder?.id !== state?.id || folder?.enabled !== state?.enabled) missing.clear();
          folder = state;
          if (!folder?.enabled) {
            set({ folderName: undefined, mapping: undefined, status: 'idle' });
            return;
          }
          const active = folder;
          const tracked = new Map(active.tracked ?? []);
          set({ folderName: active.handle.name, mapping: tracked, status: 'checking' });
          const byId = new Map(records.map(record => [record.id, record]));
          const saveMapping = async (id, entry) => {
            tracked.set(id, entry);
            await db(folderKey(value), { ...active, tracked: [...tracked] });
          };
          const result = await folderSync.reconcile({ binding: active, records, tracked, missing, now: Date.now(),
            saveMapping, randomId: () => crypto.randomUUID(), signal: syncSignal,
            backend: { read: id => read(value, byId.get(id), syncSignal), remove: id => {
              if (!visible()) throw new DOMException('Page hidden', 'AbortError');
              return api(value, 'remove', { id, signal: syncSignal });
            } },
          });
          const removed = new Set(result.removed);
          const remaining = records.filter(record => !removed.has(record.id));
          if (pruneMapping(tracked, remaining)) await db(folderKey(value), { ...active, tracked: [...tracked] });
          if (valid()) set({ records: remaining, mapping: new Map(tracked), status: 'active',
            ...(removed.size ? { notice: { type: 'removed', count: removed.size } } : {}) });
        });
      } catch (error) {
        if (valid()) {
          missing.clear();
          if (!syncSignal.aborted) set({ status: error.message === 'permission' || error.name === 'NotAllowedError' ? 'permission'
            : error.message === 'folder-changed' ? 'folder-changed' : 'sync-error' });
        }
      } finally { folderSweep = undefined; }
    };
    refreshing = operation();
    try { await refreshing; } finally { refreshing = undefined; }
  }

  function pruneMapping(tracked, remaining) {
    const before = tracked.size;
    const keys = new Set(remaining.map(record => record.id));
    for (const key of tracked.keys()) if (!keys.has(key)) tracked.delete(key);
    return before !== tracked.size;
  }

  async function activate(value) {
    if (refreshing) await refreshing;
    if (folderTask) await folderTask;
    life.signal.throwIfAborted();
    await db('active-code', value.code);
    generation++;
    vault = value;
    folder = undefined;
    missing.clear();
    set({ records: [], hasVault: true, mapping: undefined, status: 'idle', folderName: undefined,
      notice: undefined, issue: undefined });
  }

  async function busy(method) {
    if (snapshot.busy || life.signal.aborted) return;
    set({ busy: true, issue: undefined, notice: undefined });
    try { await method(); } catch (error) { set({ issue: error.message || 'network' }); }
    finally { set({ busy: false }); void tick(); }
  }

  function folderChange(run) {
    if (!vault || !supported || snapshot.busy || folderTask || life.signal.aborted) return;
    const value = vault;
    folderTask = (async () => {
      set({ notice: undefined, issue: undefined, folderBusy: true });
      try { await run(value); }
      catch (error) {
        if (error.name !== 'AbortError') set({ issue: error.name === 'NotAllowedError' ? 'permission' : error.message });
      } finally { set({ folderBusy: false }); }
    })();
    void folderTask.finally(() => { folderTask = undefined; void tick(); });
  }

  function connectFolder() {
    folderChange(async value => {
      // Called within the user gesture; no await before opening the picker.
      const handle = await window.showDirectoryPicker({ id: 'dsh-image-transfer', startIn: 'desktop', mode: 'readwrite' });
      await navigator.locks.request(lockKey(value), {}, async () => {
        life.signal.throwIfAborted();
        const previous = await db(folderKey(value));
        let binding;
        if (previous && await previous.handle.isSameEntry(handle)) {
          await folderSync.ensureFolder(previous, life.signal);
          binding = { ...previous, enabled: true };
        } else {
          binding = { ...await folderSync.prepareFolder(handle, crypto.randomUUID(), life.signal), enabled: true, tracked: [] };
        }
        await db(folderKey(value), binding);
        folder = binding;
        missing.clear();
        set({ folderName: binding.handle.name, status: 'checking' });
      });
    });
  }

  function resumeFolder() {
    const binding = folder;
    if (!binding) return;
    folderChange(async () => {
      if (await binding.handle.requestPermission({ mode: 'readwrite' }) !== 'granted') set({ status: 'permission' });
    });
  }

  function disconnect() {
    folderSweep?.abort();
    missing.clear();
    folderChange(value => navigator.locks.request(lockKey(value), {}, async () => {
      const binding = await db(folderKey(value));
      if (binding) await db(folderKey(value), { ...binding, enabled: false });
      folder = undefined;
      missing.clear();
      set({ folderName: undefined, mapping: undefined, status: 'idle' });
    }));
  }

  async function send(files) {
    if (!vault || !files.length) return;
    return busy(async () => {
      const value = vault;
      let count = 0, firstError = files.length > 8 ? 'too-many' : undefined;
      for (const file of files.slice(0, 8)) {
        try {
          life.signal.throwIfAborted();
          if (file.size > maxBytes || file.size === 0) throw new Error('image-size');
          const data = new Uint8Array(await file.arrayBuffer());
          const mediaType = allowed.find(type => matchesImage(data, type));
          if (!mediaType) throw new Error('image-type');
          const id = crypto.randomUUID();
          const name = [...(file.name || 'image').split(/[\\/]/u).pop()].slice(0, 100).join('');
          const encrypted = await encrypt(value, id, { name, mediaType, bytes: file.size, time: Date.now() }, data);
          await api(value, 'put', { id, ...encrypted });
          count++;
        } catch (error) { firstError ??= error.message || 'network'; }
      }
      if (count) set({ notice: { type: 'sent', count } });
      if (firstError) throw new Error(firstError);
    });
  }

  async function init() {
    try {
      const code = await db('active-code');
      if (code) {
        vault = await openCode(code);
        set({ hasVault: true });
      }
      set({ ready: true });
      await tick();
    } catch (error) { set({ ready: true, issue: error.message || 'browser-storage' }); }
  }

  function start() {
    const wake = () => { void tick(); };
    void init();
    const timer = setInterval(wake, 5000);
    window.addEventListener('focus', wake, { signal: life.signal });
    window.addEventListener('online', wake, { signal: life.signal });
    document.addEventListener('visibilitychange', () => {
      if (!visible()) { folderSweep?.abort(); missing.clear(); }
      else wake();
    }, { signal: life.signal });
    return () => {
      life.abort();
      clearInterval(timer);
      listeners.clear();
      void dbPromise?.then(database => database.close()).catch(() => {});
    };
  }

  return { start, subscribe: callback => { listeners.add(callback); return () => listeners.delete(callback); },
    getSnapshot: () => snapshot, refresh: () => { void tick(); },
    create: () => busy(async () => {
      const value = await openCode(newCode());
      await api(value, 'init');
      await activate(value);
    }),
    pair: code => busy(async () => {
      const value = await openCode(code);
      await list(value, life.signal);
      await activate(value);
    }),
    revealCode: () => vault?.code,
    preview: (record, signal) => read(vault, record, AbortSignal.any([life.signal, signal])),
    connectFolder, resumeFolder, disconnect, send,
  };
}
