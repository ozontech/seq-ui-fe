import { isSystemLogField } from '#seq-ui/normalizers/events'
import type { Log } from '#seq-ui/types/messages'

function comparable(log: Log | undefined, key: string): log is Log {
  return !!log && Object.hasOwn(log, key) && (key === 'timestamp' || !isSystemLogField(log, key))
}

// Inspect number tokens in already validated JSON, skipping quoted strings.
// A JSON.parse reviver only sees the rounded number on older JS engines.
function wouldLosePrecision(source: string) {
  for (const [, token] of source.matchAll(/"(?:\\.|[^"\\])*"|(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)/g)) {
    if (!token) continue
    const value = Number(token)
    if (Math.abs(value) > Number.MAX_SAFE_INTEGER) return true
    if (String(value) === token) continue
    // IEEE 754 doubles round-trip at least 15 significant decimal digits
    // outside the subnormal range. Keep more precise source text intact.
    const digits = token.split(/[eE]/, 1)[0].replace(/[-.]/g, '').replace(/^0+/, '')
    if (digits.length > 15 || (digits.length && Math.abs(value) < 1e-307)) return true
  }
  return false
}

function formatValue(value: unknown): string {
  if (typeof value === 'string') {
    if (!value) return '""'
    if (!/^\s*(?:\{|\[)/.test(value)) return value
    try {
      const parsed = JSON.parse(value)
      return wouldLosePrecision(value) ? value : formatValue(parsed)
    } catch {
      return value
    }
  }
  // Sort object keys, but preserve array order and typed JSON values.
  return JSON.stringify(value, (_, item) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item
    return Object.fromEntries(Object.keys(item).sort().map(key => [key, item[key]]))
  }, 2) ?? String(value)
}

// Keep comparison linear even for long messages and stack traces. Trim only
// common edges, without splitting a UTF-16 surrogate pair across DOM nodes.
export function changedSpan(left: string, right: string) {
  const limit = Math.min(left.length, right.length)
  let start = 0
  let end = 0
  while (start < limit && left[start] === right[start]) start++
  if (start && /[\uD800-\uDBFF]/.test(left[start - 1])) start--
  while (end < limit - start && left.at(-end - 1) === right.at(-end - 1)) end++
  if (end && /[\uDC00-\uDFFF]/.test(left.at(-end)!)) end--
  return { start, end }
}

export function compareLogFields(first?: Log, second?: Log) {
  const keys = new Set([...Object.keys(first ?? {}), ...Object.keys(second ?? {})])
  return [...keys].filter(key => comparable(first, key) || comparable(second, key)).map(key => {
    const left = comparable(first, key) ? formatValue(first[key]) : undefined
    const right = comparable(second, key) ? formatValue(second[key]) : undefined
    if (!first || !second) return { key, left, right, status: 'Unavailable' }
    if (left === undefined) return { key, left, right, status: 'Only in second' }
    if (right === undefined) return { key, left, right, status: 'Only in first' }
    // Keep e.g. false and the string "false" distinguishable.
    if (left === right && (typeof first[key] !== typeof second[key] ||
      (left === '""' && first[key] !== second[key]))) {
      return {
        key, status: 'Changed',
        left: typeof first[key] === 'string' ? JSON.stringify(first[key]) : left,
        right: typeof second[key] === 'string' ? JSON.stringify(second[key]) : right,
      }
    }
    return { key, left, right, status: left === right ? 'Same' : 'Changed' }
  })
}
