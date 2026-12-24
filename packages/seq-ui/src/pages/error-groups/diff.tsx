import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { computed, defineComponent, ref, useId, watch } from 'vue'
import { RouterLink, useRoute } from 'vue-router'
import { ArrowLeftRight } from 'lucide-vue-next'
import { Button, Checkbox, ConfirmDialog, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#seq-ui-kit'
import type { ReleaseRequest } from '#seq-ui/api/services/error-groups-reports'
import { ErrorNavigation } from '#seq-ui/components/error-groups/navigation'
import { ErrorOrder } from '#seq-ui/components/error-groups/order'
import { groupLink, reportField, reportFooter } from '#seq-ui/components/error-groups/report'
import { onlyOneRelease, releaseCount, releaseFilters, releaseRequest, useReleaseReport } from '#seq-ui/composables/error-groups/diff'
import { useGroupTime, useGroupFilters } from '#seq-ui/composables/error-groups/filters'
import { useServiceSuggestions } from '#seq-ui/composables/error-groups/suggestions'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { logSource } from '#seq-ui/helpers/log-source'

export default defineComponent({
  name: 'ErrorReleaseComparisonPage',
  setup() {
    const route = useRoute()
    const { change: update } = useGroupFilters()
    const seenAt = useGroupTime()
    const prefix = useId()
    const filters = computed(() => releaseFilters(route.query))
    const order = computed(() => route.query.order === 'latest' || route.query.order === 'oldest'
      ? route.query.order : 'frequent')
    const unique = computed(() => route.query.unique === 'true')
    const request = computed<ReleaseRequest | undefined>(previous =>
      route.name === SEQ_UI_ROUTES.errorGroupsDiff ? releaseRequest(filters.value, order.value, previous) : undefined)
    const { report, visible } = useReleaseReport(() => request.value, () => unique.value)

    const draft = ref({ ...filters.value })
    const confirmClear = ref(false)
    const suggestions = useServiceSuggestions(computed(() => draft.value.service), computed(() => draft.value.env))
    watch(() => JSON.stringify(filters.value), () => { draft.value = { ...filters.value } })

    function changeContext(key: 'service' | 'env', value: string) {
      if (draft.value[key] === value) return
      draft.value[key] = value
      draft.value.release1 = draft.value.release2 = ''
    }

    function submit(event: Event) {
      event.preventDefault()
      const { service, env, source, release1, release2 } = releaseFilters(draft.value)
      if (!service || !release1 || !release2 || release1 === release2) return
      update({ service, release1, release2, env: env || undefined, source: source || undefined })
    }

    function clear() {
      confirmClear.value = false
      draft.value.release1 = draft.value.release2 = ''
      update({ release1: undefined, release2: undefined })
    }

    function renderForm() {
      const { service, source, env, release1, release2 } = draft.value
      const same = !!release1.trim() && release1.trim() === release2.trim()
      const valid = !!service.trim() && !!release1.trim() && !!release2.trim() && !same
      return (
        <form class="flex flex-wrap items-end gap-3" onSubmit={submit}>
          {reportField('Service', service, value => changeContext('service', value), prefix + '-services')}
          {reportField('Environment', env, value => changeContext('env', value))}
          {reportField('Source', source, value => { draft.value.source = value })}
          {reportField('First release', release1, value => { draft.value.release1 = value }, prefix + '-releases')}
          {reportField('Second release', release2, value => { draft.value.release2 = value }, prefix + '-releases')}
          <datalist id={prefix + '-services'}>
            {suggestions.services.value.map(name => <option key={name} value={name} />)}
          </datalist>
          <datalist id={prefix + '-releases'}>
            {suggestions.releases.value.map(name => <option key={name} value={name} />)}
          </datalist>
          <Button {...{ type: 'submit' }} disabled={!valid}>Compare</Button>
          {same && <p role="alert">Choose two different releases.</p>}
          {suggestions.error.value && <p role="status">Suggestions unavailable. You can enter names manually.</p>}
        </form>
      )
    }

    function renderTable() {
      const { service, release1, release2, source, env } = filters.value
      return (
        <div class="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Error group</TableHead>
                <TableHead>Source</TableHead>
                {[release1, release2].map(release => (
                  <TableHead key={release} class="text-right">
                    <RouterLink class="text-primary underline underline-offset-4" to={{
                      name: SEQ_UI_ROUTES.errorGroups, params: logSource(route).params,
                      query: { service, release, order: order.value, source: source || undefined, env: env || undefined, duration: 'all' },
                    }}>Occurrences in {release}</RouterLink>
                  </TableHead>
                ))}
                <TableHead>First seen</TableHead>
                <TableHead>Last seen</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.value.map(group => (
                <TableRow key={group.hash + ':' + group.source}>
                  <TableCell class="max-w-xl whitespace-normal wrap-anywhere">
                    {groupLink(group, route, { service, env: env || undefined, source: source || undefined })}
                  </TableCell>
                  <TableCell>{group.source || '—'}</TableCell>
                  {[release1, release2].map(name => {
                    const count = releaseCount(group, name)
                    return (
                      <TableCell key={name} class={['text-right tabular-nums',
                        count > 0 && onlyOneRelease(group, release1, release2) && 'bg-primary/10 font-semibold']}>
                        {count?.toLocaleString('en') ?? '—'}
                      </TableCell>
                    )
                  })}
                  <TableCell>{seenAt(group.first_seen_at)}</TableCell>
                  <TableCell>{seenAt(group.last_seen_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <ErrorNavigation />
        <h1 class="m-0 text-2xl font-semibold">Compare releases</h1>
        {renderForm()}
        {!request.value ? <p role="status">Select a service and two releases to compare error groups.</p> : (
          <>
            <div class="flex flex-wrap items-end gap-3">
              <h2 class="my-auto font-semibold">{filters.value.service}</h2>
              <ErrorOrder value={order.value} whenChange={value => update({ order: value })} />
              <label class="flex h-9 items-center gap-2 text-sm">
                <Checkbox value={unique.value} whenChange={value => update({ unique: value === true ? 'true' : undefined })} />
                Only in one release
              </label>
              <Button variant="outline" whenClick={() => update({
                release1: filters.value.release2, release2: filters.value.release1,
              })}>
                <ArrowLeftRight aria-hidden="true" /> Swap releases
              </Button>
              <Button variant="ghost" whenClick={() => { confirmClear.value = true }}>Clear comparison</Button>
              <ConfirmDialog open={confirmClear.value} title="Clear comparison?"
                description="Both releases will be removed. The service and filters will stay selected."
                confirmLabel="Clear" whenConfirm={clear} whenCancel={() => { confirmClear.value = false }} />
            </div>
            <LoadingPanel loading={report.loading.value && !report.groups.value.length} label="Loading groups…">
              {visible.value.length > 0 ? renderTable() : !!report.groups.value.length && !report.hasMore.value && (
                <p role="status">No groups unique to one release.</p>
              )}
            </LoadingPanel>
            {reportFooter(report, visible.value.length)}
          </>
        )}
      </div>
    )
  },
})
