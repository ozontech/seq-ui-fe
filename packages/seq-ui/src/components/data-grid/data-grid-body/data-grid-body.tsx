import { prop } from "#seq-ui/lib/prop-types";
import { Skeleton, TableBody, TableCell, TableRow } from "#seq-ui-kit";
import { FlexRender } from "@tanstack/vue-table";
import type { Cell, Row, RowData, Table } from "@tanstack/vue-table";
import { defineComponent, Fragment, ref, type VNode, watch } from "vue";
import { addPx } from "../utils";
import { cn } from "#seq-ui/lib/utils";

export const useDataGridBody = <T extends RowData>() => {
  const DataGridBody = defineComponent({
    name: 'DataGridBody',
    props: {
      tableApi: prop<Table<T>>().required(),
      loadMore: prop<() => void>().optional(),
      isLoading: prop<boolean>().optional(),
      renderExpanded: prop<(item: T, tableApi: Table<T>) => VNode>().optional(),
    },
    setup(props) {
      const lastRowRef = ref<HTMLTableRowElement>()
      // Reobserve after the DOM update, including when a full batch is
      // still shorter than the viewport and no scroll event will fire.
      watch([lastRowRef, () => props.loadMore, () => props.isLoading], ([row, loadMore, loading], _, onCleanup) => {
        if (!row || !loadMore || loading) return
        let active = true
        const observer = new IntersectionObserver(entries => {
          if (!active || props.isLoading || props.loadMore !== loadMore || lastRowRef.value !== row) return
          if (entries.some(entry => entry.isIntersecting && entry.target === row)) loadMore()
        })
        observer.observe(row)
        onCleanup(() => {
          active = false
          observer.disconnect()
        })
      }, { flush: 'post' })

      const renderSkeleton = () => {
        return Array.from({ length: 50 }, (_, index) => (
          <TableRow key={`skeleton-${index}`}>
            {props.tableApi.getVisibleFlatColumns().map((column) => (
              <TableCell
                key={column.id}
              >
                <Skeleton class="w-full h-[20px]" />
              </TableCell>
            ))}
            <TableCell>
              <Skeleton class="w-full h-[20px]" />
            </TableCell>
          </TableRow>
        ))
      }

      const renderEmpty = () => (
        <TableRow>
          <TableCell
            colspan={props.tableApi.getVisibleFlatColumns().length + 1}
            class="h-24 text-center"
          >
            No results.
          </TableCell>
        </TableRow>
      )

      const renderCell = (cell: Cell<T, unknown> | null) => {
        if (!cell) {
          return (
            <TableCell
              key={'placeholder'}
              class="bg-background border-b-1 border-b-border border-b-solid"
            />
          )
        }

        const position = cell.column.getIsPinned()
        const hasCenterColumns = props.tableApi.getCenterVisibleLeafColumns().length > 0

        const lastLeft = hasCenterColumns && position === 'left' && cell.column.getIsLastColumn(position)
        const firstRight = hasCenterColumns && position === 'right' && cell.column.getIsFirstColumn(position)

        return (
          <TableCell
            key={cell.id}
            class={cn(
              'bg-background border-b-1 border-b-border border-b-solid text-ellipsis overflow-hidden',
              position && 'pinned-cell sticky z-1',
              lastLeft && 'last-left',
              firstRight && 'first-right',
            )}
            style={{
              width: addPx(cell.column.getSize()),
              left: position === 'left' ? addPx(cell.column.getStart(position)) : undefined,
              right: position === 'right' ? addPx(cell.column.getAfter(position)) : undefined,
            }}
          >
            <FlexRender
              render={cell.column.columnDef.cell}
              props={cell.getContext()}
            />
          </TableCell>
        )
      }

      const renderRow = (row: Row<T>) => {
        const cells = [
          row.getLeftVisibleCells(),
          row.getCenterVisibleCells(),
          [null],
          row.getRightVisibleCells()
        ].flat()

        return (
          <Fragment key={row.id}>
            <TableRow
              data-state={row.getIsSelected() ? 'selected' : undefined}
              whenClick={() => row.toggleExpanded()}
            >
              {cells.map(renderCell)}
            </TableRow>
            {row.getIsExpanded() && props.renderExpanded && (
              <TableRow data-nonhoverable="true">
                <TableCell
                  colspan={props.tableApi.getVisibleFlatColumns().length}
                >
                  {props.renderExpanded(row.original, props.tableApi)}
                </TableCell>
              </TableRow>
            )}
          </Fragment>
        )
      }

      const renderRows = (rows: Row<T>[]) => {
        if (rows.length === 0) {
          return props.isLoading ? null : renderEmpty()
        }

        return rows.map(renderRow)
      }

      return () => (
        <TableBody>
          { renderRows(props.tableApi.getRowModel().rows) }
          { props.isLoading ? renderSkeleton() : null}
          <TableRow innerRef={lastRowRef} />
        </TableBody>
      )
    }
  })

  return DataGridBody
}
