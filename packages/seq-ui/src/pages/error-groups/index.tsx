import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { computed, defineComponent } from 'vue'
import { useRoute } from 'vue-router'
import { Button, Skeleton, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#seq-ui-kit'
import type { ErrorGroup } from '#seq-ui/api/services/error-groups'
import { report } from '#seq-ui/api/services/error-groups-reports'
import { ErrorFilters } from '#seq-ui/components/error-groups/filters'
import { ErrorHistogram } from '#seq-ui/components/error-groups/histogram'
import { ErrorNavigation } from '#seq-ui/components/error-groups/navigation'
import { ErrorOrder } from '#seq-ui/components/error-groups/order'
import { ErrorPeriod } from '#seq-ui/components/error-groups/period'
import { groupLink, reportFooter } from '#seq-ui/components/error-groups/report'
import { groupBody, useGroupFilters, useGroupTime } from '#seq-ui/composables/error-groups/filters'
import { periodQuery } from '#seq-ui/composables/error-groups/period'
import { useGroupReport } from '#seq-ui/composables/error-groups/report'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export default defineComponent({
  name: 'ErrorGroupsPage',
  setup() {
    const route = useRoute()
    const seenAt = useGroupTime()
    const { filters, period, timeRange, change, apply, zoom } = useGroupFilters()
    const order = computed(() => {
      const value = route.query.order
      return value === 'latest' || value === 'oldest' ? value : 'frequent'
    })
    const newOnly = computed(() => route.query.new === 'true')
    const scope = computed(() => route.name === SEQ_UI_ROUTES.errorGroups && filters.value.service && timeRange.value !== null
      ? { ...groupBody(filters.value), time_range: timeRange.value } : undefined)
    // With no reference period or release, the service defines every group as existing.
    const needsPeriod = computed(() => !timeRange.value && !filters.value.release)
    const loadGroups = (isNew: boolean) => useGroupReport(
      () => isNew && needsPeriod.value ? undefined : scope.value && {
        ...scope.value, order: order.value, filter: { ...scope.value.filter, is_new: isNew },
      },
      (body, offset, limit, signal) => report<ErrorGroup>('groups', body, offset, limit, signal),
    )
    const all = loadGroups(false)
    const recent = loadGroups(true)
    const result = computed(() => newOnly.value ? recent : all)

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <ErrorNavigation />
        <h1 class="m-0 text-2xl font-semibold">Error groups</h1>
        <ErrorFilters value={filters.value} whenApply={apply} serviceRequired />
        <div class="flex flex-wrap items-end gap-3">
          <ErrorPeriod value={period.value} whenChange={value => change(periodQuery(value))} />
          <ErrorOrder value={order.value} whenChange={order => change({ order })} />
          <div class="flex gap-1" role="group" aria-label="Group type">
            {[{ isNew: false, report: all }, { isNew: true, report: recent }].map(({ isNew, report: { total, loading } }) => (
              <Button key={String(isNew)} variant={isNew === newOnly.value ? 'default' : 'outline'}
                aria-pressed={isNew === newOnly.value} whenClick={() => change({ new: isNew ? 'true' : undefined })}>
                {isNew ? 'New groups' : 'All groups'}
                {total.value !== undefined
                  ? <span class="min-w-[3ch] tabular-nums">{total.value.toLocaleString('en')}</span>
                  : loading.value && <Skeleton class="h-3 w-[3ch] bg-current/20" />}
              </Button>
            ))}
          </div>
        </div>
        {timeRange.value === null ? null : !scope.value ? <p role="status">Choose a service to see its error groups.</p> : <>
          <ErrorHistogram request={scope.value} whenZoom={zoom} />
          {newOnly.value && !needsPeriod.value && <p class="text-sm text-muted-foreground">
            The chart includes all groups. The table shows only new groups.
          </p>}
          <LoadingPanel loading={result.value.loading.value && !result.value.groups.value.length} label="Loading groups…">
            {!!result.value.groups.value.length && (
              <div class="rounded-md border">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Error group</TableHead>
                      <TableHead>Source</TableHead>
                      <TableHead class="text-right">Occurrences</TableHead>
                      <TableHead>First seen</TableHead>
                      <TableHead>Last seen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {result.value.groups.value.map(group => (
                      <TableRow key={group.hash + ':' + group.source}>
                        <TableCell class="max-w-xl whitespace-normal wrap-anywhere">
                          {groupLink(group, { ...route.query, returnTo: route.fullPath })}
                        </TableCell>
                        <TableCell>{group.source || '—'}</TableCell>
                        <TableCell class="text-right tabular-nums">{group.seen_total?.toLocaleString('en') ?? '—'}</TableCell>
                        <TableCell>{seenAt(group.first_seen_at)}</TableCell>
                        <TableCell>{seenAt(group.last_seen_at)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </LoadingPanel>
          {newOnly.value && needsPeriod.value
            ? <p role="status">Choose a period or release to identify new error groups.</p>
            : reportFooter(result.value, result.value.groups.value.length)}
        </>}
      </div>
    )
  },
})
