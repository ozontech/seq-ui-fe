import { computed, onScopeDispose, reactive, ref, watch } from 'vue'
import { isAxiosError } from 'axios'
import { useSeqUi } from '#seq-ui/adapters'
import { getDelayedApi, type StartRequest } from '#seq-ui/api/services/delayed'
import { SeqapiV1AggregationFuncDto } from '#seq-ui/api/generated/seq-ui-server'
import { widgetMetrics } from '#seq-ui/helpers/widget-series'
import { aggregationConfig } from '../search/widget-config'
import { countRate, linearStep } from '#seq-ui/helpers/linear-series'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import { durationToSeconds } from '#seq-ui/helpers/duration'
import { useInterval } from '../use-interval'
import { resolveRange } from '../search/range'
import type { WidgetConfig } from '../search/search-state'
import { useDelayedEditor } from './editor'

export type DelayedInput = {
  query: string
  from: string
  to: string
  widgets: WidgetConfig
  withDocs?: boolean
  size?: number
  retention?: string
  fields?: string[]
}

export type DelayedStart = ReturnType<typeof useDelayedStart>

function retentionDays(value = '') {
  // /fetch can serialize a protobuf duration as "seconds:86400".
  const seconds = /^seconds:\s*(\d+)$/.exec(value)?.[1]
  const hours = /^(\d+)h$/.exec(value)?.[1]
  const days = Number(seconds) / 86400 || Number(hours) / 24
  return Number.isInteger(days) && days > 0 ? days : 1
}

export function buildDelayedRequest(input: DelayedInput, days: number): StartRequest {
  const { query, from, to, widgets, size, withDocs } = input
  if (!(Date.parse(from) < Date.parse(to))) throw new Error('Choose a valid time range.')
  if (!Number.isInteger(days) || days < 1 || days > 5) throw new Error('Choose a retention period of 1 to 5 days.')
  if (withDocs && (!size || !Number.isInteger(size) || size < 1 || size > 100_000)) {
    throw new Error('Choose a document limit between 1 and 100,000.')
  }
  if (!withDocs && !widgets.histogram && !widgets.aggregations.length) {
    throw new Error('Save documents or include at least one widget.')
  }
  const body: StartRequest = {
    query, from, to, retention: days * 24 + 'h', with_docs: !!withDocs, size: withDocs ? size! : 0,
  }
  if (widgets.histogram) {
    const [step] = getClosestPrettyTime({ from, to, count: 30 })
    body.histogram = { interval: step + 'ms' }
  }
  if (widgets.aggregations.length) {
    const step = linearStep(from, to)
    const reserved = new Set(widgets.aggregations.map(widget => widget.widgetId))
    const used = new Set<string>()
    let nextId = 0
    const layout = widgets.aggregations.flatMap(widget => {
      const config = aggregationConfig(widget)
      if (!config) throw new Error('Check aggregation settings.')
      const { width, height, showType, widgetName } = config
      let widgetId = config.widgetId
      // A saved task has one metadata entry per server query. Unrelated
      // widgets must not be merged even if the host copied an existing ID.
      if ((widgetId && used.has(widgetId)) || (!widgetId && config.secondary)) {
        do { widgetId = 'chart-' + ++nextId } while (reserved.has(widgetId))
      }
      if (widgetId) used.add(widgetId)
      return widgetMetrics(config).map(({ field, fn, groupBy, quantiles, bucketRate }) => ({
        field, fn, groupBy, quantiles, width, height, showType, widgetName, widgetId,
        bucketRate: countRate(fn, showType, bucketRate),
      }))
    })
    body.aggregations = layout.map(({ fn, field, groupBy, quantiles, showType, bucketRate }) => ({
      target_bucket_rate: bucketRate,
      agg_func: fn, field, group_by: groupBy,
      quantiles: fn === SeqapiV1AggregationFuncDto.AfQuantile ? quantiles : undefined,
      interval: showType === 'linear-chart' ? step + 'ms' : undefined,
    }))
    body.meta = JSON.stringify(layout)
  }
  return body
}

export function useDelayedStart(onCreated: (id: string) => Promise<void>) {
  const interval = useInterval()
  const editor = useDelayedEditor()
  const form = reactive({
    query: '', days: '1', withDocs: true, size: '1000', histogram: false, choices: editor.choices,
  })
  const isOpen = ref(false)
  const pending = ref(false)
  const error = ref('')
  const createdId = ref('')
  const available = computed(() => !!useSeqUi().auth.user.value?.name)
  let current: AbortController | undefined

  function open(input: DelayedInput) {
    if (!available.value || isOpen.value) return
    const { query, from, to, widgets } = input
    interval.setInterval({ date: new Date(from) }, { date: new Date(to) })
    form.query = query
    form.histogram = widgets.histogram
    editor.initialize(widgets.aggregations, query, input.fields)
    form.withDocs = input.withDocs ?? !(form.histogram || form.choices.some(item => item.selected))
    form.size = String(input.size || 1000)
    form.days = String(retentionDays(input.retention))
    error.value = createdId.value = ''
    isOpen.value = true
  }

  function build() {
    const from = interval.from.value
    const to = interval.to.value
    const range = from.date && to.date
      ? { from: from.date.toISOString(), to: to.date.toISOString() }
      : resolveRange({ from: durationToSeconds(from), to: durationToSeconds(to) })
    return buildDelayedRequest({
      query: form.query, ...range, size: Number(form.size), withDocs: form.withDocs,
      widgets: {
        histogram: form.histogram,
        aggregations: form.choices.filter(item => item.selected).map(item => item.config),
      },
    }, Number(form.days))
  }

  const invalid = computed(() => {
    try { build(); return '' }
    catch (e) { return e instanceof Error ? e.message : 'Check the request settings.' }
  })

  function close() {
    editor.close()
    current?.abort()
    current = undefined
    pending.value = false
    isOpen.value = false
  }

  async function submit() {
    if (!isOpen.value || editor.open.value || !available.value || pending.value || invalid.value) return
    const job = new AbortController()
    current = job
    pending.value = true
    error.value = ''
    try {
      if (!createdId.value) {
        const id = await getDelayedApi().start(build(), job.signal)
        if (job.signal.aborted) return
        createdId.value = id
      }
      await onCreated(createdId.value)
      if (!job.signal.aborted) close()
    } catch (reason) {
      if (job.signal.aborted) return
      const status = isAxiosError(reason) && reason.response?.status
      error.value = createdId.value ? 'The request was created. Open the saved result again.'
        : status === 401 || status === 403 ? 'Access denied.'
        : status === 400 ? 'The server rejected this request. Check the settings and feature availability.'
        : 'Could not confirm creation. Check Delayed requests before trying again.'
    } finally {
      if (job === current) {
        current = undefined
        pending.value = false
      }
    }
  }

  watch([() => useSeqUi().auth.user.value?.name, () => useSeqUi().http, () => useSeqUi().config.apiUrl], close, { flush: 'sync' })
  onScopeDispose(close)
  return { isOpen, form, editor, interval, available, invalid, error, pending, createdId, open, close, submit }
}
