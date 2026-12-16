import { computed, defineComponent, onMounted, ref, type VNode } from "vue";
import type { ExtractPublicPropTypes } from "vue";
import { ChevronDown, ChevronUp } from "lucide-vue-next";
import { type ColumnDef, type SortingState, type Table } from "@tanstack/vue-table";
import type { EditToQueryOptions, Log } from '#seq-ui/composables/search'
import { prop } from "#seq-ui/lib/prop-types";
import { formatLogTime } from '#seq-ui/helpers/timezones'
import { useTimezoneStore } from '#seq-ui/stores/timezone'

import { useDataGrid, useDataGridColumnSettings } from "../data-grid";
import type { SortDirection } from "#seq-ui/types/shared";
import LogView from "#seq-ui-slots/LogView";


export const logTableProps = {
  data: prop<Log[]>().required(),
  keywords: prop<string[]>().required(),
  timeDirection: prop<SortDirection>().optional(),
  isLoading: prop<boolean>().optional(false),
  loadMore: prop<() => Promise<void>>().optional(),
  setTimeDirection: prop<(value: SortDirection) => void>().optional(),
  query: prop<string>().optional(),
  selectedColumns: prop<string[]>().optional(),
  whenColumnsChange: prop<(names: string[]) => void>().optional(),
  whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
  pinned: prop<string[]>().optional([]),
  renderCell: prop<(key: string, item: Log) => VNode>().optional(),
  renderExpanded: prop<(item: Log, tableApi: Table<Log>) => VNode>().optional(),
}

export type LogTableProps = ExtractPublicPropTypes<typeof logTableProps>

const FIXED_WIDTH = {
  TIME: 250,
  ACTIONS: 36,
  OFFSET: 200,
}

export const LogTable = defineComponent({
  name: 'LogTable',
  props: logTableProps,
  setup(props) {
    const zone = useTimezoneStore()
    const wrapperRef = ref<HTMLDivElement>()
    const messageWidth = ref(300)
    const DataGrid = useDataGrid<Log>()
    const DataGridColumnSettings = useDataGridColumnSettings<Log>()

    const additionalFields = computed(() => {
      const fields = new Set(props.keywords.filter(name => !['timestamp', 'message', 'actions'].includes(name)))
      const selected = props.selectedColumns?.filter(name => fields.has(name)) ?? []
      return [...new Set([...selected, ...fields])]
    })

    const additionalColumns = computed(() => additionalFields.value.map((column): ColumnDef<Log> => ({
        id: column,
        accessorFn: item => item[column],
        header: () => <div class='text-left'>{column}</div>,
        enableSorting: false,
        enableResizing: true,
        cell: ({ column, row }) => {
          const view = props.renderCell?.(column.id, row.original)
          if (view) {
            return view
          }

          return <>{row.getValue(column.id)}</>
        }
      }))
    )

    const columns = computed((): ColumnDef<Log>[] => [
      {
        accessorKey: 'timestamp',
        header: () => <div class='text-left'>Timestamp</div>,
        sortDescFirst: true,
        enableSorting: true,
        enableResizing: false,
        enableHiding: false,
        size: FIXED_WIDTH.TIME,
        maxSize: FIXED_WIDTH.TIME,
        cell: ({ column, row }) => {
          const view = props.renderCell?.(column.id, row.original)
          if (view) {
            return view
          }

          const timestamp = row.getValue<string>(column.id)
          const [date, time] = formatLogTime(timestamp, zone.timezone.name).split(' ')

          return (
            <div class="text-left">
              <span class="font-medium">{date}</span>{' '}
              <span>{time}</span>
            </div>
          )
        },
      },
      {
        accessorKey: 'message',
        header: () => <div class='text-left'>Message</div>,
        enableSorting: false,
        enableResizing: true,
        enableHiding: false,
        minSize: 500,
        size: messageWidth.value,
        maxSize: 1000,
        cell: ({ column, row }) => {
          const view = props.renderCell?.(column.id, row.original)
          if (view) {
            return view
          }

          return (
            <div class='text-left text-ellipsis overflow-hidden'>
              {row.getValue<string>(column.id)}
            </div>
          )
        },
      },
      ...additionalColumns.value,
      {
        accessorKey: 'actions',
        header: (headerContext) => (
          <DataGridColumnSettings headerContext={headerContext} />
        ),
        enableSorting: false,
        enableResizing: false,
        enableHiding: false,
        minSize: FIXED_WIDTH.ACTIONS,
        size: FIXED_WIDTH.ACTIONS,
        maxSize: FIXED_WIDTH.ACTIONS,
        cell: ({ column, row }) => {
          const view = props.renderCell?.(column.id, row.original)
          if (view) {
            return view
          }

          return row.getIsExpanded()
            ? <ChevronUp class="transition-opacity group-hover:opacity-50 opacity-0"/>
            : <ChevronDown class="transition-opacity group-hover:opacity-50 opacity-0"/>
        }
      }
    ])

    // сортировка колонки timestamp должна быть активна всегда
    const whenSortingChange = (state: SortingState, changeState: (state: SortingState) => void) => {
      if (state.length === 0) {
        changeState([{ id: 'timestamp', desc: true }])
      }

      const direction = state.find(item => item.id === 'timestamp')?.desc ?? true ? 'desc' : 'asc'
      props.setTimeDirection?.(direction)
    }

    const initialState = computed(() => {
      const defaultColumns = ['timestamp', 'message', 'actions'].map(column => [column, true])
      const restColumns = additionalFields.value.map(name => [name, props.selectedColumns?.includes(name) ?? false])

      return {
        columnVisibility: Object.fromEntries([...restColumns, ...defaultColumns]),
        sorting: [{ id: 'timestamp', desc: props.timeDirection !== 'asc' }],
        columnPinning: { left: ['timestamp', 'message'], right: ['actions'] }
      }
    })

    const renderExpanded = (item: Log, tableApi: Table<Log>) => {
      if (props.renderExpanded) {
        return props.renderExpanded(item, tableApi)
      }

      return (
        <LogView
          log={item}
          query={props.query}
          pinned={props.pinned}
        />
      )
    }

    onMounted(() => {
      if (wrapperRef.value) {
        messageWidth.value = wrapperRef.value?.offsetWidth - FIXED_WIDTH.ACTIONS - FIXED_WIDTH.TIME - FIXED_WIDTH.OFFSET
      }
    })

    return () => (
      <div ref={wrapperRef}>
        <DataGrid
          columns={columns.value}
          data={props.data}
          getRowId={(log, index) => log._id ? 'event:' + log._id : 'row:' + index}
          initialState={initialState.value}
          isLoading={props.isLoading}
          loadMore={props.loadMore}
          renderExpanded={renderExpanded}
          manualSorting={!!props.setTimeDirection}
          sorting={props.setTimeDirection && props.timeDirection ? initialState.value.sorting : undefined}
          whenSortingChange={whenSortingChange}
          whenVisibilityChange={visibility => props.whenColumnsChange?.(
            additionalFields.value.filter(name => visibility[name]),
          )}
        />
      </div>
    )
  }
})
