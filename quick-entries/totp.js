export function createTotp(crypto = globalThis.crypto) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  const defaultPeriod = 30
  const maxPeriod = 86400 // seconds (24 hours)
  const subtle = crypto?.subtle
  const available = typeof subtle?.importKey === 'function' && typeof subtle?.sign === 'function'

  function requireCrypto() {
    if (!available) throw new Error('Web Crypto is unavailable')
  }

  function invalidInput() {
    return new Error('Invalid TOTP input')
  }

  function validPeriod(period) {
    return Number.isInteger(period) && period >= 1 && period <= maxPeriod
  }

  function parseInput(input) {
    if (typeof input !== 'string') throw invalidInput()
    const text = input.trim()
    if (!/^otpauth:/i.test(text)) return { secret: text, hash: 'SHA-1', period: defaultPeriod }

    if (!/^otpauth:\/\/totp\//i.test(text) || /[\x00-\x1f\x7f#]|%(?![0-9a-f]{2})/i.test(text)) {
      throw invalidInput()
    }
    let url
    try {
      url = new URL(text)
      if (!/^\/[^/]+$/.test(url.pathname) || !decodeURIComponent(url.pathname.slice(1)).trim()) {
        throw invalidInput()
      }
    } catch {
      // URL parsing errors can include the original input.
      throw invalidInput()
    }

    function param(name) {
      const values = url.searchParams.getAll(name)
      if (values.length > 1) throw invalidInput()
      return values[0]
    }

    const secret = param('secret')
    const algorithm = param('algorithm') ?? 'SHA1'
    const digits = param('digits') ?? '6'
    const periodText = param('period') ?? String(defaultPeriod)
    if (!secret || !/^SHA(?:1|256|512)$/i.test(algorithm) || digits !== '6' || !/^[0-9]+$/.test(periodText)) {
      throw invalidInput()
    }
    const period = Number(periodText)
    if (!validPeriod(period)) throw invalidInput()
    return { secret, hash: `SHA-${algorithm.slice(3)}`, period }
  }

  function decodeBase32(text) {
    const match = /^([A-Za-z2-7]+)(={0,6})$/.exec(text.replace(/\s/g, ''))
    if (!match) throw invalidInput()
    const symbols = match[1].toUpperCase()
    const pad = match[2].length
    const bitLength = symbols.length * 5
    // Valid final quanta leave fewer than five bits; padding is optional but must be exact.
    if (bitLength % 8 >= 5 || (pad !== 0 && (symbols.length + pad) % 8 !== 0)) throw invalidInput()

    const bytes = new Uint8Array(Math.floor(bitLength / 8))
    let acc = 0
    let bits = 0
    let index = 0
    for (const symbol of symbols) {
      acc = (acc << 5) | alphabet.indexOf(symbol)
      bits += 5
      if (bits >= 8) {
        bits -= 8
        bytes[index++] = acc >> bits
        acc &= (1 << bits) - 1
      }
    }
    if (acc !== 0) {
      bytes.fill(0)
      throw invalidInput()
    }
    return bytes
  }

  async function prepare(input) {
    requireCrypto()
    const { secret, hash, period } = parseInput(input)
    const bytes = decodeBase32(secret)
    try {
      const key = await subtle.importKey('raw', bytes, { name: 'HMAC', hash }, false, ['sign'])
      return { key, period }
    } catch {
      throw new Error('Unable to import TOTP key')
    } finally {
      bytes.fill(0)
    }
  }

  async function code(config, nowMs = Date.now()) {
    requireCrypto()
    const { key, period } = config ?? {}
    if (!key || !validPeriod(period)) throw new Error('Invalid TOTP configuration')
    if (!Number.isFinite(nowMs) || nowMs < 0 || nowMs > Number.MAX_SAFE_INTEGER) {
      throw new Error('Invalid TOTP time')
    }
    const periodMs = BigInt(period * 1000)
    const counter = BigInt(Math.floor(nowMs)) / periodMs
    const expiresAt = Number((counter + 1n) * periodMs)
    if (!Number.isSafeInteger(expiresAt)) throw new Error('Invalid TOTP time')

    const message = new DataView(new ArrayBuffer(8))
    message.setBigUint64(0, counter, false)
    const digest = new DataView(await subtle.sign('HMAC', key, message))
    const offset = digest.getUint8(digest.byteLength - 1) & 0x0f
    const binary = digest.getUint32(offset, false) & 0x7fffffff
    return { code: String(binary % 1000000).padStart(6, '0'), expiresAt }
  }

  return { available, prepare, code }
}
