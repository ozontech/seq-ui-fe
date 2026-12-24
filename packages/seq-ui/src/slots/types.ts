import type { Log } from '#seq-ui/types/messages'

/**
 * Пропсы слотов — публичный контракт: хост реализует компонент с такими пропсами
 * и подставляет его через опцию `seqUi.slots` в nuxt.config.
 */
export type LogFieldValueProps = {
	name: keyof Log
	log: Log
}

export type { LogControlsProps as SearchControlsProps } from '#seq-ui/components/log-controls/log-controls'
export type { HistogramWidgetProps } from '#seq-ui/components/histogram-widget/histogram-widget'
export type { AggregationItemProps as AggregationWidgetProps } from '#seq-ui/components/aggregations/aggregation'
export type { AggregationDrawerProps } from '#seq-ui/components/aggregation-drawer/aggregation-drawer'
export type { LogPaginationProps } from '#seq-ui/components/log-pagination'
export type { LogTableProps } from '#seq-ui/components/log-table/log-table'
export type { DelayedStartProps } from '#seq-ui/components/delayed/start'
export type { LogExportProps } from '#seq-ui/components/log-export'
export type { LogCompareProps } from '#seq-ui/components/log-compare'
export type { LogViewProps } from '#seq-ui/components/log-view/log-view'
export type { LogFieldActions } from '#seq-ui/components/log-field/actions'
