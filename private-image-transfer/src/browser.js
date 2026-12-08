// Pairing persists across reloads; draft blobs stay only in this page's memory.
export function createTransferController({ vaultCrypto, composer }) {
  const { newCode, openCode, encrypt, decryptMetadata, decryptImage } = vaultCrypto;
  const life = new AbortController();
  const listeners = new Set();
  let snapshot = { ready: false, records: [], drafts: [], busy: false, revision: 0 };
  let vault, dbPromise, refreshing, listRequest;

  function set(values) {
    if (life.signal.aborted) return;
    snapshot = { ...snapshot, ...values };
    for (const listener of listeners) listener();
  }

  function openDb() {
    return dbPromise ??= new Promise((resolve, reject) => {
      // Same database and active-code key as the browser-folder version.
      const mount = new URL(document.baseURI).pathname;
      const database = mount === '/' ? 'dsh-private-image-transfer-v1' : `dsh-private-image-transfer-v1:${mount}`;
      const request = indexedDB.open(database, 1);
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

  async function api(value, op, { id, meta, payload, name, type, signal = life.signal } = {}) {
    const url = new URL('api/local-private-image-transfer.v1', document.baseURI);
    if (url.origin !== window.location.origin) throw new Error('network');
    url.searchParams.set('op', op);
    if (id) url.searchParams.set('id', id);
    const headers = { 'x-dsh-transfer-key': value.token };
    if (meta !== undefined) {
      headers['x-dsh-transfer-meta'] = meta;
      headers['content-type'] = 'application/octet-stream';
    }
    if (name !== undefined) {
      headers['x-dsh-transfer-name'] = btoa(String.fromCharCode(...new TextEncoder().encode(name)))
        .replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
      headers['content-type'] = type;
    }
    const requestSignal = AbortSignal.any([signal, AbortSignal.timeout(30000)]);
    requestSignal.throwIfAborted();
    const response = await fetch(url, { method: 'POST', headers, body: payload, credentials: 'same-origin',
      cache: 'no-store', redirect: 'error', signal: requestSignal });
    if (!response.ok) throw new Error(response.headers.get('x-dsh-transfer-error') || 'network');
    return response;
  }

  async function list(value, signal) {
    const response = await api(value, 'list', { signal });
    const encrypted = await response.json();
    if (!Array.isArray(encrypted) || encrypted.length > 100) throw new Error('invalid-record');
    const decoded = await Promise.all(encrypted.map(async ({ id, meta, desktop }) => ({
      ...await decryptMetadata(value, id, meta), desktop,
    })));
    return { records: decoded.sort((a, b) => a.time - b.time || a.id.localeCompare(b.id)),
      desktopEnabled: response.headers.get('x-dsh-transfer-desktop') === 'enabled' };
  }

  async function read(value, record, signal) {
    const response = await api(value, 'read', { id: record.id, signal });
    const data = await response.arrayBuffer();
    return decryptImage(value, record, new Uint8Array(data));
  }

  async function exportImage(value, record, bytes) {
    const response = await api(value, 'export', { id: record.id, name: record.name, type: record.mediaType, payload: bytes });
    const { filename } = await response.json();
    if (typeof filename !== 'string' || !filename || /[\\/]/u.test(filename)) throw new Error('desktop-unavailable');
    return { state: 'saved', filename };
  }

  async function tick() {
    if (!vault || document.visibilityState !== 'visible' || refreshing || snapshot.busy || life.signal.aborted) return;
    const value = vault;
    const controller = new AbortController();
    listRequest = controller;
    refreshing = (async () => {
      try {
        const data = await list(value, AbortSignal.any([life.signal, controller.signal]));
        if (vault === value && !controller.signal.aborted) set({ ...data, recordsLoaded: true, netIssue: undefined });
      } catch {
        if (vault === value && !controller.signal.aborted) set({ netIssue: 'network' });
      }
    })();
    try { await refreshing; } finally { refreshing = undefined; listRequest = undefined; }
  }

  async function activate(value) {
    if (refreshing) await refreshing;
    life.signal.throwIfAborted();
    await db('active-code', value.code);
    vault = value;
    set({ records: [], recordsLoaded: false, drafts: [], hasVault: true, revision: snapshot.revision + 1,
      notice: undefined, issue: undefined, netIssue: undefined });
  }

  async function busy(method) {
    if (snapshot.busy || life.signal.aborted) return;
    set({ busy: true, issue: undefined, notice: undefined });
    try { return await method(); } catch (error) { set({ issue: error.message || 'network' }); }
    finally {
      set({ busy: false });
      if (refreshing) void refreshing.then(() => tick());
      else void tick();
    }
  }

  async function stage(files) {
    if (!vault || !files.length) return;
    return busy(async () => {
      const { items, issue } = await composer.stage(snapshot.drafts, files);
      set({ drafts: items, issue });
    });
  }

  function removeDraft(id) {
    if (snapshot.busy) return;
    set({ drafts: snapshot.drafts.filter(item => item.id !== id), issue: undefined });
  }

  async function sendDrafts(typedCaption) {
    if (!vault || !snapshot.drafts.length) return;
    return busy(async () => {
      if (refreshing) await refreshing;
      const value = vault;
      const caption = typeof typedCaption === 'string' ? typedCaption.trim().slice(0, 180) : '';
      const created = new Map();
      const desktopEnabled = snapshot.desktopEnabled === true;
      let saved = 0;
      set({ sending: true });
      try {
        const { remaining, count, issue } = await composer.deliver(snapshot.drafts, async ({ blob, id, name, mediaType }) => {
          life.signal.throwIfAborted();
          const record = { id, name, mediaType, bytes: blob.size, time: Date.now(), caption };
          const bytes = new Uint8Array(await blob.arrayBuffer());
          const encrypted = await encrypt(value, id, record, bytes);
          try { await api(value, 'put', { id, ...encrypted }); }
          catch (error) { if (error.message !== 'already-exists') throw error; }
          if (desktopEnabled) try { record.desktop = await exportImage(value, record, bytes); saved++; }
          catch (error) {
            if (error.message === 'missing') throw new Error('cleared-during-send');
            record.desktop = { state: 'pending' };
          }
          created.set(id, record);
        });
        set({ records: [...snapshot.records.filter(record => !created.has(record.id)), ...created.values()],
          drafts: remaining, issue, notice: count || remaining.length ? { saved, pending: desktopEnabled ? count - saved : 0, sent: desktopEnabled ? 0 : count, unsent: remaining.length } : undefined });
        return { remaining: remaining.length };
      } finally { set({ sending: false }); }
    });
  }

  async function retryDesktop(id) {
    if (snapshot.desktopEnabled !== true || !vault || !snapshot.records.some(record => record.id === id)) return false;
    return busy(async () => {
      if (refreshing) await refreshing;
      const record = snapshot.records.find(record => record.id === id);
      if (!record) return false;
      const blob = await read(vault, record, life.signal);
      try {
        const desktop = await exportImage(vault, record, blob);
        set({ records: snapshot.records.map(item => item.id === id ? { ...item, desktop } : item) });
        return true;
      } catch {
        set({ issue: 'desktop-unavailable' });
        return false;
      }
    });
  }

  async function deleteRecord(id) {
    if (!vault || !snapshot.records.some(record => record.id === id)) return false;
    return busy(async () => {
      if (refreshing) await refreshing;
      await api(vault, 'remove', { id });
      set({ records: snapshot.records.filter(record => record.id !== id) });
      return true;
    });
  }

  async function clearHistory() {
    if (!vault) return false;
    return busy(async () => {
      if (refreshing) await refreshing;
      await api(vault, 'clear');
      set({ records: [], recordsLoaded: true, netIssue: undefined });
      return true;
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
      if (document.visibilityState !== 'visible') listRequest?.abort();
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
    stage, removeDraft, sendDrafts, deleteRecord, retryDesktop, clearHistory,
  };
}
