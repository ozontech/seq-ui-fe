import type { SeqapiV1EventDto } from '#seq-ui/api/generated/seq-ui-server'
import type { Message } from '#seq-ui/types/messages'

type Event = SeqapiV1EventDto

// Dot segments are resolved by the browser before a request reaches the API.
export function isLogId(id: unknown): id is string {
  return typeof id === 'string' && !!id.trim() && id !== '.' && id !== '..'
}

// A host can supply rawTime as the original timestamp for a formatted row.
// A field from event.data belongs to the user instead. A symbol survives a
// row spread without becoming a table column or appearing in copied JSON.
const userRawTime = Symbol('event.data.rawTime')

export function isSystemLogField(event: Record<string, unknown> & { [userRawTime]?: boolean }, key: string) {
  return key === '_id' || key === 'timestamp' || key === '_unique_key' || (key === 'rawTime' && !event[userRawTime])
}

function fieldValue(value: unknown): unknown {
  // The HTTP API uses map[string]string. Hosts may also pass typed scalars.
  if (typeof value !== 'string') return value
  if (value === 'true') return true
  if (value === 'false') return false
  // Only unwrap JSON strings, once. Keep serialized arrays, objects and
  // numbers verbatim: parsing and re-encoding them can silently round IDs.
  if (value.startsWith('"') && value.endsWith('"')) {
    try {
      return JSON.parse(value)
    } catch {
      return value
    }
  }
  return value
}

export function normalizeJson(data?: Event['data']): Record<string, unknown> | undefined {
  if (data) return Object.fromEntries(Object.entries(data).map(([key, value]) => [key, fieldValue(value)]))
}

export function normalizeMessage(event: Event): Message {
  const data = normalizeJson(event.data) ?? {}
  const time = event.time || data.time
  if (typeof time !== 'string' || !time) throw new Error('Invalid event timestamp.')
  // Preserve all fractional digits and explicit offsets in RFC 3339 times.
  const timestamp = /(?:Z|[+-]\d\d:?\d\d)$/i.test(time) ? time : time + 'Z'
  if (!Number.isFinite(Date.parse(timestamp))) throw new Error('Invalid event timestamp.')
  return {
    ...data,
    ...(Object.hasOwn(data, 'rawTime') ? { [userRawTime]: true } : {}),
    message: String(data.message ?? ''),
    _id: event.id ?? '',
    timestamp,
  }
}

export function denormalizeMessage(event: Record<string, unknown> & { [userRawTime]?: boolean }) {
  const { _id, timestamp, rawTime, [userRawTime]: fromData, ...rest } = event
  return {
    ...rest,
    ...(Object.hasOwn(rest, 'id') ? { _id } : { id: _id }),
    ...(fromData ? { rawTime, timestamp } : { timestamp: rawTime ?? timestamp }),
  }
}
