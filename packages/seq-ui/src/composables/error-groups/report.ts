import { computed, onScopeDispose, ref, shallowRef, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'

// Offset always counts the server response, including rows hidden by a local filter.
export function useGroupReport<P extends object, T>(
  params: () => P | undefined,
  request: (params: P, offset: number, limit: number, signal: AbortSignal) =>
    Promise<{ groups: T[]; total?: number }>,
  limit = 20,
) {
  const groups = shallowRef<T[]>([])
  const total = ref<number>()
  const error = ref<string>()
  const loading = ref(false)
  const hasMore = ref(false)
  let active: AbortController | undefined
  let disposed = false

  async function load(append: boolean) {
    const body = params()
    if (disposed || !body || active) return
    const controller = new AbortController()
    active = controller
    loading.value = true
    error.value = undefined
    const offset = append ? groups.value.length : 0
    try {
      const result = await request(body, offset, limit, controller.signal)
      if (controller.signal.aborted) return
      const count = offset + result.groups.length
      if (!result.groups.length && result.total !== undefined && result.total > offset) {
        error.value = 'The server returned an empty page before the last group.'
        return
      }
      groups.value = append ? groups.value.concat(result.groups) : result.groups
      total.value = result.total
      hasMore.value = result.total === undefined ? result.groups.length === limit : count < result.total
    } catch (reason) {
      if (controller.signal.aborted) return
      const status = isAxiosError(reason) && reason.response?.status
      error.value = status === 401 || status === 403 ? 'Access denied.' : 'Could not load error groups.'
    } finally {
      if (active === controller) {
        loading.value = false
        active = undefined
      }
    }
  }

  async function refresh() {
    active?.abort()
    active = undefined
    groups.value = []
    total.value = error.value = undefined
    loading.value = hasMore.value = false
    await load(false)
  }

  watch([
    () => JSON.stringify(params()),
    () => useSeqUi().auth.user.value?.name,
    () => useSeqUi().config.apiUrl,
    () => useSeqUi().http,
  ], refresh, { immediate: true })
  onScopeDispose(() => {
    disposed = true
    active?.abort()
    active = undefined
  })

  return {
    groups, total, loading, error,
    hasMore: computed(() => hasMore.value),
    loadMore: async () => { if (hasMore.value && !error.value) await load(true) },
    retry: async () => { if (error.value) await load(groups.value.length > 0) },
    refresh,
  }
}
