/**
 * Слоты: имя -> дефолтная реализация (модуль относительно src и имя экспорта).
 * Используется модулем Nuxt для генерации #seq-ui-slots и standalone-сборкой (slots/index.ts).
 */
export const SLOT_DEFAULTS = {
	LogFieldValue: { file: 'slots/log-field-value', name: 'default' },
	NotFound: { file: 'components/not-found/not-found', name: 'NotFound' },
	SearchControls: { file: 'components/log-controls/log-controls', name: 'LogControls' },
	HistogramWidget: { file: 'components/histogram-widget/histogram-widget', name: 'HistogramWidget' },
	AggregationWidget: { file: 'components/aggregations/aggregation', name: 'AggregationItem' },
	AggregationDrawer: { file: 'components/aggregation-drawer/aggregation-drawer', name: 'AggregationDrawer' },
	LogTable: { file: 'components/log-table/log-table', name: 'LogTable' },
	LogView: { file: 'components/log-view/log-view', name: 'LogView' },
} as const

export type SlotName = keyof typeof SLOT_DEFAULTS
