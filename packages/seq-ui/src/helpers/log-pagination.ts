import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import type { Message } from '#seq-ui/types/messages'

export type ResultView =
  | { mode: 'scroll' }
  | { mode: 'pages'; page: number }

export function resolvePageSize(maxSearchLimit?: number) {
  return positiveInteger(maxSearchLimit)
    ? Math.min(DEFAULT_LIMIT, maxSearchLimit)
    : DEFAULT_LIMIT
}

function positiveInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
}

export function parsePage(value: unknown): number | undefined {
  if (typeof value === 'string' && /^[0-9]+$/.test(value)) value = Number(value)
  if (positiveInteger(value)) return value
}

export function totalPages(total: number | undefined, size: number): number | null {
  if (total === undefined || !Number.isSafeInteger(total) || total < 0 || !positiveInteger(size)) return null
  return Math.ceil(total / size)
}

// Starting a search, switching modes or sorting always resets the position.
export function firstView(mode: ResultView['mode']): ResultView {
  return mode === 'pages' ? { mode, page: 1 } : { mode }
}

export function pagePosition(page: number, size: number, pages: number | null) {
  if (!positiveInteger(page) || !positiveInteger(size) || size > 0x7fffffff) return
  if (pages !== null && (!Number.isSafeInteger(pages) || pages < 0 || page > Math.max(1, pages))) return
  const offset = (page - 1) * size
  if (offset > 0x7fffffff) return
  return { offset, withTotal: pages === null }
}

export type ScrollPosition =
  | { kind: 'start' }
  | { kind: 'more'; offsetId: string }
  | { kind: 'paused'; offsetId?: string; warning: string }
  | { kind: 'end' }

// Only complete batches advance the cursor. A paused batch is a preview
// until the same operation succeeds, even when it contains fewer than S rows.
export function scrollBatch(
  events: Message[],
  size: number,
  committedIds: ReadonlySet<string>,
  offsetId?: string,
  warning?: string,
): { rows: Message[]; position: ScrollPosition } {
  const ids = new Set<string>()
  const rows = events.filter(({ _id }) => {
    if (typeof _id !== 'string' || !_id.trim()) return true
    if (_id === offsetId || committedIds.has(_id) || ids.has(_id)) return false
    ids.add(_id)
    return true
  })

  const lastId = rows.at(-1)?._id
  if (rows.length !== events.length) warning ??= 'The server returned repeated logs. Scrolling is paused.'
  if (rows.length > size) warning ??= 'The server returned too many logs. Scrolling is paused.'
  if (!warning && rows.length < size) return { rows, position: { kind: 'end' } }
  if (!warning && typeof lastId === 'string' && lastId.trim()) {
    return { rows, position: { kind: 'more', offsetId: lastId } }
  }
  warning ||= 'The last log has no ID. Scrolling is paused.'
  return { rows, position: { kind: 'paused', offsetId, warning } }
}
