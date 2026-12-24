import { widgetLabel } from '#seq-ui/helpers/widget-series'
import { defineComponent, type ExtractPublicPropTypes } from 'vue'
import { Clock, X } from 'lucide-vue-next'
import { prop } from '#seq-ui/lib/prop-types'
import {
  Button, Checkbox, DialogRoot, DialogPortal, DialogOverlay, DialogContent, DialogTitle, DialogDescription, Input,
} from '#seq-ui-kit'
import { ExpressionInput } from '#seq-ui/components/expression-input'
import { DurationPicker } from '#seq-ui/components/duration-picker'
import AggregationDrawer from '#seq-ui-slots/AggregationDrawer'
import type { DelayedStart } from '#seq-ui/composables/delayed/start'

const props = { state: prop<DelayedStart>().required() }
export type DelayedStartProps = ExtractPublicPropTypes<typeof props>

export default defineComponent({
  name: 'DelayedStartDialog',
  props,
  setup(props) {
    const { state } = props
    const { interval, form, editor } = state

    function options() {
      return (
        <div inert={state.pending.value || !!state.createdId.value} class="grid min-w-0 gap-4 inert:opacity-60">
          <div class="grid min-w-0 gap-1">
            <span class="font-medium">Query</span>
            <ExpressionInput value={form.query} placeholder="All logs"
              whenChange={value => { form.query = value }} whenEnter={value => { form.query = value }} />
          </div>
          <div class="flex min-w-0 flex-wrap items-center justify-between gap-2 [&>div]:max-w-full [&>div]:overflow-x-auto">
            <span class="font-medium">Time range</span>
            <DurationPicker from={interval.from.value} to={interval.to.value} whenChange={interval.setInterval} />
          </div>
          <div class="grid gap-2 rounded-md border p-3">
            <span class="font-medium">Save results</span>
            <label class="flex items-center gap-2">
              <Checkbox value={form.withDocs} whenChange={v => { form.withDocs = v === true }} />
              Documents
            </label>
            <label class="flex items-center gap-2">
              <Checkbox value={form.histogram} whenChange={v => { form.histogram = v === true }} />
              Histogram
            </label>
            {form.choices.map((item, index) => (
              <div key={item.id} class="flex items-center justify-between gap-2">
                <label class="flex items-center gap-2 wrap-anywhere">
                  <Checkbox value={item.selected} whenChange={v => { item.selected = v === true }} />
                  {item.config.widgetName && item.config.widgetName + ' — '}
                  {widgetLabel(item.config)}
                  {!item.config.secondary && item.config.groupBy && item.config.field && ' by ' + item.config.groupBy}
                  {item.custom && <span class="text-xs text-muted-foreground">Uses custom settings in search</span>}
                </label>
                <Button size="sm" variant="ghost" aria-label={'Edit aggregation ' + (index + 1)}
                  whenClick={() => editor.edit(index)}>Edit</Button>
              </div>
            ))}
            <Button class="w-fit" size="sm" variant="outline" whenClick={editor.add}>Add aggregation</Button>
            {form.choices.some(item => item.custom) && (
              <p class="m-0 text-muted-foreground">Selected widgets will use the query and time range above.</p>
            )}
          </div>
          <div class="grid grid-cols-2 gap-3">
            <label class="grid gap-1 font-medium">
              Document limit
              <Input type="number" value={form.withDocs ? form.size : '0'}
                whenChange={value => { form.size = value }} {...{ min: 1, max: 100000, disabled: !form.withDocs }} />
            </label>
            <label class="grid gap-1 font-medium">
              Retention (days)
              <Input type="number" value={form.days} whenChange={value => { form.days = value }} {...{ min: 1, max: 5 }} />
            </label>
          </div>
          {state.invalid.value && <p class="m-0 text-muted-foreground" role="status">{state.invalid.value}</p>}
        </div>
      )
    }

    return () => editor.open.value ? (
      <AggregationDrawer
        open fieldsLoading={editor.loading.value} index={editor.index.value} aggregation={editor.selected.value}
        isEditing={!!editor.selected.value} fields={editor.fields.value} functions={editor.functions}
        whenOpenChange={open => { if (!open) editor.close() }} whenSave={editor.save}
        renderPreview={() => (
          <div class="text-sm text-muted-foreground empty:hidden">
            {editor.error.value && <span role="alert">{editor.error.value}</span>}
          </div>
        )}
      />
    ) : (
      <DialogRoot open={state.isOpen.value} onUpdate:open={open => { if (!open && !state.pending.value) state.close() }}>
        <DialogPortal>
          <DialogOverlay class="fixed inset-0 z-50 bg-black/50" />
          <DialogContent class="seq-ui fixed box-border left-1/2 top-1/2 z-50 grid max-h-[92dvh] w-[min(94vw,640px)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-xl border bg-background p-5 text-sm text-foreground shadow-lg">
            <div>
              <div class="flex items-center justify-between">
                <DialogTitle class="m-0 text-lg font-semibold">New delayed request</DialogTitle>
                <Button aria-label="Close dialog" disabled={state.pending.value} size="icon" variant="ghost" whenClick={state.close}><X /></Button>
              </div>
              <DialogDescription class="m-0 text-muted-foreground">
                Run a separate search in the background. Keep results for 1 to 5 days.
              </DialogDescription>
            </div>
            {options()}
            {state.pending.value && <span class="sr-only" role="status">Starting request…</span>}
            {state.error.value && <p class="m-0 text-destructive" role="alert">{state.error.value}</p>}
            <div class="flex flex-wrap justify-end gap-2">
              <Button variant="outline" disabled={state.pending.value} whenClick={state.close}>Cancel</Button>
              <Button loading={state.pending.value} disabled={state.pending.value || !!state.invalid.value} whenClick={state.submit}>
                <Clock aria-hidden="true" />{state.createdId.value && !state.pending.value ? 'Open result' : 'Start request'}
              </Button>
            </div>
          </DialogContent>
        </DialogPortal>
      </DialogRoot>
    )
  },
})
