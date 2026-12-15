import type { ComputedRef, Ref } from 'vue'
import type { SeqUiServerService } from '#seq-ui/api/services/seq-ui-server'
import type { AggregationConfig } from '#seq-ui/types/aggregations'
import type { TimeRange } from './range'

export type SearchSpec = Readonly<{ expression: string; range: TimeRange }>
export type SearchRun = Readonly<{
  id: number
  spec: SearchSpec
  requestQuery: string
  from: string
  to: string
  startedAt: number
  contextKey: string
}>

export type SearchClient = Pick<SeqUiServerService,
  'fetchMessages' | 'fetchHistogram' | 'fetchAggregationsChunk'>

// Keep the public snapshot independent of the transport and cancellation handles.
export type SearchExecution = Readonly<{
  run: SearchRun
  client: SearchClient
  signal: AbortSignal
}>
export type ActiveSearch = Readonly<Ref<SearchExecution | null>>
export type SearchPhase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export type WidgetConfig = { histogram: boolean; aggregations: AggregationConfig[] }
export type SearchLocation = {
  // null means the initial screen. An empty string is an executed search.
  expression: string | null
  range: TimeRange
  widgets: WidgetConfig
}

export type SearchNavigation = {
  current: ComputedRef<SearchLocation | undefined>
  push: (spec: SearchSpec, widgets: WidgetConfig) => void
  replaceWidgets: (widgets: WidgetConfig) => void
}
