import { ref, shallowRef, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'

// Each panel has its own lifecycle. A transport may ignore AbortSignal, so
// discard late responses even after the host has stopped forwarding signals.
export function useGroupRequest<P extends object, T>(
  params: () => P | undefined,
  load: (params: P, signal: AbortSignal) => Promise<T>,
  delay = 0,
) {
  const data = shallowRef<T>()
  const loading = ref(false)
  const error = ref('')
  const retryKey = ref(0)

  watch([
    () => JSON.stringify(params()),
    () => useSeqUi().auth.user.value?.name,
    () => useSeqUi().config.apiUrl,
    () => useSeqUi().http,
    retryKey,
  ], (_, __, cleanup) => {
    const value = params()
    data.value = undefined
    error.value = ''
    loading.value = !!value
    if (!value) return

    const controller = new AbortController()
    const { signal } = controller
    async function run(body: P) {
      try {
        const response = await load(body, signal)
        if (!signal.aborted) data.value = response
      } catch (reason) {
        if (signal.aborted) return
        const status = isAxiosError(reason) && reason.response?.status
        error.value = status === 401 || status === 403 ? 'Access denied.'
          : status === 404 ? 'Not found.' : 'Request failed.'
      } finally {
        if (!signal.aborted) loading.value = false
      }
    }

    const timer = delay ? setTimeout(() => run(value), delay) : undefined
    if (!delay) void run(value)
    cleanup(() => {
      clearTimeout(timer)
      controller.abort()
    })
  }, { immediate: true })

  return { data, loading, error, retry: () => { retryKey.value++ } }
}
