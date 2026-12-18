import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { computed, defineComponent, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { Button, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#seq-ui-kit'
import { getTopGroups } from '#seq-ui/api/services/error-groups-reports'
import { ErrorHistogram } from '#seq-ui/components/error-groups/histogram'
import { ErrorNavigation } from '#seq-ui/components/error-groups/navigation'
import { ErrorPeriod } from '#seq-ui/components/error-groups/period'
import { groupLink, reportField, reportFooter } from '#seq-ui/components/error-groups/report'
import { useGroupFilters } from '#seq-ui/composables/error-groups/filters'
import { periodQuery, type ErrorPeriodValue } from '#seq-ui/composables/error-groups/period'
import { useGroupReport } from '#seq-ui/composables/error-groups/report'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export default defineComponent({
  name: 'TopErrorGroupsPage',
  setup() {
    const route = useRoute()
    const { filters, period, timeRange, change, zoom } = useGroupFilters()
    const env = ref('')
    const source = ref('')
    const scope = computed(() => ({ env: filters.value.env || undefined, source: filters.value.source || undefined }))
    const params = computed(() => route.name === SEQ_UI_ROUTES.errorGroupsTop && timeRange.value !== null
      ? { ...scope.value, time_range: timeRange.value } : undefined)
    const report = useGroupReport(() => params.value, getTopGroups)

    watch(filters, value => {
      env.value = value.env ?? ''
      source.value = value.source ?? ''
    }, { immediate: true })

    function apply(value: ErrorPeriodValue) {
      void change({
        ...periodQuery(value),
        env: env.value.trim() || undefined,
        source: source.value.trim() || undefined,
      })
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <ErrorNavigation />
        <h1 class="m-0 text-2xl font-semibold">Top error groups</h1>
        <div class="flex flex-wrap items-end gap-3">
          <ErrorPeriod value={period.value} whenChange={apply} />
          <form class="flex flex-wrap items-end gap-3" onSubmit={event => {
            event.preventDefault()
            apply(period.value)
          }}>
            {reportField('Environment', env.value, value => { env.value = value })}
            {reportField('Source', source.value, value => { source.value = value })}
            <Button variant="default" {...{ type: 'submit' }}>Apply filters</Button>
          </form>
        </div>
        <ErrorHistogram request={params.value} whenZoom={zoom} />
        <LoadingPanel loading={report.loading.value && !report.groups.value.length} label="Loading groups…">
          {!!report.groups.value.length && (
            <div class="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead class="w-12">Rank</TableHead>
                    <TableHead>Error group</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead class="text-right">Occurrences</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {report.groups.value.map((group, i) => (
                    <TableRow key={group.hash + ':' + group.source}>
                      <TableCell class="tabular-nums text-muted-foreground">{i + 1}</TableCell>
                      <TableCell class="max-w-xl whitespace-normal wrap-anywhere">
                        {groupLink(group, { ...scope.value, ...periodQuery(period.value), returnTo: route.fullPath })}
                      </TableCell>
                      <TableCell>{group.source || '—'}</TableCell>
                      <TableCell class="text-right tabular-nums">{group.seen_total?.toLocaleString('en') ?? '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </LoadingPanel>
        {params.value && reportFooter(report, report.groups.value.length)}
      </div>
    )
  },
})
