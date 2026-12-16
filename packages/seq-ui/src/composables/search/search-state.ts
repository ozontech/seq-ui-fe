import type { ComputedRef, Ref } from 'vue'
import type { LimitsSource } from '#seq-ui/api/search-limits'
import type { ResultView } from '#seq-ui/helpers/log-pagination'
import type { SortDirection } from '#seq-ui/types/shared'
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
  'fetchMessages' | 'fetchHistogram' | 'fetchAggregationsChunk'> &
  Partial<Pick<SeqUiServerService, 'fetchMessageById' | 'streamExport'>> & LimitsSource

export type { ResultView }

export type ResultLocation = { view: ResultView; order: SortDirection }

export type PaginationState = {
  // The target may differ from the committed page during loading or on error.
  view: ComputedRef<ResultView>
  displayedPage: ComputedRef<number | null>
  pageSize: ComputedRef<number>
  totalPages: ComputedRef<number | null>
  isChangingPage: ComputedRef<boolean>
  pageError: ComputedRef<string | undefined>
  setMode: (mode: ResultView['mode']) => void
  goToPage: (page: number) => void
}

// Keep the public snapshot independent of the transport and cancellation handles.
export type SearchExecution = Readonly<{
  run: SearchRun
  client: SearchClient
  limitsKey?: string
  pageSize: Promise<number>
  aggregationLimit: Promise<number>
  signal: AbortSignal
}>
export type ActiveSearch = Readonly<Ref<SearchExecution | null>>
export type SearchPhase = 'idle' | 'loading' | 'ready' | 'empty' | 'error'

export type WidgetConfig = { histogram: boolean; aggregations: AggregationConfig[] }
export type CompareIds = readonly [string, string]
export type SearchLocation = {
  // null means the initial screen. An empty string is an executed search.
  expression: string | null
  range: TimeRange
  widgets: WidgetConfig
  results?: ResultLocation
  preset?: TimeRange
  compare?: CompareIds
  columns?: string[]
}

export type SearchNavigation = {
  current: ComputedRef<SearchLocation | undefined>
  push: (spec: SearchSpec, widgets: WidgetConfig, results?: ResultLocation, preset?: TimeRange) => void
  replaceResults?: (spec: SearchSpec, results: ResultLocation, preset?: TimeRange) => void
  replaceWidgets: (widgets: WidgetConfig) => void
  replaceCompare?: (ids: CompareIds | undefined) => void
  replaceColumns?: (columns: string[]) => void
}
