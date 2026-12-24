import { computed, watch } from 'vue'
import { useRouter, type LocationQuery, type LocationQueryRaw, type Router } from 'vue-router'
import { parsePage } from '#seq-ui/helpers/log-pagination'
import { isLogId } from '#seq-ui/normalizers/events'
import { defaultRange, parseRange, type TimeRange } from './range'
import type { CompareIds, ResultLocation, SearchLocation, SearchNavigation, SearchSpec, WidgetConfig } from './search-state'
import { aggregationConfig } from './widget-config'
import { parseColumns } from './use-log-columns'

export type SearchCodec = {
  decode: (query: LocationQuery) => SearchLocation
  encode: (spec: SearchSpec, widgets: WidgetConfig, results?: ResultLocation) => LocationQueryRaw
  encodeResults?: (spec: SearchSpec, results: ResultLocation) => LocationQueryRaw
  encodeWidgets: (widgets: WidgetConfig, expression: string) => LocationQueryRaw
  encodeCompare?: (ids: CompareIds | undefined) => LocationQueryRaw
  encodeColumns?: (columns: string[]) => LocationQueryRaw
}

function decodeCompare(raw: LocationQuery[string]): CompareIds | undefined {
  const ids = Array.isArray(raw) ? raw : raw?.split(',')
  if (ids?.length !== 2) return
  const [a, b] = ids
  if (!isLogId(a) || !isLogId(b) || a === b) return
  return [a, b]
}

function decodeAggregation(raw: string | null) {
  if (!raw) return []
  try {
    const config = aggregationConfig(JSON.parse(raw))
    return config ? [config] : []
  } catch {
    return []
  }
}

function widgetParams({ histogram, aggregations }: WidgetConfig) {
  return {
    histogram: histogram ? 'true' : undefined,
    ag: aggregations.length ? aggregations.map(ag => JSON.stringify(ag)) : undefined,
  }
}

function resultParams({ expression, range }: SearchSpec, results?: ResultLocation) {
  const page = results?.view.mode === 'pages' ? results.view.page : undefined
  return {
    q: expression,
    from: range.from === defaultRange.from ? undefined : String(range.from),
    to: range.to === defaultRange.to ? undefined : String(range.to),
    rangetype: undefined,
    page: page === undefined ? undefined : String(page),
    order: page !== undefined || results?.order === 'asc' ? results?.order : undefined,
  }
}

export const standaloneCodec: SearchCodec = {
  decode({ q, from, to, ag, histogram, page, order, compare, columns }) {
    const aggregations = (Array.isArray(ag) ? ag : [ag]).flatMap(decodeAggregation)
    const widgets = { histogram: histogram === 'true', aggregations }
    const autoStart = q !== undefined || widgets.histogram || aggregations.length > 0
    const number = parsePage(page)
    const expression = (Array.isArray(q) ? q[0] : q) ?? ''
    return {
      expression: autoStart ? expression : null,
      compare: decodeCompare(compare),
      columns: parseColumns(columns),
      range: parseRange(typeof from === 'string' ? from : undefined, typeof to === 'string' ? to : undefined),
      widgets,
      results: {
        view: autoStart && number ? { mode: 'pages', page: number } : { mode: 'scroll' },
        order: order === 'asc' ? 'asc' : 'desc',
      },
    }
  },
  encode(spec, widgets, results) {
    return { ...resultParams(spec, results), ...widgetParams(widgets) }
  },
  encodeResults: resultParams,
  encodeColumns: columns => ({ columns: columns.join(',') }),
  encodeCompare(ids) {
    // Keep traditional links readable. Repeated keys preserve IDs containing commas.
    return { compare: ids?.some(id => id.includes(',')) ? [...ids] : ids?.join(',') }
  },
  encodeWidgets(widgets, expression) {
    return { q: expression, ...widgetParams(widgets) }
  },
}

export function useSearchRoute(codec: SearchCodec = standaloneCodec): SearchNavigation {
  return createSearchNavigation(useRouter(), codec)
}

export function createSearchNavigation(router: Router, codec: SearchCodec = standaloneCodec): SearchNavigation {
  const route = router.currentRoute
  const page = route.value.name
  const current = computed(() => {
    if (route.value.name !== page) return
    const location = codec.decode(route.value.query)
    const saved = router.options.history.state?.seqUiPreset
    if (Array.isArray(saved) && saved.length === 2 && typeof location.range.from === 'string') {
      return { ...location, preset: parseRange(String(saved[0]), String(saved[1])) }
    }
    return location
  })

  // Coalesce overlapping widget and position updates while a guard is pending.
  // Never apply an unconfirmed patch to a different history entry.
  type Patch = {
    base: typeof route.value
    query: LocationQueryRaw
    expression: string | null
    push: boolean
    preset?: TimeRange
  }
  let pending: Patch | undefined
  async function write(query: LocationQueryRaw, expression: string | null, push: boolean, preset?: TimeRange) {
    const base = route.value
    const prior = pending?.base === base ? pending : undefined
    const patch = { base, expression, push, preset, query: { ...base.query, ...prior?.query, ...query } }
    pending = patch
    const state = { seqUiPreset: preset ? [preset.from, preset.to] : null }
    const target = { path: base.path, hash: base.hash, query: patch.query, state }
    // Confirming the dates of a frozen window changes only history.state.
    // Vue Router would otherwise skip the replacement as a duplicate URL.
    const saved = current.value?.preset
    const force = saved?.from !== preset?.from || saved?.to !== preset?.to
    try {
      return await (push ? router.push(target) : router.replace({ ...target, force }))
    } finally {
      if (pending === patch) pending = undefined
    }
  }

  if (codec === standaloneCodec) {
    watch(route, next => {
      if (next.name === page && next.query.page !== undefined && !parsePage(next.query.page)) {
        void write({ page: undefined }, current.value?.expression ?? null, false, current.value?.preset)
      }
    }, { immediate: true })
  }

  const encodeResults = codec.encodeResults
  const encodeCompare = codec.encodeCompare
  const encodeColumns = codec.encodeColumns
  function replace(query: LocationQueryRaw) {
    const prior = pending?.base === route.value ? pending : undefined
    const state = prior ?? current.value
    if (!state) return
    return write(query, state.expression, prior?.push ?? false, state.preset)
  }
  return {
    current,
    push(spec, widgets, results, preset) {
      return write(codec.encode(spec, widgets, results), spec.expression, true, preset)
    },
    replaceResults: encodeResults && ((spec, results, preset) =>
      write(encodeResults(spec, results), spec.expression, false, preset)),
    replaceCompare: encodeCompare && (ids => replace(encodeCompare(ids))),
    replaceColumns: encodeColumns && (columns => replace(encodeColumns(columns))),
    replaceWidgets(widgets) {
      const prior = pending?.base === route.value ? pending : undefined
      const state = prior ?? current.value
      if (!state || state.expression === null) return
      return write(codec.encodeWidgets(widgets, state.expression), state.expression, prior?.push ?? false, state.preset)
    },
  }
}
