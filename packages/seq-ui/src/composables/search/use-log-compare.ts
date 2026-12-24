import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import type { Log } from '#seq-ui/types/messages'
import { isLogId } from '#seq-ui/normalizers/events'
import type { CompareIds } from './search-state'

type CompareOptions = {
  ids?: () => CompareIds | undefined
  replace?: (ids: CompareIds | undefined) => void
  fetchLog: (id: string, signal: AbortSignal) => Promise<Log | null>
}

export type ComparedLog = Readonly<{
  id: string
  loading: boolean
  log?: Log
  error?: 'not-found' | 'failed'
}>

export type LogCompare = ReturnType<typeof useLogCompare>

export function useLogCompare({ ids: readIds, replace, fetchLog }: CompareOptions) {
  const selected = shallowRef<readonly ComparedLog[]>([])
  const ids = computed(() => selected.value.map(item => item.id))
  const isOpen = ref(false)
  const requests = new Map<string, AbortController>()
  let disposed = false

  function update(item: ComparedLog) {
    selected.value = selected.value.map(current => current.id === item.id ? item : current)
  }

  async function load(id: string) {
    const controller = new AbortController()
    requests.set(id, controller)
    try {
      const log = await fetchLog(id, controller.signal)
      if (controller.signal.aborted) return
      if (log && log._id === id) update({ id, log, loading: false })
      else update({ id, error: log ? 'failed' : 'not-found', loading: false })
    } catch {
      if (!controller.signal.aborted) update({ id, error: 'failed', loading: false })
    } finally {
      if (requests.get(id) === controller) requests.delete(id)
    }
  }

  function retry(id: string) {
    if (disposed || !selected.value.some(item => item.id === id && item.error)) return
    update({ id, loading: true })
    void load(id)
  }

  function select(next: ComparedLog[], write = true) {
    if (disposed) return
    for (const [id, controller] of requests) {
      if (next.some(item => item.id === id)) continue
      controller.abort()
      requests.delete(id)
    }
    const hadPair = selected.value.length === 2
    selected.value = next
    isOpen.value = next.length === 2
    for (const item of next) {
      if (item.loading && !requests.has(item.id)) void load(item.id)
    }
    if (!write) return
    if (next.length === 2) replace?.([next[0].id, next[1].id])
    else if (hadPair) replace?.(undefined)
  }

  function toggle(log: Log) {
    if (!isLogId(log._id)) return
    const current = selected.value
    if (ids.value.includes(log._id)) {
      select(current.filter(item => item.id !== log._id))
    } else {
      // Keep the first selection when a third row replaces the second.
      select([...current.slice(0, 1), { id: log._id, log, loading: false }])
    }
  }

  if (readIds) {
    // Watch the two strings rather than route object identity. A URL echo must
    // not reopen a closed drawer or discard a remaining single selection.
    watch([() => readIds()?.[0], () => readIds()?.[1]], ([first, second]) => {
      if (!isLogId(first) || !isLogId(second) || first === second) {
        if (selected.value.length === 2) select([], false)
        return
      }
      if (ids.value[0] === first && ids.value[1] === second) return
      select([first, second].map(id =>
        selected.value.find(item => item.id === id) ?? { id, loading: true }
      ), false)
    }, { immediate: true, flush: 'post' })
  }

  onScopeDispose(() => {
    disposed = true
    for (const controller of requests.values()) controller.abort()
    requests.clear()
  })

  return {
    selected: computed(() => selected.value),
    ids,
    isOpen: computed(() => isOpen.value),
    setOpen: (open: boolean) => { isOpen.value = open && selected.value.length === 2 },
    toggle,
    retry,
    reset: () => select([]),
  }
}
