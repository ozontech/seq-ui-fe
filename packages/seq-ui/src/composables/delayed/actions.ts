import { computed, onScopeDispose, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'
import { getDelayedApi, type DelayedStatus } from '#seq-ui/api/services/delayed'

type Action = 'cancel' | 'delete'
type DelayedActionProps = {
  id: string
  status: DelayedStatus
  disabled?: boolean
  whenRefresh: () => void
  whenDeleted: () => void
}

export function useDelayedActions(props: DelayedActionProps) {
  const dialog = ref<Action>()
  const pending = ref<Action>()
  const error = ref('')
  const disabled = computed(() => !!props.disabled || !!pending.value || !useSeqUi().auth.user.value?.name)
  let active: AbortController | undefined

  function reset() {
    active?.abort()
    active = undefined
    pending.value = dialog.value = undefined
    error.value = ''
  }
  watch([
    () => props.id,
    () => useSeqUi().auth.user.value?.name,
    () => useSeqUi().config.apiUrl,
    () => useSeqUi().http,
  ], reset, { flush: 'sync' })
  onScopeDispose(reset)
  watch(() => props.status, status => {
    if (dialog.value === 'cancel' && status !== 'in_progress') dialog.value = undefined
  })

  async function confirm() {
    const action = dialog.value
    dialog.value = undefined
    if (!action || disabled.value || (action === 'cancel' && props.status !== 'in_progress')) return
    const controller = new AbortController()
    active = controller
    pending.value = action
    error.value = ''
    try {
      await getDelayedApi()[action](props.id, controller.signal)
    } catch (reason) {
      if (controller.signal.aborted) return
      const status = isAxiosError(reason) && reason.response?.status
      error.value = status === 401 || status === 403 ? 'Access denied.'
        : status === 404 || status === 410 ? 'This request is no longer available.'
        : 'Could not ' + action + ' the request.'
    } finally {
      if (active === controller) {
        active = undefined
        pending.value = undefined
      }
    }
    if (controller.signal.aborted) return
    // A task can complete during cancellation or disappear in another tab.
    // Read the authoritative state instead of marking it canceled locally.
    if (!error.value && action === 'delete') props.whenDeleted()
    else props.whenRefresh()
  }

  return { dialog, pending, disabled, error, confirm }
}
