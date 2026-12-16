import { computed, onScopeDispose, shallowReactive } from 'vue'
import { chunk, groupBy } from 'lodash'
import { sub } from 'date-fns'

import { combinedSeries, widgetMetrics } from '#seq-ui/helpers/widget-series'
import type { AggregationTSData } from '#seq-ui/normalizers/aggregations'
import { linearStep } from '#seq-ui/helpers/linear-series'
import { addRequestDelay } from '#seq-ui/helpers/add-request-delay'
import { isEmptyDuration } from '#seq-ui/helpers/duration'
import type { Duration } from '#seq-ui/types/duration'
import type { AggregationEntry, AggregationMetric, AggregationResult } from '#seq-ui/types/aggregations'
import type { ActiveSearch, SearchExecution, SearchRun } from './search-state'

function parameters({ config }: AggregationEntry, run: SearchRun) {
  function boundary(value: Duration | undefined, fallback: string) {
    if (!value || isEmptyDuration(value)) return fallback
    return (value.date ?? sub(run.startedAt, value)).toISOString()
  }
  return {
    query: config.query || run.requestQuery,
    from: boundary(config.from, run.from),
    to: boundary(config.to, run.to),
    timeseries: config.showType === 'linear-chart',
  }
}

type Job = {
  entry: AggregationEntry
  params: ReturnType<typeof parameters>
  controller?: AbortController
  parts: AggregationResult[]
}
type Target = { job: Job; metric: AggregationMetric }

export function useAggregationResults(active: ActiveSearch) {
  const results = shallowReactive(new Map<string, AggregationResult>())
  // The job object is the revision token, including for work still in the queue.
  const jobs = new Map<string, Job>()
  const isPending = ({ job }: Target) => jobs.get(job.entry.id) === job

  function remove(id: string) {
    const controller = jobs.get(id)?.controller
    jobs.delete(id)
    results.delete(id)
    // A batch can still have other live subscribers at different positions.
    if (controller && !Array.from(jobs.values()).some(job => job.controller === controller)) {
      controller.abort()
    }
  }

  function clear() {
    for (const job of jobs.values()) job.controller?.abort()
    jobs.clear()
    results.clear()
  }
  onScopeDispose(clear)

  function publish(job: Job) {
    const { entry: { id, config }, params: { from, to }, parts } = job
    if (config.secondary && parts.length < 2) return
    jobs.delete(id)
    if (!config.secondary) {
      results.set(id, parts[0])
      return
    }
    if (parts.every(part => part.error)) {
      const error = [...new Set(parts.map(part => part.error))].join(' ')
      results.set(id, { phase: 'error', from, to, error })
      return
    }
    const data = combinedSeries(config, parts.map(part => (part.data ?? []) as AggregationTSData))
    const warnings = new Set(parts.flatMap((part, index) =>
      part.error ? ['Calculation ' + (index + 1) + ' failed. ' + part.error] : part.warning ?? [],
    ))
    results.set(id, {
      phase: 'ready', from, to, data, total: data.length, updatedAt: new Date(),
      warning: [...warnings].join(' ') || undefined,
    })
  }

  async function fetchBatch(batch: Target[], current: SearchExecution) {
    const targets = batch.filter(isPending)
    if (!targets.length) return
    const controller = new AbortController()
    for (const { job } of targets) job.controller = controller
    const { from, to } = targets[0].job.params
    const step = linearStep(from, to)

    const response = await current.client.fetchAggregationsChunk({
      ...targets[0].job.params,
      aggs: targets.map(({ metric }) => ({ ...metric, interval: `${step}ms` })),
    }, controller.signal).catch((reason: unknown) => ({
      data: undefined, warning: undefined,
      error: reason instanceof Error || typeof reason === 'string' ? reason : null,
    }))

    if (current !== active.value || controller.signal.aborted || current.signal.aborted) return
    targets.forEach((target, position) => {
      if (!isPending(target)) return
      const { job } = target
      const item = response?.data?.[position]
      if (!item || response?.error) {
        const message = response?.error instanceof Error ? response.error.message : response?.error
        const error = message || response?.warning || 'Could not load aggregation.'
        job.parts.push({ phase: 'error', from, to, error })
      } else {
        job.parts.push({
          phase: 'ready', from, to, data: item.aggregation, total: item.total, updatedAt: new Date(),
          warning: response?.warning,
        })
      }
      publish(job)
    })
  }

  async function load(entries: AggregationEntry[], limit: number) {
    const current = active.value
    if (!current) return
    const queued = entries.flatMap(entry => {
      remove(entry.id)
      const params = parameters(entry, current.run)
      const job: Job = { entry, params, parts: [] }
      jobs.set(entry.id, job)
      results.set(entry.id, { phase: 'loading', from: params.from, to: params.to })
      return widgetMetrics(entry.config).map(metric => ({ job, metric }))
    })
    const groups = Object.values(groupBy(queued, ({ job }) => JSON.stringify(job.params)))
    // Register jobs before awaiting limits so refresh/delete can invalidate them.
    // Single calculations (including a preview or a retry) need not wait for metadata.
    const serverLimit = groups.some(group => group.length > 1) ? await current.aggregationLimit : 1
    if (current !== active.value || current.signal.aborted) return
    const batches = groups.flatMap(group => chunk(group.filter(isPending), Math.min(serverLimit, limit)))
    for (const [index, batch] of batches.entries()) {
      if (current !== active.value || current.signal.aborted) return
      if (!batch.some(isPending)) continue
      const request = fetchBatch(batch, current)
      if (index === batches.length - 1) return request
      await addRequestDelay(request, 1000, current.signal)
    }
  }

  return { results, load, remove, clear, enabled: computed(() => !!active.value) }
}
