import type { Column, RowData } from '@tanstack/table-core'
import type { VNodeChild } from 'vue'

declare module '@tanstack/table-core' {
	interface ColumnDefBase<TData extends RowData, TValue = unknown> {
		/** Рендер иконки фильтра в заголовке колонки data-grid */
		filter?: (column: Column<TData, TValue>) => VNodeChild
	}
}
