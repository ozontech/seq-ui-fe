// Supported search entry point for Vue pages and Nuxt hosts.
// Execution handles, request queues and per-run clients stay private.
export { useLogSearch, type LogSearch, type LogSearchOptions } from './use-log-search'
export { useLogCompare, type LogCompare } from './use-log-compare'
export type { DelayedStart, DelayedInput } from '../delayed/start'
export type { StartRequest } from '#seq-ui/api/services/delayed'
export type { LogExport } from './use-log-export'
export type { ExportRequest, SavedExportRequest } from '#seq-ui/api/services/seq-ui-server'
export { useSearchMetadata } from './use-search-metadata'
export { useSearchRoute, standaloneCodec, type SearchCodec } from './use-search-route'
export { defaultRange, parseRange, resolveRange, type TimeRange } from './range'
export type {
  CompareIds, PaginationState, ResultLocation, ResultView,
  SearchClient, SearchLocation, SearchNavigation, SearchPhase, SearchRun, SearchSpec, WidgetConfig,
} from './search-state'
export type { FetchMessagesRequest, FetchMessagesNormalizedData, PageRequest } from '#seq-ui/api/services/seq-ui-server'
export type { AggregationsState } from '../aggregations'
export type { HistogramState } from '../use-histogram'
export type { IntervalState } from '../use-interval'
export type { AggregationMetric, AggregationConfig, AggregationView, AggregationResult } from '#seq-ui/types/aggregations'
export type { EditToQueryOptions } from '#seq-ui/types/input'
export type { Log } from '#seq-ui/types/messages'
export type { SortDirection } from '#seq-ui/types/shared'
