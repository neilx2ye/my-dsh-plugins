// Browser-only sync. The caller serializes a sweep with other tabs and supplies
// only records from its own private transfer conversation.
export function createFolderSync() {
  const suffixByType = new Map([
    ['image/jpeg', '.jpg'], ['image/png', '.png'], ['image/gif', '.gif'],
    ['image/webp', '.webp'], ['image/avif', '.avif'],
  ]);
  const settleMs = 4000;
  const imageId = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
  const folderMarker = id => `.dsh-transfer-${id}`;

  function safeFilename(record, nonce) {
    const { id, mediaType } = record;
    const suffix = suffixByType.get(mediaType);
    if (!imageId.test(id) || !imageId.test(nonce) || suffix === undefined) throw new Error('invalid-record');
    const stem = (typeof record.name === 'string' ? record.name : '').split(/[\\/]/u).pop()
      .replace(/\.(?:png|jpe?g|webp|gif|avif)$/iu, '')
      .replace(/[<>:"|?*\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gu, '_')
      .replace(/^[.\s]+|[.\s]+$/gu, '');
    return `DSH-${[...stem].slice(0, 30).join('') || 'image'}-${nonce}${suffix}`;
  }

  async function write(handle, data, signal) {
    signal.throwIfAborted();
    const sink = await handle.createWritable();
    try {
      signal.throwIfAborted();
      await sink.write(data);
      signal.throwIfAborted();
      await sink.close();
    } catch (error) {
      await sink.abort().catch(() => {});
      throw error;
    }
  }

  async function fileStatus(handle, name) {
    try {
      await handle.getFileHandle(name);
      return 'file';
    } catch (error) {
      if (error?.name === 'NotFoundError') return 'missing';
      if (error?.name === 'TypeMismatchError') return 'not-a-file';
      throw error;
    }
  }

  async function prepareFolder(handle, id, signal) {
    if (!imageId.test(id)) throw new Error('invalid-folder');
    const name = folderMarker(id);
    if (await fileStatus(handle, name) !== 'missing') throw new Error('marker-exists');
    await write(await handle.getFileHandle(name, { create: true }), id, signal);
    return { id, handle };
  }

  async function ensureFolder(binding, signal) {
    signal.throwIfAborted();
    if (await binding.handle.queryPermission({ mode: 'readwrite' }) !== 'granted') throw new Error('permission');
    if (!imageId.test(binding.id)) throw new Error('folder-changed');
    try {
      const file = await (await binding.handle.getFileHandle(folderMarker(binding.id))).getFile();
      if (file.size !== binding.id.length || await file.text() !== binding.id) throw new Error('folder-changed');
    } catch (error) {
      if (error?.name === 'NotFoundError' || error?.name === 'TypeMismatchError') throw new Error('folder-changed');
      throw error;
    }
    signal.throwIfAborted();
  }

  function validMapping(record) {
    return typeof record?.filename === 'string' && /^DSH-[^/\\]{1,175}\.(?:png|jpg|webp|gif|avif)$/u.test(record.filename)
      && ['reserved', 'saved'].includes(record.status);
  }

  // Read only tracked files and never delete anything from the local folder.
  // Two successful observations, separated in time, reduce false deletion after
  // a transient filesystem change. An inaccessible directory clears evidence.
  async function reconcile({ binding, records, tracked, missing, backend, saveMapping, randomId, signal, now }) {
    const result = { removed: [], saved: [] };
    try {
      await ensureFolder(binding, signal);
      const recordsById = new Map(records.map(record => [record.id, record]));
      const staged = new Map();
      for (const id of missing.keys()) if (!recordsById.has(id)) missing.delete(id);
      const readyToRemove = [];
      for (const [id, entry] of tracked) {
        if (!recordsById.has(id) || !validMapping(entry) || entry.status !== 'saved') continue;
        signal.throwIfAborted();
        const entryStatus = await fileStatus(binding.handle, entry.filename);
        if (entryStatus !== 'missing') {
          missing.delete(id);
          continue;
        }
        const observed = missing.get(id);
        if (observed !== undefined && observed.filename === entry.filename && now - observed.since >= settleMs) {
          readyToRemove.push([id, entry]);
        } else {
          staged.set(id, observed?.filename === entry.filename ? observed : { since: now, filename: entry.filename });
        }
      }
      if (readyToRemove.length > 0) {
        await ensureFolder(binding, signal);
        for (const [id, entry] of readyToRemove) {
          if (await fileStatus(binding.handle, entry.filename) !== 'missing') {
            missing.delete(id);
            continue;
          }
          await ensureFolder(binding, signal);
          await backend.remove(id, signal);
          missing.delete(id);
          result.removed.push(id);
        }
      }
      for (const [id, value] of staged) missing.set(id, value);

      // Limit each sweep to a small batch. Reserve names before the write and
      // mark as saved only after close(), so interrupted writes cannot cause deletion.
      for (const record of records) {
        if (result.saved.length >= 4) break;
        const entry = tracked.get(record.id);
        if (entry?.status === 'saved' || result.removed.includes(record.id)) continue;
        signal.throwIfAborted();
        let filename = validMapping(entry) ? entry.filename : undefined;
        // An interrupted write may have left a file. Never overwrite it.
        if (!filename || await fileStatus(binding.handle, filename) !== 'missing') {
          filename = safeFilename(record, randomId());
        }
        const image = await backend.read(record.id, signal);
        if (!image || image.type !== record.mediaType || image.size !== record.bytes) throw new Error('image-changed');
        await ensureFolder(binding, signal);
        if (await fileStatus(binding.handle, filename) !== 'missing') throw new Error('filename-taken');
        await saveMapping(record.id, { filename, status: 'reserved' });
        await write(await binding.handle.getFileHandle(filename, { create: true }), image, signal);
        await saveMapping(record.id, { filename, status: 'saved' });
        result.saved.push(record.id);
      }
      return result;
    } catch (error) {
      missing.clear();
      throw error;
    }
  }

  return { suffixByType, safeFilename, prepareFolder, ensureFolder, reconcile };
}
