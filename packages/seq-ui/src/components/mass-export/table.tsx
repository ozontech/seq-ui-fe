import { defineComponent } from 'vue'
import { Button, Progress, StatusBadge, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#seq-ui-kit'
import type { ExportJob } from '#seq-ui/api/services/mass-export'
import type { MassExport } from '#seq-ui/composables/mass-export'
import { exportBytes, exportDate, exportStatus, resultLink } from '#seq-ui/composables/mass-export/format'
import { prop } from '#seq-ui/lib/prop-types'
import { useTimezoneStore } from '#seq-ui/stores/timezone'

export const MassExportTable = defineComponent({
  name: 'MassExportTable',
  props: { state: prop<MassExport>().required() },
  setup(props) {
    const timezone = useTimezoneStore()
    const { state } = props

    function row(job: ExportJob) {
      const { id, status } = job
      const pending = state.pending.get(id)
      const disabled = !!pending || state.loading.value || state.starting.value
      const link = resultLink(job)
      const progress = job.progress != null && Number.isFinite(job.progress)
        ? Math.max(0, Math.min(100, Math.round(job.progress * 10000) / 100)) : null
      const finished = exportDate(job.finished_at, timezone.timezone.name)
      return (
        <TableRow key={id} aria-busy={!!pending}>
          <TableCell class="min-w-40 max-w-sm whitespace-normal wrap-anywhere">
            <code>{id}</code>
            <div class="mt-1 text-xs text-muted-foreground">{job.user_id}</div>
            {job.error && <div class="mt-1 text-destructive">{job.error}</div>}
          </TableCell>
          <TableCell class="min-w-28">
            <StatusBadge {...exportStatus[status]} />
            {progress != null && (
              <div class="mt-1 grid gap-1 text-xs tabular-nums">
                <Progress label="Export progress" aria-label="Export progress" value={progress} />
                {progress}%
              </div>
            )}
          </TableCell>
          <TableCell class="tabular-nums">
            <div>{exportDate(job.started_at, timezone.timezone.name)}</div>
            {finished !== '—' && <>
              <div class="mt-1 text-xs text-muted-foreground">Finished {finished}</div>
              {job.duration && <div class="mt-1 text-xs text-muted-foreground">Duration {job.duration}</div>}
            </>}
          </TableCell>
          <TableCell class="tabular-nums">
            <div>{exportBytes(job.packed_size)}</div>
            <div class="mt-1 text-xs text-muted-foreground">Unpacked {exportBytes(job.unpacked_size)}</div>
          </TableCell>
          <TableCell>
            {link ? (
              <a class="text-primary underline-offset-4 hover:underline" href={link}
                target="_blank" rel="noopener noreferrer">Open result</a>
            ) : '—'}
          </TableCell>
          <TableCell>
            <div class="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={disabled} whenClick={() => state.check(id)}>
                {pending === 'check' ? 'Refreshing…' : 'Refresh'}
              </Button>
              {status === 'START' && <>
                <Button variant="outline" size="sm" disabled={disabled || state.writing.value} whenClick={() => state.requestCancel(id)}>
                  {pending === 'cancel' ? 'Canceling…' : 'Cancel'}
                </Button>
                <Button variant="outline" size="sm" disabled={disabled || state.writing.value} whenClick={() => state.restore(id)}>
                  {pending === 'restore' ? 'Restoring…' : 'Restore'}
                </Button>
              </>}
            </div>
            {state.rowErrors.has(id) && (
              <div role="alert" class="mt-1 max-w-xs text-xs whitespace-normal text-destructive">{state.rowErrors.get(id)}</div>
            )}
          </TableCell>
        </TableRow>
      )
    }

    return () => (
      <div class="grid min-w-0 gap-3">
        <div class="min-w-0 rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Export ID / Owner</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Started ({timezone.timezone.name})</TableHead>
                <TableHead>Packed size</TableHead>
                <TableHead>Result</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>{state.jobs.value.map(row)}</TableBody>
          </Table>
        </div>
        {state.jobs.value.some(job => job.status === 'START') && (
          <p class="m-0 text-sm text-muted-foreground">
            Restore resumes an interrupted export marked Started. The server allows it only when no export is active.
          </p>
        )}
      </div>
    )
  },
})
