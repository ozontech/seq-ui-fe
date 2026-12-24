import { prop } from "#seq-ui/lib/prop-types";
import {
  getCoreRowModel,
  getExpandedRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useVueTable,
} from "@tanstack/vue-table";
import type {
  ColumnDef,
  ColumnSizingState,
  ExpandedState,
  InitialTableState,
  RowData,
  SortingState,
  Updater,
  VisibilityState,
  Table as TanstackTable,
  ColumnPinningState
} from "@tanstack/vue-table";
import { defineComponent, ref, toRef, watch, type VNode } from "vue";
import { useDataGridHeader } from "./data-grid-header";
import { useDataGridBody } from "./data-grid-body";
import { valueUpdater } from "#seq-ui/ui/table/utils";
import { Table } from "#seq-ui-kit";

// TODO: add virtualization
// https://tanstack.com/table/latest/docs/framework/react/examples/virtualized-infinite-scrolling
export const useDataGrid = <T extends RowData>() => {
  const DataGridHeader = useDataGridHeader<T>()
  const DataGridBody = useDataGridBody<T>()

  const DataGrid = defineComponent({
    name: 'DataGrid',
    props: {
      data: prop<T[]>().required(),
      columns: prop<ColumnDef<T>[]>().required(),
      getRowId: prop<(row: T, index: number) => string>().optional(),
      initialState: prop<InitialTableState>().optional(),
      isLoading: prop<boolean>().optional(),
      manualSorting: prop<boolean>().optional(false),
      sorting: prop<SortingState>().optional(),
      loadMore: prop<() => void>().optional(),
      renderExpanded: prop<(item: T, tableApi: TanstackTable<T>) => VNode>().optional(),
      whenVisibilityChange: prop<(state: VisibilityState) => void>().optional(),
      whenSortingChange: prop<(state: SortingState, changeSorting: (state: SortingState) => void) => void>().optional(),
    },
    setup(props) {
      // TODO: use performant column sizing
      // https://tanstack.com/table/latest/docs/framework/react/examples/column-resizing-performant
      const columnSizing = ref<ColumnSizingState>(props.initialState?.columnSizing ?? {})
      const columnVisibility = ref<VisibilityState>(props.initialState?.columnVisibility ?? {})
      const columnPinning = ref<ColumnPinningState>(props.initialState?.columnPinning ?? {})
      const sorting = ref<SortingState>(props.initialState?.sorting ?? [])
      const expanded = ref<ExpandedState>(props.initialState?.expanded ?? {})

      const whenSortingChange = (updaterOrValue: Updater<SortingState>) => {
        if (props.sorting) sorting.value = props.sorting
        valueUpdater(updaterOrValue, sorting)
        props.whenSortingChange?.(sorting.value, (state) => sorting.value = state)
      }
      const data = toRef(props, 'data');
      const columns = toRef(props, 'columns');

      const tableApi = useVueTable<T>({
        data,
        get columns() { return columns.value },
        getRowId: props.getRowId,
        columnResizeMode: 'onChange',
        getCoreRowModel: getCoreRowModel(),
        manualSorting: props.manualSorting,
        getSortedRowModel: getSortedRowModel(),
        getFilteredRowModel: getFilteredRowModel(),
        getExpandedRowModel: getExpandedRowModel(),
        onColumnSizingChange: updaterOrValue => valueUpdater(updaterOrValue, columnSizing),
        onColumnVisibilityChange: updaterOrValue => {
          valueUpdater(updaterOrValue, columnVisibility)
          props.whenVisibilityChange?.(columnVisibility.value)
        },
        onColumnPinningChange: updaterOrValue => valueUpdater(updaterOrValue, columnPinning),
        onSortingChange: whenSortingChange,
        onExpandedChange: updaterOrValue => valueUpdater(updaterOrValue, expanded),
        state: {
          get columnSizing() { return columnSizing.value },
          get columnVisibility() { return columnVisibility.value },
          get columnPinning() { return columnPinning.value },
          get sorting() { return props.sorting ?? sorting.value },
          get expanded() { return expanded.value },
        }
      })

      // Appending preserves objects in the confirmed prefix. Replacing a
      // page or a partial tail must not expand an unrelated event.
      watch(data, (rows, previous) => {
        if (!rows.length || expanded.value === true) {
          expanded.value = {}
          return
        }
        const keys = new Set(Object.keys(expanded.value))
        if (!keys.size) return
        for (let i = 0; i < previous.length && keys.size; i++) {
          const id = props.getRowId?.(previous[i], i) ?? String(i)
          if (keys.delete(id) && previous[i] !== rows[i]) delete expanded.value[id]
        }
      })

      watch(columns, () => {
        const newVisibility = props.initialState?.columnVisibility
        if (newVisibility) {
          columnVisibility.value = newVisibility
        }
      })

      return () => (
        <Table class="table-fixed w-full border-separate border-spacing-0">
          <DataGridHeader
            tableApi={tableApi}
            isLoading={props.isLoading}
          />
          <DataGridBody
            tableApi={tableApi}
            isLoading={props.isLoading}
            loadMore={props.loadMore}
            renderExpanded={props.renderExpanded}
          />
        </Table>
      )
    }
  })

  return DataGrid
}
