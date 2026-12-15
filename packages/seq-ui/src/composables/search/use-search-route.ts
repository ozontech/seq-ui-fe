import { computed } from 'vue'
import { useRouter, type LocationQuery, type LocationQueryRaw } from 'vue-router'
import { defaultRange, parseRange } from './range'
import type { ResultLocation, SearchLocation, SearchNavigation, SearchSpec, WidgetConfig } from './search-state'
import { aggregationConfig } from './widget-config'

export type SearchCodec = {
  decode: (query: LocationQuery) => SearchLocation
  encode: (spec: SearchSpec, widgets: WidgetConfig, results?: ResultLocation) => LocationQueryRaw
  encodeResults?: (spec: SearchSpec, results: ResultLocation) => LocationQueryRaw
  encodeWidgets: (widgets: WidgetConfig, expression: string) => LocationQueryRaw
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

export const standaloneCodec: SearchCodec = {
  decode({ q, from, to, ag, histogram }) {
    const aggregations = (Array.isArray(ag) ? ag : [ag]).flatMap(decodeAggregation)
    const widgets = { histogram: histogram === 'true', aggregations }
    const autoStart = q !== undefined || widgets.histogram || aggregations.length > 0
    const expression = (Array.isArray(q) ? q[0] : q) ?? ''
    return {
      expression: autoStart ? expression : null,
      range: parseRange(typeof from === 'string' ? from : undefined, typeof to === 'string' ? to : undefined),
      widgets,
    }
  },
  encode({ expression, range }, widgets) {
    return {
      q: expression,
      from: range.from === defaultRange.from ? undefined : String(range.from),
      to: range.to === defaultRange.to ? undefined : String(range.to),
      rangetype: undefined,
      page: undefined,
      ...widgetParams(widgets),
    }
  },
  encodeWidgets(widgets, expression) {
    return { q: expression, ...widgetParams(widgets) }
  },
}

export function useSearchRoute(codec: SearchCodec = standaloneCodec): SearchNavigation {
  const router = useRouter()
  const route = router.currentRoute
  const page = route.value.name
  const current = computed(() => route.value.name === page ? codec.decode(route.value.query) : undefined)

  function location(patch: LocationQueryRaw) {
    const { path, query, hash } = route.value
    return { path, query: { ...query, ...patch }, hash }
  }

  return {
    current,
    push(spec, widgets) {
      return router.push(location(codec.encode(spec, widgets)))
    },
    replaceWidgets(widgets) {
      // Removing the last widget from a legacy link must keep the empty search active.
      const state = current.value
      if (!state || state.expression === null) return
      return router.replace(location(codec.encodeWidgets(widgets, state.expression)))
    },
  }
}
