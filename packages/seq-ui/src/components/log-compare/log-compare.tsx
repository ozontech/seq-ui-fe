import { computed, defineComponent, type ExtractPublicPropTypes } from 'vue'
import { Columns2, Copy, X } from 'lucide-vue-next'
import { useTimezoneStore } from '#seq-ui/stores/timezone'
import { formatLogTime } from '#seq-ui/helpers/timezones'
import { useSeqUi } from '#seq-ui/adapters'
import { copyToClipboard } from '#seq-ui/helpers/clipboard'
import { prop } from '#seq-ui/lib/prop-types'
import type { ComparedLog, LogCompare as CompareState } from '#seq-ui/composables/search/use-log-compare'
import {
  Button, Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle,
  Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '#seq-ui-kit'
import { changedSpan, compareLogFields } from './diff'

const props = {
  compare: prop<CompareState>().required(),
}

export type LogCompareProps = ExtractPublicPropTypes<typeof props>

export const LogCompare = defineComponent({
  name: 'LogCompare',
  props,
  setup(props) {
    const zone = useTimezoneStore()
    const selected = computed(() => props.compare.selected.value)
    const rows = computed(() => compareLogFields(selected.value[0]?.log, selected.value[1]?.log).map(row => {
      if (row.key !== 'timestamp') return row
      const format = (time?: string) => time && formatLogTime(time, zone.timezone.name)
      return { ...row, left: format(row.left), right: format(row.right) }
    }))

    const clearButton = () => (
      <Button variant="ghost" size="sm" whenClick={props.compare.reset}>Clear comparison</Button>
    )

    const renderHeading = (item: ComparedLog, index: number) => (
      <TableHead key={item.id} class="whitespace-normal break-all align-top py-2">
        <div class="font-medium text-foreground">{index ? 'Second' : 'First'} log</div>
        <code>{item.id}</code>
        {item.loading && <span class="sr-only" role="status">Loading log…</span>}
        {item.error && (
          <div role="alert" class="mt-2 flex flex-wrap items-center gap-2 break-normal">
            {item.error === 'not-found' ? 'Log not found.' : 'Could not load log.'}
            <Button variant="outline" size="sm" aria-label={`Retry ${item.id}`}
              whenClick={() => props.compare.retry(item.id)}>Retry</Button>
          </div>
        )}
      </TableHead>
    )

    function renderValue(key: string, text: string | undefined, index: number, changed: boolean, span?: ReturnType<typeof changedSpan>) {
      if (selected.value[index]?.loading) {
        return <TableCell><Skeleton class="h-4 w-3/4" /></TableCell>
      }
      const tone = index ? 'bg-emerald-500/10' : 'bg-rose-500/10'
      const highlight = index ? 'bg-emerald-500/30' : 'bg-rose-500/30'
      const end = text && span ? text.length - span.end : 0
      const copy = () => {
        const raw = selected.value[index]?.log?.[key]
        copyToClipboard(typeof raw === 'string' ? raw : JSON.stringify(raw))
        useSeqUi().notify.info('Value copied')
      }
      return (
        <TableCell class={['whitespace-pre-wrap align-top font-mono [overflow-wrap:anywhere]', changed && text !== undefined && tone]}>
          {text !== undefined && (
            <Button size="icon" variant="ghost" class="float-right ml-1 size-6" whenClick={copy}
              aria-label={`Copy ${key} from ${index ? 'second' : 'first'} log`}>
              <Copy aria-hidden="true" size={14} />
            </Button>
          )}
          {text === undefined
            ? <span class="text-muted-foreground">{selected.value[index]?.log ? 'Missing' : '—'}</span>
            : span && span.start < end
              ? <>{text.slice(0, span.start)}<mark class={['text-inherit', highlight]}>{text.slice(span.start, end)}</mark>{text.slice(end)}</>
              : text}
        </TableCell>
      )
    }

    return () => (
      <>
        {selected.value.length > 0 && (
          <div class="flex items-center gap-1">
            <span role="status" class="sr-only">{selected.value.length} of 2 logs selected</span>
            {selected.value.length === 1 && <span class="text-xs text-muted-foreground max-sm:sr-only">Select one more log</span>}
            <div class="relative" title={selected.value.length === 1 ? 'Select one more log' : 'Compare logs'}>
              <Button size="icon" class="size-8" variant="secondary" disabled={selected.value.length < 2}
                aria-label="Compare logs" whenClick={() => props.compare.setOpen(true)}>
                <Columns2 aria-hidden="true" />
              </Button>
              <span aria-hidden="true" class="pointer-events-none absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                {selected.value.length}<span class="sm:hidden">/2</span>
              </span>
            </div>
            <Button size="icon" class="size-8 text-muted-foreground" variant="ghost"
              aria-label="Clear comparison" {...{ title: 'Clear comparison' }} whenClick={props.compare.reset}>
              <X aria-hidden="true" />
            </Button>
          </div>
        )}
        <Drawer open={props.compare.isOpen.value} direction="top" whenOpenChange={props.compare.setOpen}>
          <DrawerContent class="mx-auto h-[min(80dvh,36rem)] w-[1120px] max-w-full">
            <DrawerHeader class="flex-row items-center justify-between gap-3">
              <div>
                <DrawerTitle>Compare logs</DrawerTitle>
                <DrawerDescription>Fields from the two selected logs, in selection order.</DrawerDescription>
              </div>
              <div class="flex items-center gap-2">
                {clearButton()}
                <Button aria-label="Close comparison" variant="outline" size="icon"
                  whenClick={() => props.compare.setOpen(false)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            </DrawerHeader>
            <Table class="min-w-[540px] table-fixed">
              <TableHeader class="sticky top-0 bg-background">
                <TableRow>
                  <TableHead class="w-1/5">Field</TableHead>
                  {selected.value.map(renderHeading)}
                </TableRow>
              </TableHeader>
              <TableBody>
                {!rows.value.length && selected.value.some(item => item.loading) && Array.from({ length: 5 }, (_, i) => (
                  <TableRow key={i} aria-hidden="true">
                    <TableCell><Skeleton class="my-3 h-4 w-2/3" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-3/4" /></TableCell>
                    <TableCell><Skeleton class="h-4 w-3/4" /></TableCell>
                  </TableRow>
                ))}
                {rows.value.map(({ key, left, right, status }) => {
                  const changed = status !== 'Same' && status !== 'Unavailable'
                  const span = status === 'Changed' && left && right ? changedSpan(left, right) : undefined
                  return (
                    <TableRow key={key}>
                      <TableHead class="whitespace-normal break-all py-2 align-top">
                        <div class="font-medium text-foreground">{key}</div>
                        <span class="text-xs">{status}</span>
                      </TableHead>
                      {renderValue(key, left, 0, changed, span)}
                      {renderValue(key, right, 1, changed, span)}
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          </DrawerContent>
        </Drawer>
      </>
    )
  },
})
