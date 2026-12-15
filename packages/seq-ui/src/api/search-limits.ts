import { DEFAULT_LIMIT } from '#seq-ui/constants/search'
import type { SeqapiV1GetLimitsResponseDto as Limits } from './generated/seq-ui-server'

export type LimitsSource = {
  getLimits?: (signal?: AbortSignal) => Promise<Limits>
}

// A page and its searches share one lookup. A row cancellation must not
// cancel the lookup for a different block. Never cache a failed lookup.
const cache = new WeakMap<LimitsSource, { key?: string; request: Promise<Limits> }>()

export function loadLimits(client: LimitsSource, key?: string): Promise<Limits> {
  const cached = cache.get(client)
  if (cached && cached.key === key) return cached.request
  if (!client.getLimits) return Promise.resolve({})

  const request = fetchLimits(client.getLimits.bind(client)).catch(() => {
    if (cache.get(client)?.request === request) cache.delete(client)
    return {}
  })
  cache.set(client, { key, request })
  return request
}

async function fetchLimits(getLimits: NonNullable<LimitsSource['getLimits']>) {
  const controller = new AbortController()
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    // Older hosts may ignore AbortSignal. Do not block the first rows forever.
    const deadline = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        controller.abort()
        reject(new Error('Limits request timed out'))
      }, 5000)
    })
    const limits = await Promise.race([getLimits(controller.signal), deadline])
    if (!limits || typeof limits !== 'object') throw new TypeError('Invalid limits response')
    return limits
  } finally {
    clearTimeout(timeout)
  }
}

export async function searchPageSize(client: LimitsSource, key?: string) {
  const { maxSearchLimit } = await loadLimits(client, key)
  return maxSearchLimit !== undefined && Number.isInteger(maxSearchLimit) && maxSearchLimit > 0
    ? Math.min(DEFAULT_LIMIT, maxSearchLimit)
    : DEFAULT_LIMIT
}
