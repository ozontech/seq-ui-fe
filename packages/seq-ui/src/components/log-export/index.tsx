import { defineComponent, useId, type ExtractPublicPropTypes } from 'vue'
import { Download, X } from 'lucide-vue-next'
import { prop } from '#seq-ui/lib/prop-types'
import {
  Button, DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription,
  Input, FieldPicker, Progress, Skeleton,
} from '#seq-ui-kit'
import type { LogExport } from '#seq-ui/composables/search'
import { canStreamToFile, MAX_BLOB_BYTES } from '#seq-ui/helpers/download-file'
import { DurationPicker } from '#seq-ui/components/duration-picker'
import { ExpressionInput } from '#seq-ui/components/expression-input'

const props = {
  state: prop<LogExport>().required(),
  fields: prop<string[]>().required(),
}

export type LogExportProps = ExtractPublicPropTypes<typeof props>

export default defineComponent({
  name: 'LogExport',
  props,
  setup(props) {
    const group = useId()
    const { state } = props
    const { form, interval } = state

    function submitQuery(query: string) {
      form.query = query
      void state.download()
    }

    function renderOptions() {
      return (
        <div inert={!!state.progress.value} class="grid min-w-0 gap-4 inert:opacity-60">
          {state.savedId.value
            ? <div class="text-sm break-all">Saved results · {state.savedId.value}</div>
            : <>
                <div class="grid min-w-0 gap-1.5">
                  <span class="font-medium">Query</span>
                  <ExpressionInput value={form.query} placeholder="All logs"
                    whenChange={value => { form.query = value }} whenEnter={submitQuery} />
                </div>
                <div class="flex min-w-0 flex-wrap items-center justify-between gap-2 [&>div]:max-w-full [&>div]:overflow-x-auto">
                  <span class="font-medium">Time range</span>
                  <DurationPicker from={interval.from.value} to={interval.to.value} whenChange={interval.setInterval} />
                </div>
              </>}
          <fieldset class="m-0 flex min-w-0 gap-4 border-0 p-0">
            <legend class="mb-1.5 p-0 font-medium">File format</legend>
            {(['jsonl', 'csv'] as const).map(format => (
              <label class="flex cursor-pointer items-center gap-2" key={format}>
                <input type="radio" name={group} checked={form.format === format}
                  onChange={() => { form.format = format }} />
                {format.toUpperCase()}
              </label>
            ))}
          </fieldset>
          {form.format === 'csv' && (
            <FieldPicker label="CSV fields" modelValue={form.fields} options={props.fields}
              whenChange={fields => { form.fields = fields }} />
          )}
          <div class="grid grid-cols-2 gap-3">
            <label class="grid gap-1.5 font-medium">
              Limit
              <Input type="number" value={form.limit} whenChange={value => { form.limit = value }}
                {...{ max: state.max.value, min: 1, disabled: !state.max.value }} />
            </label>
            <label class="grid gap-1.5 font-medium">
              Offset
              <Input type="number" value={form.offset} whenChange={value => { form.offset = value }} {...{ min: 0 }} />
            </label>
          </div>
          <div class="relative text-xs text-muted-foreground">
            <p class={['m-0', !state.max.value && 'invisible']}>
              Up to {state.max.value.toLocaleString('en-US')} logs per export.
              {!canStreamToFile() && ` This browser can download up to ${MAX_BLOB_BYTES / 1024 / 1024} MiB in memory.`}
            </p>
            {!state.max.value && <Skeleton class="absolute inset-0 w-3/4" />}
          </div>
          {state.invalid.value && <p class={state.max.value ? 'm-0' : 'sr-only'} role="status">{state.invalid.value}</p>}
          {state.error.value && <p role="alert" class="m-0 text-destructive wrap-anywhere">{state.error.value}</p>}
        </div>
      )
    }

    return () => {
      const current = state.progress.value
      return (
        <DialogRoot open={state.isOpen.value} onUpdate:open={open => { if (!open) state.close() }}>
          <DialogPortal>
            <DialogOverlay class="fixed inset-0 z-50 bg-black/50" />
            <DialogContent class="seq-ui fixed box-border left-1/2 top-1/2 z-50 grid max-h-[92dvh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-xl border bg-background p-5 text-sm text-foreground shadow-lg">
              <div>
                <div class="flex items-center justify-between">
                  <DialogTitle class="m-0 text-lg font-semibold">Export logs</DialogTitle>
                  <Button size="icon" variant="ghost" aria-label="Close export" whenClick={state.close}><X /></Button>
                </div>
                <DialogDescription class="m-0 text-muted-foreground">
                  {current ? 'Keep this dialog open during download.' : 'Changes here only affect the exported file.'}
                </DialogDescription>
              </div>
              {renderOptions()}
              {current ? (
                <div class="flex min-w-0 items-center gap-3">
                  <div class="grid min-w-0 flex-1 gap-1">
                    <Progress label="Export progress" aria-label="Export progress" value={current.total ? current.bytes : null} max={current.total} />
                    <span class="truncate text-xs tabular-nums">{current.bytes.toLocaleString('en-US')} bytes received</span>
                  </div>
                  <Button variant="outline" whenClick={state.cancel}>Cancel download</Button>
                </div>
              ) : (
                <div class="flex justify-end gap-2">
                  <Button variant="outline" whenClick={state.close}>Cancel</Button>
                  <Button disabled={!!state.invalid.value} whenClick={state.download}>
                    <Download aria-hidden="true" /> Download {form.format.toUpperCase()}
                  </Button>
                </div>
              )}
            </DialogContent>
          </DialogPortal>
        </DialogRoot>
      )
    }
  },
})
