export function createVault(crypto = globalThis.crypto) {
  const version = 1
  const saltBytes = 16
  const ivBytes = 12
  const tagBytes = 16
  const maxCheckBytes = 128
  const maxTextUnits = 8000
  const maxEntryBytes = maxTextUnits * 3 + tagBytes
  const checkText = 'quick-entries vault check'
  const subtle = crypto?.subtle
  const available = typeof crypto?.getRandomValues === 'function'
    && ['importKey', 'deriveKey', 'encrypt', 'decrypt'].every(method => typeof subtle?.[method] === 'function')
    && typeof TextEncoder === 'function' && typeof TextDecoder === 'function'
    && typeof atob === 'function' && typeof btoa === 'function'
  const encoder = available ? new TextEncoder() : null
  const decoder = available ? new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }) : null
  const loneSurrogate = /([\ud800-\udfff])/u

  function requireCrypto() {
    if (!available) throw new Error('Web Crypto is unavailable')
  }

  // Preserve isolated JS surrogates as three-byte WTF-8 sequences. All
  // well-formed text uses standard UTF-8, including any leading BOM.
  function encodeText(text) {
    if (!loneSurrogate.test(text)) return encoder.encode(text)
    const bytes = new Uint8Array(text.length * 3)
    let offset = 0
    for (const [index, part] of text.split(loneSurrogate).entries()) {
      if (index % 2 === 0) {
        offset += encoder.encodeInto(part, bytes.subarray(offset)).written
      } else {
        const unit = part.charCodeAt(0)
        bytes[offset++] = 0xe0 | (unit >> 12)
        bytes[offset++] = 0x80 | ((unit >> 6) & 0x3f)
        bytes[offset++] = 0x80 | (unit & 0x3f)
      }
    }
    return bytes.subarray(0, offset)
  }

  function decodeText(bytes) {
    const parts = []
    let start = 0
    for (let i = 0; i + 2 < bytes.length; i++) {
      const middle = bytes[i + 1]
      const last = bytes[i + 2]
      if (bytes[i] !== 0xed || middle < 0xa0 || middle > 0xbf || last < 0x80 || last > 0xbf) continue
      if (start < i) parts.push(decoder.decode(bytes.subarray(start, i)))
      parts.push(String.fromCharCode(0xd000 | ((middle & 0x3f) << 6) | (last & 0x3f)))
      i += 2
      start = i + 1
    }
    parts.push(decoder.decode(bytes.subarray(start)))
    return parts.join('')
  }

  function toBase64(bytes) {
    let binary = ''
    for (let offset = 0; offset < bytes.length; offset += 4096) {
      binary += String.fromCharCode(...bytes.subarray(offset, offset + 4096))
    }
    return btoa(binary)
  }

  function base64Size(bytes) {
    return 4 * Math.ceil(bytes / 3)
  }

  function fromBase64(value, minBytes, maxBytes) {
    if (typeof value !== 'string' || value.length > base64Size(maxBytes)) throw new Error('Invalid base64')
    const binary = atob(value)
    // Re-encoding rejects nonzero pad bits, missing padding and whitespace.
    if (binary.length < minBytes || binary.length > maxBytes || btoa(binary) !== value) {
      throw new Error('Invalid base64')
    }
    return Uint8Array.from(binary, char => char.charCodeAt(0))
  }

  function parseEnvelope(envelope, maxBytes) {
    const prefix = `v${version}`
    if (typeof envelope !== 'string'
      || envelope.length > prefix.length + 2 + base64Size(ivBytes) + base64Size(maxBytes)) {
      throw new Error('Invalid vault envelope')
    }
    const fields = envelope.split('.')
    if (fields.length !== 3 || fields[0] !== prefix) throw new Error('Invalid vault envelope')
    return {
      iv: fromBase64(fields[1], ivBytes, ivBytes),
      ciphertext: fromBase64(fields[2], tagBytes, maxBytes),
    }
  }

  function parseProtection(protection) {
    if (!protection || typeof protection !== 'object' || Array.isArray(protection)) {
      throw new Error('Invalid vault protection')
    }
    const { version: storedVersion, salt, check } = protection
    if (storedVersion !== version) throw new Error('Unsupported vault version')
    return { salt, saltData: fromBase64(salt, saltBytes, saltBytes), check: parseEnvelope(check, maxCheckBytes) }
  }

  function aad(salt, domain, label) {
    // A structured tuple prevents ambiguous boundaries, even for labels
    // containing delimiters, control characters or isolated surrogates.
    const fields = ['quick-entries vault', version, salt, domain]
    if (domain === 'entry') {
      if (typeof label !== 'string') throw new TypeError('Vault label must be a string')
      fields.push(label.trim())
    }
    return encoder.encode(JSON.stringify(fields))
  }

  async function deriveKey(passphrase, salt) {
    if (typeof passphrase !== 'string' || passphrase === '') {
      throw new RangeError('Vault passphrase must not be empty')
    }
    const material = await subtle.importKey('raw', encodeText(passphrase), 'PBKDF2', false, ['deriveKey'])
    return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt },
      material, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  }

  function algorithm(key, iv, additionalData) {
    if (key?.algorithm?.name !== 'AES-GCM' || key.algorithm.length !== 256) {
      throw new TypeError('Expected a 256-bit AES-GCM key')
    }
    return { name: 'AES-GCM', iv, additionalData, tagLength: tagBytes * 8 }
  }

  async function seal(key, additionalData, text) {
    const iv = crypto.getRandomValues(new Uint8Array(ivBytes))
    const ciphertext = await subtle.encrypt(algorithm(key, iv, additionalData), key, encodeText(text))
    return `v${version}.${toBase64(iv)}.${toBase64(new Uint8Array(ciphertext))}`
  }

  async function open(key, additionalData, { iv, ciphertext }) {
    const plaintext = await subtle.decrypt(algorithm(key, iv, additionalData), key, ciphertext)
    return decodeText(new Uint8Array(plaintext))
  }

  async function createProtection(passphrase) {
    requireCrypto()
    const saltData = crypto.getRandomValues(new Uint8Array(saltBytes))
    const key = await deriveKey(passphrase, saltData)
    const salt = toBase64(saltData)
    const check = await seal(key, aad(salt, 'check'), checkText)
    return { protection: { version, salt, check }, key }
  }

  async function unlock(protection, passphrase) {
    requireCrypto()
    const { salt, saltData, check } = parseProtection(protection)
    const key = await deriveKey(passphrase, saltData)
    if (await open(key, aad(salt, 'check'), check) !== checkText) throw new Error('Invalid vault check')
    return key
  }

  async function encrypt(key, protection, label, text) {
    requireCrypto()
    if (typeof text !== 'string' || text.length > maxTextUnits) throw new RangeError('Invalid vault text length')
    const { salt } = parseProtection(protection)
    return seal(key, aad(salt, 'entry', label), text)
  }

  async function decrypt(key, protection, label, envelope) {
    requireCrypto()
    const { salt } = parseProtection(protection)
    const text = await open(key, aad(salt, 'entry', label), parseEnvelope(envelope, maxEntryBytes))
    if (text.length > maxTextUnits) throw new RangeError('Invalid vault text length')
    return text
  }

  return { available, createProtection, unlock, encrypt, decrypt }
}
