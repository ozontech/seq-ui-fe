import { defineComponent, useId } from 'vue'
import { X } from 'lucide-vue-next'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
  Button, DialogContent, DialogDescription, DialogOverlay, DialogPortal, DialogRoot, DialogTitle, Input,
} from '#seq-ui-kit'
import { exportUnits } from '#seq-ui/composables/mass-export/form'
import type { MassExport } from '#seq-ui/composables/mass-export'
import { prop } from '#seq-ui/lib/prop-types'
import { useTimezoneStore } from '#seq-ui/stores/timezone'

export const MassExportForm = defineComponent({
  name: 'MassExportForm',
  props: { state: prop<MassExport>().required() },
  setup(props) {
    const id = useId()
    const timezone = useTimezoneStore()
    const { state } = props
    return () => {
      const draft = state.form.value
      const busy = state.starting.value
      return (
        <DialogRoot open={!!draft} onUpdate:open={open => { if (!open) state.close() }}>
          <DialogPortal>
            <DialogOverlay class="fixed inset-0 z-50 bg-black/50" />
            <DialogContent class="seq-ui fixed top-1/2 left-1/2 z-50 grid box-border max-h-[92dvh] w-[min(94vw,600px)] -translate-x-1/2 -translate-y-1/2 gap-4 overflow-auto rounded-xl border bg-background p-5 text-sm text-foreground shadow-lg">
              <div>
                <div class="flex items-center justify-between">
                  <DialogTitle class="m-0 text-lg font-semibold">New mass export</DialogTitle>
                  <Button size="icon" variant="ghost" aria-label="Close form" disabled={busy} whenClick={state.close}><X /></Button>
                </div>
                <DialogDescription class="m-0 text-muted-foreground">
                  The server creates files in the background. It may round the range outward to full export intervals.
                </DialogDescription>
              </div>
              {draft && (
                <form class="grid min-w-0 gap-4" onSubmit={event => {
                  event.preventDefault()
                  void state.start()
                }}>
                  <fieldset disabled={busy} class="m-0 grid min-w-0 gap-3 border-0 p-0">
                    <label class="grid gap-1">
                      Export name
                      <Input value={draft.name} whenChange={value => { draft.name = value }} />
                    </label>
                    <label class="grid gap-1">
                      Query
                      <Input value={draft.query} whenChange={value => { draft.query = value }} />
                    </label>
                    <div class="grid gap-1">
                      Time range
                      <div class="flex flex-wrap items-center gap-2">
                        <Select disabled={busy} value={draft.relative ? 'relative' : 'absolute'}
                          whenValueChange={value => { draft.relative = value === 'relative' }}>
                          <SelectTrigger aria-label="Time range"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="relative">Last</SelectItem>
                            <SelectItem value="absolute">Fixed dates</SelectItem>
                          </SelectContent>
                        </Select>
                        {draft.relative && (
                          <>
                            <Input type="number" class="w-24" aria-label="Duration" value={draft.amount}
                              {...{ min: 1, step: 1 }} whenChange={value => { draft.amount = value }} />
                            <Select disabled={busy} value={draft.unit} whenValueChange={value => {
                              const unit = exportUnits.find(unit => unit === value)
                              if (unit) draft.unit = unit
                            }}>
                              <SelectTrigger aria-label="Duration unit"><SelectValue /></SelectTrigger>
                              <SelectContent>
                                {exportUnits.map(unit => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}
                              </SelectContent>
                            </Select>
                          </>
                        )}
                      </div>
                    </div>
                    {draft.relative ? (
                      <span class="text-xs text-muted-foreground">The range ends when you submit the export.</span>
                    ) : (
                      <>
                        <div class="grid gap-3 sm:grid-cols-2">
                          <label class="grid min-w-0 gap-1">
                            From
                            <Input type="datetime-local" value={draft.from} {...{ step: 1 }} whenChange={v => { draft.from = v }} />
                          </label>
                          <label class="grid min-w-0 gap-1">
                            To
                            <Input type="datetime-local" value={draft.to} {...{ step: 1 }} whenChange={v => { draft.to = v }} />
                          </label>
                        </div>
                        <label class="grid gap-1">
                          Time zone
                          <Input value={draft.zone} {...{ list: id, autocomplete: 'off' }} whenChange={v => { draft.zone = v }} />
                        </label>
                        <datalist id={id}>
                          {timezone.timezonesOptions.map(option =>
                            <option key={option.value} value={option.value}>{option.label}</option>)}
                        </datalist>
                      </>
                    )}
                  </fieldset>
                  {state.validation.value?.error && <span role="status">{state.validation.value.error}</span>}
                  {!draft.relative && state.validation.value?.body && (
                    <span class="text-xs text-muted-foreground" role="status">
                      UTC range {state.validation.value.body.from} – {state.validation.value.body.to}
                    </span>
                  )}
                  {state.formError.value && <span role="alert" class="text-destructive">{state.formError.value}</span>}
                  <div class="flex justify-end gap-2">
                    <Button variant="outline" {...{ type: 'button' }} disabled={busy} whenClick={state.close}>Cancel</Button>
                    <Button {...{ type: 'submit' }} disabled={!state.validation.value?.body || state.busy.value}>
                      {busy ? 'Creating…' : 'Create export'}
                    </Button>
                  </div>
                </form>
              )}
            </DialogContent>
          </DialogPortal>
        </DialogRoot>
      )
    }
  },
})
