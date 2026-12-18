import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { RequestError } from '#seq-ui/components/request-error'
import { computed, defineComponent } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { Button } from '#seq-ui-kit'
import { useSeqUi } from '#seq-ui/adapters'
import { getErrorGroupsApi, type ErrorDetails } from '#seq-ui/api/services/error-groups'
import { GroupDistributions } from '#seq-ui/components/error-groups/distributions'
import { ErrorFilters } from '#seq-ui/components/error-groups/filters'
import { ErrorHistogram } from '#seq-ui/components/error-groups/histogram'
import { ErrorNavigation } from '#seq-ui/components/error-groups/navigation'
import { ErrorPeriod } from '#seq-ui/components/error-groups/period'
import { groupBody, groupId, groupLogs, useGroupFilters, useGroupTime } from '#seq-ui/composables/error-groups/filters'
import { periodQuery } from '#seq-ui/composables/error-groups/period'
import { useGroupRequest } from '#seq-ui/composables/error-groups/request'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export default defineComponent({
  name: 'ErrorGroupDetailsPage',
  setup() {
    const route = useRoute()
    const seenAt = useGroupTime()
    const { filters, period, timeRange, change, apply, zoom, backLink } = useGroupFilters()
    const back = computed(backLink)
    const id = computed(() => route.name === SEQ_UI_ROUTES.errorGroup ? groupId(route.params.id) : undefined)
    const params = computed(() => id.value ? { ...groupBody(filters.value), group_hash: id.value } : undefined)
    const histogram = computed(() => params.value && timeRange.value !== null
      ? { ...params.value, time_range: timeRange.value } : undefined)
    const { data, loading, error, retry } = useGroupRequest(
      () => params.value,
      (body, signal) => getErrorGroupsApi().post<ErrorDetails>('details', body, signal),
    )

    async function copy() {
      try {
        await navigator.clipboard.writeText(window.location.href)
        useSeqUi().notify.success('Link copied.')
      } catch {
        useSeqUi().notify.error('Could not copy the link.')
      }
    }

    function summary(group: ErrorDetails) {
      const logs = groupLogs(group.log_tags, group.last_seen_at, filters.value.env)
      return (
        <>
          <div class="grid gap-3">
            <h2 class="whitespace-pre-wrap text-lg font-medium wrap-anywhere">{group.message}</h2>
            <dl class="flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div><dt class="text-muted-foreground">Occurrences</dt><dd>{group.seen_total?.toLocaleString('en')}</dd></div>
              <div><dt class="text-muted-foreground">Source</dt><dd>{group.source || '—'}</dd></div>
              <div><dt class="text-muted-foreground">First seen</dt><dd>{seenAt(group.first_seen_at)}</dd></div>
              <div><dt class="text-muted-foreground">Last seen</dt><dd>{seenAt(group.last_seen_at)}</dd></div>
            </dl>
            {logs && <RouterLink class="w-fit text-primary hover:underline" to={logs}>View logs</RouterLink>}
          </div>
          {group.distributions && (
            <GroupDistributions data={group.distributions} filters={filters.value} whenApply={apply} />
          )}
        </>
      )
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <ErrorNavigation />
        <RouterLink class="w-fit text-sm text-primary hover:underline" to={back.value.to}>{back.value.label}</RouterLink>
        {!id.value ? <RequestError message="Invalid error group ID." /> : <>
          <div class="flex flex-wrap items-center justify-between gap-3">
            <h1 class="m-0 text-2xl font-semibold wrap-anywhere">Error group {id.value}</h1>
            <Button variant="outline" whenClick={copy}>Copy link</Button>
          </div>
          <ErrorFilters key={id.value} value={filters.value} whenApply={apply} groupId={id.value} details={data.value} />
          <LoadingPanel kind="summary" loading={loading.value} label="Loading error group…">
            {error.value ? <RequestError message={`Could not load error group. ${error.value}`}>
              <Button variant="outline" whenClick={retry}>Retry</Button>
            </RequestError>
            : data.value?.group_hash === id.value ? <div class="grid gap-5">{summary(data.value)}</div>
            : <p role="status">Error group not found.</p>}
          </LoadingPanel>
          <div class="flex flex-wrap items-end gap-3">
            <ErrorPeriod value={period.value} whenChange={value => change(periodQuery(value))} />
            <p class="text-sm text-muted-foreground">The period applies only to the chart.</p>
          </div>
          <ErrorHistogram request={histogram.value} whenZoom={zoom} />
        </>}
      </div>
    )
  },
})
