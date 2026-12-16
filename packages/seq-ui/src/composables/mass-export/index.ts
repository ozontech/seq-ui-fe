import { computed, onScopeDispose, reactive, ref, shallowRef, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'
import { getMassExportApi, type ExportJob } from '#seq-ui/api/services/mass-export'
import { newExport, validateExport, type ExportForm } from './form'

type Operation = 'check' | 'cancel' | 'restore'

function accessDenied(reason: unknown) {
  if (!isAxiosError(reason)) return false
  const status = reason.response?.status
  // The current start endpoint also wraps permission errors in a 500.
  return status === 401 || status === 403 || (status === 500 &&
    /permission denied|user .* not allowed/i.test(JSON.stringify(reason.response?.data)))
}

export function useMassExport() {
  const identity = () => useSeqUi().auth.user.value?.name
  const permitted = computed(() => !!identity()?.trim() && useSeqUi().auth.canManageMassExport?.value === true)
  const denied = ref(false)
  const allowed = computed(() => permitted.value && !denied.value)
  const jobs = shallowRef<ExportJob[]>([])
  const loaded = ref(false)
  const loading = ref(false)
  const starting = ref(false)
  const form = ref<ExportForm>()
  const formError = ref('')
  const created = ref('')
  const error = ref('')
  const pending = reactive(new Map<string, Operation>())
  const rowErrors = reactive(new Map<string, string>())
  const cancelId = ref<string>()
  // The server shares a single active export lock across all jobs in a source.
  const writing = computed(() => Array.from(pending.values()).some(action => action !== 'check'))
  const busy = computed(() => loading.value || starting.value || pending.size > 0)
  const validation = computed(() => form.value && validateExport(form.value))
  let lifetime = new AbortController()

  function reset() {
    lifetime.abort()
    jobs.value = []
    loaded.value = loading.value = starting.value = false
    pending.clear()
    rowErrors.clear()
    form.value = cancelId.value = undefined
    formError.value = created.value = error.value = ''
  }

  function failed(reason: unknown, signal: AbortSignal) {
    if (signal.aborted) return true
    if (!accessDenied(reason)) return false
    denied.value = true
    reset()
    return true
  }

  async function refreshAll() {
    const { signal } = lifetime
    if (signal.aborted || !allowed.value || busy.value) return
    loading.value = true
    error.value = ''
    try {
      const current = await getMassExportApi().jobs(signal)
      if (signal.aborted) return
      jobs.value = current
      loaded.value = true
      rowErrors.clear()
    } catch (reason) {
      if (!failed(reason, signal)) error.value = 'Could not load mass exports.'
    } finally {
      if (!signal.aborted) loading.value = false
    }
  }

  watch([identity, permitted, () => useSeqUi().config.apiUrl, () => useSeqUi().http], () => {
    reset()
    lifetime = new AbortController()
    denied.value = false
    void refreshAll()
  }, { immediate: true, flush: 'sync' })
  onScopeDispose(reset)

  function open(zone: string) {
    if (!allowed.value || !loaded.value || busy.value || form.value) return
    form.value = newExport(zone)
    created.value = formError.value = ''
  }

  function close() {
    if (!starting.value) form.value = undefined
  }

  async function start() {
    // Computed validation may have run minutes ago, before the user confirmed.
    const body = form.value && validateExport(form.value).body
    if (!body || !allowed.value || !loaded.value || busy.value) return
    const { signal } = lifetime
    starting.value = true
    formError.value = ''
    try {
      const id = await getMassExportApi().start(body, signal)
      if (signal.aborted) return
      created.value = id
      form.value = undefined
    } catch (reason) {
      if (!failed(reason, signal)) formError.value = 'Could not confirm creation. Check the list before trying again.'
      return
    } finally {
      if (!signal.aborted) starting.value = false
    }
    await refreshAll()
  }

  const find = (id: string) => jobs.value.find(job => job.id === id)
  function available(id: string) {
    return allowed.value && loaded.value && !loading.value && !starting.value && !pending.has(id) && !!find(id)
  }

  async function run(id: string, operation: Operation) {
    if (!available(id) || (operation !== 'check' && (writing.value || find(id)?.status !== 'START'))) return
    const { signal } = lifetime
    pending.set(id, operation)
    rowErrors.delete(id)
    async function check() {
      const job = await getMassExportApi().check(id, signal)
      if (!signal.aborted) jobs.value = jobs.value.map(row => row.id === id ? job : row)
      return job
    }

    try {
      const latest = await check()
      if (signal.aborted || operation === 'check') return
      // Cancel does not atomically check the previous status on the server.
      if (latest.status !== 'START') {
        rowErrors.set(id, 'The export status changed. No action was sent.')
        return
      }
      try {
        await getMassExportApi()[operation](id, signal)
      } catch (reason) {
        if (failed(reason, signal)) return
        rowErrors.set(id, operation === 'restore'
          ? 'Could not restore. Check that no export is active.'
          : 'Could not cancel this export.')
      }
      if (!signal.aborted) await check()
    } catch (reason) {
      if (!failed(reason, signal)) rowErrors.set(id, 'Could not verify the current status. Refresh this export.')
    } finally {
      if (!signal.aborted) pending.delete(id)
    }
  }

  function requestCancel(id: string) {
    if (!writing.value && available(id) && find(id)?.status === 'START') cancelId.value = id
  }
  function confirmCancel() {
    const id = cancelId.value
    cancelId.value = undefined
    if (id) return run(id, 'cancel')
  }

  return {
    allowed, loaded, loading, jobs, refreshAll, busy, writing, error, pending, rowErrors,
    form, formError, created, validation, open, close, start, starting,
    cancelId, requestCancel, confirmCancel,
    check: (id: string) => run(id, 'check'),
    restore: (id: string) => run(id, 'restore'),
  }
}

export type MassExport = ReturnType<typeof useMassExport>
