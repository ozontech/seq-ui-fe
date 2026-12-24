import { ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { getApi } from '#seq-ui/api/client'
import type { Log } from '#seq-ui/types/messages'

type LogState =
  | { status: 'loading' }
  | { status: 'ready'; log: Log }
  | { status: 'not-found' }
  | { status: 'error'; error: unknown }

export const useLogById = (id: MaybeRefOrGetter<string | undefined>) => {
  const state = shallowRef<LogState>({ status: 'loading' })
  const attempt = ref(0)

  watch([() => toValue(id), getApi, attempt], async ([logId, api], _, onCleanup) => {
    if (!logId) {
      state.value = { status: 'not-found' }
      return
    }

    const controller = new AbortController()
    onCleanup(() => controller.abort())
    state.value = { status: 'loading' }

    try {
      const log = await api.seqUiServer.fetchMessageById(logId, controller.signal)
      if (controller.signal.aborted) return
      state.value = log ? { status: 'ready', log } : { status: 'not-found' }
    } catch (error) {
      if (controller.signal.aborted) return
      state.value = { status: 'error', error }
    }
  }, { immediate: true })

  const retry = () => { attempt.value++ }

  return { state, retry }
}
