// Keys live in IndexedDB; only a derived capability and encrypted records go to the Host.
export function createVaultCrypto() {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const prefix = 'dsh-img1.';
  const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/u;
  const maxBytes = 8 * 1024 * 1024;
  const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'];

  function encode64(bytes) {
    return btoa(String.fromCharCode(...bytes)).replace(/\+/gu, '-').replace(/\//gu, '_').replace(/=+$/u, '');
  }

  function decode64(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]+$/u.test(value)) throw new Error('invalid-code');
    const bytes = Uint8Array.from(atob(value.replace(/-/gu, '+').replace(/_/gu, '/')), char => char.charCodeAt(0));
    if (encode64(bytes) !== value) throw new Error('invalid-code');
    return bytes;
  }

  const newCode = () => prefix + encode64(crypto.getRandomValues(new Uint8Array(32)));

  async function openCode(text) {
    const code = text.trim();
    if (!code.startsWith(prefix) || code.length !== prefix.length + 43) throw new Error('invalid-code');
    const raw = decode64(code.slice(prefix.length));
    if (raw.length !== 32) throw new Error('invalid-code');
    const seed = await crypto.subtle.importKey('raw', raw, 'HKDF', false, ['deriveBits', 'deriveKey']);
    const params = info => ({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('dsh-private-image-transfer-v1'), info: encoder.encode(info) });
    const cap = new Uint8Array(await crypto.subtle.deriveBits(params('access'), seed, 256));
    const key = await crypto.subtle.deriveKey(params('encryption'), seed, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    const token = [...cap].map(byte => byte.toString(16).padStart(2, '0')).join('');
    return { code, token, key };
  }

  function algorithm(id, kind, iv) {
    if (!uuid.test(id)) throw new Error('invalid-record');
    return { name: 'AES-GCM', iv, additionalData: encoder.encode(`dsh-private-image-transfer-v1/${id}/${kind}`) };
  }

  async function seal(key, id, kind, bytes) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(algorithm(id, kind, iv), key, bytes);
    const envelope = new Uint8Array(iv.length + data.byteLength);
    envelope.set(iv);
    envelope.set(new Uint8Array(data), iv.length);
    return envelope;
  }

  async function unseal(key, id, kind, data) {
    if (data.length < 28) throw new Error('invalid-record');
    return crypto.subtle.decrypt(algorithm(id, kind, data.subarray(0, 12)), key, data.subarray(12));
  }

  function validate(metadata) {
    if (!metadata || typeof metadata.name !== 'string' || !metadata.name || metadata.name.length > 240
      || !allowed.includes(metadata.mediaType) || !Number.isSafeInteger(metadata.bytes)
      || metadata.bytes <= 0 || metadata.bytes > maxBytes || !Number.isSafeInteger(metadata.time)
      || metadata.time < 0 || metadata.time > 8.64e15
      || (metadata.caption !== undefined && (typeof metadata.caption !== 'string' || metadata.caption.length > 180))) throw new Error('invalid-record');
    return { name: metadata.name, mediaType: metadata.mediaType, bytes: metadata.bytes, time: metadata.time,
      ...(metadata.caption && { caption: metadata.caption }) };
  }

  async function encrypt(vault, id, fields, data) {
    const metadata = validate(fields);
    if (data.byteLength !== metadata.bytes) throw new Error('invalid-record');
    const meta = encode64(await seal(vault.key, id, 'meta', encoder.encode(JSON.stringify(metadata))));
    const payload = await seal(vault.key, id, 'data', data);
    return { meta, payload };
  }

  async function decryptMetadata(vault, id, meta) {
    if (typeof meta !== 'string' || meta.length > 2048) throw new Error('invalid-record');
    const result = await unseal(vault.key, id, 'meta', decode64(meta));
    return { id, ...validate(JSON.parse(decoder.decode(result))) };
  }

  function matchesImage(blob, type) {
    const starts = (...bytes) => bytes.every((byte, i) => blob[i] === byte);
    const word = (position, value) => [...value].every((char, i) => blob[position + i] === char.charCodeAt(0));
    if (type === 'image/png') return starts(137, 80, 78, 71, 13, 10, 26, 10);
    if (type === 'image/jpeg') return starts(255, 216, 255);
    if (type === 'image/gif') return word(0, 'GIF87a') || word(0, 'GIF89a');
    if (type === 'image/webp') return word(0, 'RIFF') && word(8, 'WEBP');
    if (type === 'image/avif') {
      if (!word(4, 'ftyp')) return false;
      for (let position = 8; position <= Math.min(blob.length - 4, 64); position += 4) {
        if (position !== 12 && (word(position, 'avif') || word(position, 'avis'))) return true;
      }
    }
    return false;
  }

  async function decryptImage(vault, record, payload) {
    if (payload.byteLength !== record.bytes + 28) throw new Error('invalid-record');
    const data = await unseal(vault.key, record.id, 'data', payload);
    if (data.byteLength !== record.bytes || !matchesImage(new Uint8Array(data), record.mediaType)) throw new Error('invalid-record');
    return new Blob([data], { type: record.mediaType });
  }

  return { newCode, openCode, encrypt, decryptMetadata, decryptImage, matchesImage, allowed, maxBytes };
}
