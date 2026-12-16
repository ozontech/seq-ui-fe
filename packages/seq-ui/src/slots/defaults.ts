export const SLOT_NAMES = [
	'LogFieldValue',
	'NotFound',
	'SearchControls',
	'HistogramWidget',
	'AggregationWidget',
	'AggregationDrawer',
	'LogPagination',
	'LogTable',
	'LogExport',
	'LogView',
] as const

export type SlotName = typeof SLOT_NAMES[number]
