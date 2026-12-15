import { computed, onScopeDispose, shallowReactive } from 'vue'
import { chunk, groupBy } from 'lodash'
import { sub } from 'date-fns'

import { LINEAR_CHART_POINTS_LIMIT } from '#seq-ui/constants/search'
import { addRequestDelay } from '#seq-ui/helpers/add-request-delay'
import { getClosestPrettyTime } from '#seq-ui/helpers/closest-pretty-time'
import { isEmptyDuration } from '#seq-ui/helpers/duration'
import type { Duration } from '#seq-ui/types/duration'
import type { AggregationEntry, AggregationResult } from '#seq-ui/types/aggregations'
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
}

export function useAggregationResults(active: ActiveSearch) {
  const results = shallowReactive(new Map<string, AggregationResult>())
  // The job object is the revision token, including for work still in the queue.
  const jobs = new Map<string, Job>()
  const isPending = (job: Job) => jobs.get(job.entry.id) === job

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

  async function fetchBatch(batch: Job[], current: SearchExecution) {
    const targets = batch.filter(isPending)
    if (!targets.length) return
    const controller = new AbortController()
    for (const job of targets) job.controller = controller
    const { from, to } = targets[0].params
    const [step] = getClosestPrettyTime({ from, to, count: LINEAR_CHART_POINTS_LIMIT })

    const response = await current.client.fetchAggregationsChunk({
      ...targets[0].params,
      aggs: targets.map(({ entry }) => ({ ...entry.config, interval: `${step}ms` })),
    }, controller.signal).catch(() => null)

    if (current !== active.value || controller.signal.aborted || current.signal.aborted) return
    targets.forEach((job, position) => {
      if (!isPending(job)) return
      const { id } = job.entry
      jobs.delete(id)
      const item = response?.data?.[position]
      if (!item) {
        const error = typeof response?.error === 'string' ? response.error : 'Could not load aggregation.'
        results.set(id, { phase: 'error', from, to, error })
        return
      }
      results.set(id, {
        phase: 'ready', from, to, data: item.aggregation, total: item.total, updatedAt: new Date(),
      })
    })
  }

  async function load(entries: AggregationEntry[], limit: number) {
    const current = active.value
    if (!current) return
    const queued = entries.map(entry => {
      remove(entry.id)
      const params = parameters(entry, current.run)
      const job = { entry, params }
      jobs.set(entry.id, job)
      results.set(entry.id, { phase: 'loading', from: params.from, to: params.to })
      return job
    })
    const groups = groupBy(queued, job => JSON.stringify(job.params))
    const batches = Object.values(groups).flatMap(group => chunk(group, limit))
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
