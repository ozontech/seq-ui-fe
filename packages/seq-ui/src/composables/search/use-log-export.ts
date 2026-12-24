import { computed, onScopeDispose, reactive, ref, watch, type ComputedRef, type Ref } from 'vue'
import axios from 'axios'
import { loadLimits } from '#seq-ui/api/search-limits'
import type { ExportOptions, ExportRequest, SavedExportRequest } from '#seq-ui/api/services/seq-ui-server'
import { useSeqUi } from '#seq-ui/adapters'
import { MIN_EXPORT_LIMIT } from '#seq-ui/constants/search'
import { DEFAULT_EXPORT_LIMIT } from '#seq-ui/stores/config'
import { useDownloadStore } from '#seq-ui/stores/save-file'
import { DownloadError, exportResponseError, generateAndDownloadFile } from '#seq-ui/helpers/download-file'
import { durationToAbsolute } from '#seq-ui/helpers/duration'
import { useInterval } from '../use-interval'
import type { SearchExecution } from './search-state'

type ExportSource = Pick<SearchExecution, 'client' | 'limitsKey'> & (
  { run: SearchExecution['run']; savedId?: never } | { savedId: string; run?: never }
)

export type LogExport = ReturnType<typeof useLogExport>

function inRange(value: string, min: number, max: number) {
  return /^\d+$/.test(value) && Number(value) >= min && Number(value) <= max
}

async function errorMessage(error: unknown, signal: AbortSignal) {
  if (error instanceof DownloadError) return error.message
  if (axios.isAxiosError(error) && error.response) {
    const { status, data, headers } = error.response
    return (await exportResponseError(status, data, String(headers?.['content-type'] ?? ''), signal)).message
  }
  return 'Could not save the export. Check your connection and file permissions.'
}

export function useLogExport(active: Readonly<Ref<ExportSource | null>>, columns: ComputedRef<string[]>) {
  const downloads = useDownloadStore()
  const savedId = computed(() => active.value?.savedId)
  const available = computed(() => !!active.value?.client.streamExport)
  const isOpen = ref(false)
  const interval = useInterval()
  const form = reactive({
    query: '', format: 'jsonl' as 'jsonl' | 'csv', fields: [] as string[], limit: '', offset: '0',
  })
  const max = ref(0)
  const progress = ref<{ bytes: number; total?: number }>()
  const error = ref('')
  let parallel = 1
  let controller: AbortController | undefined
  let revision = 0
  let restoredOffset = false

  // A restored position belongs to the original expression and window. An
  // offset explicitly entered in the open dialog is part of the user's edit.
  watch(() => form.offset, () => { restoredOffset = false }, { flush: 'sync' })
  watch([() => form.query, interval.from, interval.to], () => {
    if (restoredOffset) form.offset = '0'
  }, { flush: 'sync' })

  const invalid = computed(() => {
    if (!max.value) return 'Checking export limits…'
    if (!inRange(form.limit, 1, max.value)) {
      return `Choose a limit between 1 and ${max.value}.`
    }
    if (!inRange(form.offset, 0, 2147483647)) return 'Enter a valid non-negative offset.'
    if (form.format === 'csv' && !form.fields.some(field => field.trim())) return 'Select at least one CSV field.'
    if (savedId.value) return ''
    const { from, to } = durationToAbsolute(interval.from.value, interval.to.value)
    if (!(from < to)) return 'Choose a valid time range.'
    return ''
  })

  async function open() {
    const current = active.value
    if (isOpen.value || !current?.client.streamExport) return
    const id = ++revision
    const { run } = current
    const sameSelection = !run || (form.query === run.requestQuery &&
      interval.from.value.date?.getTime() === Date.parse(run.from) &&
      interval.to.value.date?.getTime() === Date.parse(run.to))
    const offset = sameSelection && inRange(form.offset, 0, 2147483647) ? form.offset : '0'
    const limit = inRange(form.limit, 1, max.value || 2147483647) ? Number(form.limit) : MIN_EXPORT_LIMIT
    restoredOffset = false
    if (run) interval.setInterval({ date: new Date(run.from) }, { date: new Date(run.to) })
    Object.assign(form, {
      query: run?.requestQuery ?? '', offset,
      fields: [...new Set([...columns.value, 'timestamp', 'level', 'message'])],
    })
    restoredOffset = offset !== '0'
    max.value = 0
    error.value = ''
    isOpen.value = true
    const { maxExportLimit, maxParallelExportRequests } = await loadLimits(current.client, current.limitsKey)
    if (id !== revision) return
    max.value = maxExportLimit && Number.isInteger(maxExportLimit) && maxExportLimit > 0
      ? Math.min(maxExportLimit, 2147483647) : DEFAULT_EXPORT_LIMIT
    parallel = maxParallelExportRequests && Number.isInteger(maxParallelExportRequests) && maxParallelExportRequests > 0
      ? maxParallelExportRequests : 1
    form.limit = String(Math.min(max.value, limit))
  }

  function cancel() {
    controller?.abort()
  }

  function close() {
    revision++
    cancel()
    controller = undefined
    progress.value = undefined
    isOpen.value = false
  }

  async function download() {
    const client = active.value?.client
    if (!client?.streamExport || !isOpen.value || controller || invalid.value) return
    const options: ExportOptions = {
      offset: Number(form.offset), limit: Number(form.limit),
      ...(form.format === 'csv'
        ? { format: 'csv', fields: [...new Set(form.fields.filter(field => field.trim()))] }
        : { format: 'jsonl' }),
    }
    const body: SavedExportRequest | ExportRequest = savedId.value
      ? { ...options, search_id: savedId.value }
      : { ...options, query: form.query, ...interval.toDates() }
    const name = 'search_id' in body ? body.search_id : body.from.replace(/[:.]/g, '-')
    const job = new AbortController()
    controller = job
    error.value = ''
    progress.value = { bytes: 0 }
    const request = client.streamExport.bind(client)
    try {
      await downloads.withSlot(client, parallel, () => generateAndDownloadFile({
        filename: `logs-${name}.${body.format}`,
        signal: job.signal,
        request: () => request(body, job.signal),
        onProgress: (bytes, total) => {
          if (controller === job) progress.value = { bytes, total }
        },
      }))
      if (controller !== job || job.signal.aborted) return
      isOpen.value = false
      useSeqUi().notify.success('Export complete.')
    } catch (reason) {
      if (controller !== job || job.signal.aborted || (reason instanceof Error && reason.name === 'AbortError')) return
      const message = await errorMessage(reason, job.signal)
      if (controller === job && !job.signal.aborted) error.value = message
    } finally {
      if (controller === job) {
        controller = undefined
        progress.value = undefined
      }
    }
  }

  watch(active, (next, previous) => {
    close()
    form.offset = '0'
    if (!next || next.client !== previous?.client || next.limitsKey !== previous.limitsKey ||
      next.savedId !== previous.savedId || next.run?.contextKey !== previous.run?.contextKey) {
      form.format = 'jsonl'
      form.limit = ''
    }
  }, { flush: 'sync' })
  onScopeDispose(close)
  return { available, savedId, isOpen, form, interval, max, progress, invalid, error, open, close, download, cancel }
}
