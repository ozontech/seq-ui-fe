import { computed, defineComponent, onMounted, ref, watch, type VNode } from "vue";
import type { ExtractPublicPropTypes } from "vue";
import { ChevronDown, ChevronUp, Columns2 } from "lucide-vue-next";
import { Button } from '#seq-ui-kit'
import { type ColumnDef, type SortingState, type Table } from "@tanstack/vue-table";
import type { EditToQueryOptions, Log } from '#seq-ui/composables/search'
import { isAdditionalLogColumn } from '#seq-ui/composables/search/use-log-columns'
import type { LogFieldActions } from '#seq-ui/components/log-field/actions'
import { prop } from "#seq-ui/lib/prop-types";
import { formatLogTime } from '#seq-ui/helpers/timezones'
import { isLogId } from '#seq-ui/normalizers/events'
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
  whenMoveColumnToStart: prop<(name: string) => void>().optional(),
  topValueFields: prop<ReadonlySet<string>>().optional(),
  queryFields: prop<ReadonlySet<string>>().optional(),
  whenShowTopValues: prop<(key: string) => void>().optional(),
  whenEditQuery: prop<(edit: EditToQueryOptions) => void>().optional(),
  fieldSearchHref: prop<(key: string, value: string) => string | undefined>().optional(),
  compareIds: prop<readonly string[]>().optional(),
  whenCompareToggle: prop<(log: Log) => void>().optional(),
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
    const loadingMaxHeight = ref('0px')
    watch([wrapperRef, () => props.isLoading], ([wrapper, loading], _, onCleanup) => {
      if (!wrapper || !loading) return

      // Fit the skeletons above the page's bottom gap and padding.
      const fitSkeletons = () => {
        const top = Math.ceil(wrapper.getBoundingClientRect().top + window.scrollY)
        loadingMaxHeight.value = `calc(100dvh - ${top}px - 2 * var(--seq-page-gap, 20px))`
      }
      fitSkeletons()
      window.addEventListener('resize', fitSkeletons)
      onCleanup(() => window.removeEventListener('resize', fitSkeletons))
    }, { flush: 'post' })
    const messageWidth = ref(300)
    const DataGrid = useDataGrid<Log>()
    const DataGridColumnSettings = useDataGridColumnSettings<Log>()
    const actionsWidth = computed(() => FIXED_WIDTH.ACTIONS + (props.whenCompareToggle ? 32 : 0))
    const fieldQuery = computed(() => props.whenEditQuery && ({
      fields: props.queryFields ?? new Set(props.keywords),
      edit: props.whenEditQuery,
      searchHref: props.fieldSearchHref,
    }))

    // A row can contain fields missing from the search index. Keep explicit
    // selections available even if the next batch has no value for that key.
    const visibleFields = computed(() => new Set(props.selectedColumns?.filter(isAdditionalLogColumn)))
    const additionalFields = computed(() => Array.from(
      new Set([...visibleFields.value, ...props.keywords.filter(isAdditionalLogColumn)])
    ))
    const fieldActions = computed<LogFieldActions | undefined>(() => {
      if (!props.whenMoveColumnToStart && !props.whenShowTopValues) return
      return {
        visibleColumns: visibleFields.value,
        moveColumnToStart: props.whenMoveColumnToStart,
        topValueFields: props.topValueFields,
        showTopValues: props.whenShowTopValues,
      }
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

          const value = row.getValue(column.id)
          return <>{typeof value === 'boolean' ? String(value) : value}</>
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
        minSize: actionsWidth.value,
        size: actionsWidth.value,
        maxSize: actionsWidth.value,
        cell: ({ column, row }) => {
          const view = props.renderCell?.(column.id, row.original)
          if (view) {
            return view
          }

          const expand = row.getIsExpanded()
            ? <ChevronUp class="size-4 text-muted-foreground"/>
            : <ChevronDown class="size-4 text-muted-foreground transition-opacity [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"/>
          const id = row.original._id
          if (!props.whenCompareToggle || !isLogId(id)) return expand
          const selected = props.compareIds?.includes(id) ?? false
          return (
            <div class="flex items-center justify-end gap-2">
              <span class="inline-flex" onClick={event => event.stopPropagation()}>
                <Button
                  {...{ type: 'button', title: selected ? 'Remove from comparison' : 'Add to comparison' }}
                  size="icon"
                  class={['size-6 transition-opacity', selected
                    ? 'bg-primary text-primary-foreground hover:bg-primary/90 hover:text-primary-foreground'
                    : 'text-muted-foreground [@media(hover:hover)]:opacity-0 group-hover:opacity-100 focus-visible:opacity-100']}
                  variant="ghost"
                  aria-label={`Compare ${id}`}
                  aria-pressed={selected}
                  whenClick={() => props.whenCompareToggle?.(row.original)}
                >
                  <Columns2 aria-hidden="true" />
                </Button>
              </span>
              {expand}
            </div>
          )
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
      const restColumns = additionalFields.value.map(name => [name, visibleFields.value.has(name)])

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
        <div class="sticky left-2 w-[calc(100cqw-1rem)] max-w-full">
          <LogView
            log={item}
            query={props.query}
            pinned={props.pinned}
            fieldQuery={fieldQuery.value}
            fieldActions={fieldActions.value}
          />
        </div>
      )
    }

    onMounted(() => {
      if (wrapperRef.value) {
        messageWidth.value = wrapperRef.value.offsetWidth - actionsWidth.value - FIXED_WIDTH.TIME - FIXED_WIDTH.OFFSET
      }
    })

    return () => (
      <div ref={wrapperRef} class="@container" style={props.isLoading ? { maxHeight: loadingMaxHeight.value, overflow: 'clip' } : undefined}>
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
