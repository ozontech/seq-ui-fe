import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { RequestError } from '#seq-ui/components/request-error'
import { defineComponent } from 'vue'
import { Button, ConfirmDialog } from '#seq-ui-kit'
import { PageHeader } from '#seq-ui/components/layout/header'
import { MassExportForm } from '#seq-ui/components/mass-export/form'
import { MassExportTable } from '#seq-ui/components/mass-export/table'
import { useMassExport } from '#seq-ui/composables/mass-export'
import { useTimezoneStore } from '#seq-ui/stores/timezone'

export default defineComponent({
  name: 'MassExportPage',
  setup() {
    const timezone = useTimezoneStore()
    const state = useMassExport()
    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <PageHeader />
        {!state.allowed.value ? <RequestError message="Access denied. Mass exports require administrator permissions." /> : <>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h1 class="m-0 text-2xl font-semibold">Mass exports</h1>
            <div class="flex flex-wrap gap-2">
              <Button variant="outline" loading={state.loading.value} disabled={state.busy.value} whenClick={state.refreshAll}>
                Refresh all
              </Button>
              <Button disabled={!state.loaded.value || state.busy.value}
                whenClick={() => state.open(timezone.timezone.name)}>New export</Button>
            </div>
          </div>
          {state.created.value && <p role="status" class="m-0 wrap-anywhere">Created export {state.created.value}</p>}
          {state.error.value && <RequestError class="text-destructive" message={state.error.value} />}
          <LoadingPanel loading={state.loading.value && !state.loaded.value} label="Loading exports…">
            {state.jobs.value.length
              ? <MassExportTable state={state} />
              : state.loaded.value && !state.error.value && <p role="status">No mass exports found.</p>}
          </LoadingPanel>
          <MassExportForm state={state} />
          <ConfirmDialog open={!!state.cancelId.value} title="Cancel mass export?" destructive
            description={'This will stop processing export ' + state.cancelId.value + '.'}
            cancelLabel="Keep running" confirmLabel="Cancel export"
            whenCancel={() => { state.cancelId.value = undefined }} whenConfirm={state.confirmCancel} />
        </>}
      </div>
    )
  },
})
