import type { ComputedRef } from 'vue'
import type { Aggregation } from '#seq-ui/types/aggregations'
import type { TimeRange } from './range'

export type SearchSpec = Readonly<{ expression: string; range: TimeRange }>
export type SearchRun = Readonly<{ spec: SearchSpec; from: string; to: string }>
export type WidgetConfig = { histogram: boolean; aggregations: Aggregation[] }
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
