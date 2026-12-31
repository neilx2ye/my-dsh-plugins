import { createHash } from 'node:crypto'

const PROVIDER = 'kimi-coding'
const PROVIDER_PACKAGE = '@deepseek-ai/dsh-llm-pi-ai'
const OFFICIAL_BASES = new Set(['https://api.kimi.com/coding/v1', 'https://api.kimi.ai/coding/v1'])
const WINDOWS = [
  ['limit_5h', '5h', 18_000],
  ['limit_7d', 'week', 604_800],
  ['limit_month_total', 'monthTotal', null],
  ['limit_month_code', 'monthCode', null],
]

const unavailable = (reason) => ({ available: false, reason })

/** Read the effective pi-ai route directly instead of guessing from a model name. */
export function configuredPiRoute(ctx, provider) {
  const route = ctx.llm.listConfigurableProviders().find((row) => row.provider === provider)
  const entry = route && [...ctx.loader.entries()].find((row) =>
    row.options.id === route.settingsNs && row.options.name === PROVIDER_PACKAGE)
  const profile = entry?.fiber?.effectiveConfig?.providers?.get()?.[provider]
  if (profile === undefined) return null
  return { profile, base: (profile.baseURL ?? route.defaultBaseURL)?.replace(/\/+$/, '') }
}

async function accessFor(ctx) {
  const route = configuredPiRoute(ctx, PROVIDER)
  if (route === null) return unavailable('UNSUPPORTED')
  const { profile, base } = route
  // Do not send a third-party gateway key to Kimi (or follow an HTTP redirect with it).
  if (!OFFICIAL_BASES.has(base)) return unavailable('UNSUPPORTED')
  const ref = profile.apiKeyEnv ?? 'KIMI_API_KEY'
  const key = (await ctx.credentials.resolve(ref))?.value
  if (typeof key !== 'string' || key.length === 0) return unavailable('NO_KEY')
  return { url: `${base}/usages`, key }
}

function number(value) {
  if (typeof value !== 'number' && !(typeof value === 'string' && value.trim() !== '')) return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function windowFromRatio(label, lengthSeconds, ratio, reset) {
  if (ratio === null || !Number.isFinite(ratio)) return null
  const usedPercent = Math.max(0, Math.min(100, ratio * 100))
  const resetAt = typeof reset === 'string' ? Date.parse(reset) : NaN
  return { label, lengthSeconds, usedPercent, remainingPercent: 100 - usedPercent,
    resetAt: Number.isFinite(resetAt) ? resetAt : null }
}

function legacyRatio(detail) {
  const limit = number(detail?.limit)
  if (limit === null || limit <= 0) return null
  const used = number(detail?.used)
  const remaining = number(detail?.remaining)
  return used !== null ? used / limit : remaining !== null ? 1 - remaining / limit : null
}

function legacyReset(detail) {
  return detail?.resetAt ?? detail?.resetTime ?? detail?.reset_at ?? detail?.reset_time
}

function closeReset(a, b) {
  if (a === null || b === null) return true
  return Math.abs(a - b) <= 60_000
}

/** Normalize both quota payloads used by Kimi's official CLIs. */
export function parseKimiWindows(body) {
  const usages = body?.usages
  const hasModernUsages = usages !== null && typeof usages === 'object' && Object.keys(usages).length > 0
  const modern = WINDOWS.map(([field, label, duration]) => {
    const item = usages?.[field]
    return windowFromRatio(label, duration, number(item?.used_ratio), item?.reset_time)
  })
  let short = null
  for (const item of Array.isArray(body?.limits) ? body.limits : []) {
    const duration = number(item?.window?.duration)
    const unit = item?.window?.timeUnit
    const seconds = unit === 'TIME_UNIT_MINUTE' || unit === 'MINUTE' ? duration * 60
      : unit === 'TIME_UNIT_HOUR' || unit === 'HOUR' ? duration * 3600
      : unit === 'TIME_UNIT_SECOND' || unit === 'SECOND' ? duration : null
    if (seconds !== 18_000) continue
    const detail = item?.detail ?? item
    short = windowFromRatio('5h', seconds, legacyRatio(detail), legacyReset(detail))
    if (short !== null) break
  }
  const [modernShort, modernWeek, monthTotal, monthCode] = modern
  // The counted buckets have matched enforcement even when the parallel 5h/7d
  // ratios were incorrectly zero (MoonshotAI/kimi-code#3908). Top-level `usage`
  // is only the 7-day counter when `limit_7d` exists and describes the same reset
  // instant, or in legacy payloads with no `usages` map at all. Monthly-only
  // plans (5h + month pools, no limit_7d) still receive a placeholder `usage`
  // stuck at 100% remaining — never surface that as a weekly window
  // (MoonshotAI/kimi-code#4046, matching official Kimi Code's `quotaUsageRows`).
  const countedWeek = windowFromRatio('week', 604_800, legacyRatio(body?.usage), legacyReset(body?.usage))
  const summary = countedWeek !== null && (modernWeek !== null
    ? closeReset(countedWeek.resetAt, modernWeek.resetAt)
    : !hasModernUsages) ? countedWeek : null
  return [short ?? modernShort, summary ?? modernWeek, monthTotal, monthCode].filter(Boolean)
}

async function readUsage({ url, key }, timeoutMs) {
  let response
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${key}`, accept: 'application/json', 'user-agent': 'DSH-Model-Quota' },
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch {
    return unavailable('NETWORK')
  }
  if (response.status === 401 || response.status === 403) return unavailable('UNAUTHORIZED')
  if (!response.ok) return unavailable('UPSTREAM')
  const windows = parseKimiWindows(await response.json().catch(() => null))
  if (windows.length === 0) return unavailable('UPSTREAM')
  return { available: true, windows, limitReached: windows.some((entry) => entry.remainingPercent === 0), sampledAt: Date.now() }
}

/** Scope both the cache and shared requests to the upstream endpoint and the current key. */
export function createKimiReader(ctx, cacheMs, timeoutMs) {
  let current
  return async (force) => {
    const access = await accessFor(ctx)
    if ('reason' in access) { current = undefined; return access }
    const identity = createHash('sha256').update(access.url).update('\0').update(access.key).digest('hex')
    if (current?.identity !== identity) current = { identity }
    const reading = current
    if (reading.pending) return reading.pending
    if (!force && reading.cached && Date.now() - reading.cached.at < cacheMs) return reading.cached.value
    reading.pending = readUsage(access, timeoutMs).then((value) => {
      reading.cached = { at: Date.now(), value }
      return value
    }).finally(() => { reading.pending = undefined })
    return reading.pending
  }
}
