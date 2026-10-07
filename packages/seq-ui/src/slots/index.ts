// Дефолтные реализации слотов (standalone-сборка). В Nuxt модуль слоя генерирует аналогичный файл
// по SLOT_DEFAULTS, подставляя компоненты хоста, и направляет на него алиас #seq-ui-slots.
export { default as LogFieldValue } from './log-field-value'
export { NotFound } from '#seq-ui/components/not-found/not-found'
export { LogControls as SearchControls } from '#seq-ui/components/log-controls/log-controls'
export { HistogramWidget } from '#seq-ui/components/histogram-widget/histogram-widget'
export { AggregationItem as AggregationWidget } from '#seq-ui/components/aggregations/aggregation'
export { AggregationDrawer } from '#seq-ui/components/aggregation-drawer/aggregation-drawer'
export { LogTable } from '#seq-ui/components/log-table/log-table'
export { LogView } from '#seq-ui/components/log-view/log-view'
export type * from './types'
