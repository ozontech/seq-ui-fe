export const SLOT_NAMES = [
	'LogFieldValue',
	'NotFound',
	'SearchControls',
	'HistogramWidget',
	'AggregationWidget',
	'AggregationDrawer',
	'LogTable',
	'LogView',
] as const

export type SlotName = typeof SLOT_NAMES[number]
