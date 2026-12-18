import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { RequestError } from '#seq-ui/components/request-error'
import { computed, defineComponent, ref, watch } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import {
  Button, Checkbox, Input, Progress, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, StatusBadge,
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '#seq-ui-kit'
import { useSeqUi } from '#seq-ui/adapters'
import { PageHeader } from '#seq-ui/components/layout/header'
import { delayedStatuses, type DelayedItem } from '#seq-ui/api/services/delayed'
import { SavedSearchActions } from '#seq-ui/components/delayed/saved-search-actions'
import { DelayedActions } from '#seq-ui/components/delayed/actions'
import { useDelayedFields } from '#seq-ui/composables/delayed/fields'
import { delayedLocation, diskSize, expired, progressPercent, statusBadge, useDelayedDate } from '#seq-ui/composables/delayed/common'
import { listFilters, searchLoaded, useDelayedList } from '#seq-ui/composables/delayed/list'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'

export default defineComponent({
  name: 'DelayedRequestsPage',
  setup() {
    const route = useRoute()
    const router = useRouter()
    const date = useDelayedDate()
    const fields = useDelayedFields()
    const filters = computed(() => listFilters(route.query))
    const draft = ref({ ...filters.value })
    watch(filters, value => { draft.value = { ...value } })

    const list = useDelayedList(() => {
      if (route.name !== SEQ_UI_ROUTES.delayedRequests) return
      const { author, isOwn, status } = filters.value
      return { owner_name: isOwn ? useSeqUi().auth.user.value?.name : author || undefined, status }
    })
    const visible = computed(() => searchLoaded(list.items.value, filters.value.search))

    function apply(event: Event) {
      event.preventDefault()
      const { author, isOwn, status, search } = draft.value
      void router.push({ path: route.path, hash: route.hash, query: {
        ...route.query,
        author: isOwn ? undefined : author.trim() || undefined,
        isOwn: isOwn ? 'true' : undefined,
        status,
        search: search.trim() || undefined,
      } })
    }

    function renderFilters() {
      return (
        <form class="flex flex-wrap items-end gap-3" onSubmit={apply}>
          <label class="grid min-w-48 flex-1 gap-1 text-sm">
            Search loaded requests
            <Input placeholder="Query or request ID" value={draft.value.search} whenChange={v => { draft.value.search = v }} />
          </label>
          <label class="grid gap-1 text-sm">
            Owner
            <Input placeholder="Anyone" {...{ disabled: draft.value.isOwn }} whenChange={v => { draft.value.author = v }}
              value={draft.value.isOwn ? useSeqUi().auth.user.value?.name ?? '' : draft.value.author} />
          </label>
          <label class="flex h-9 items-center gap-2 text-sm">
            <Checkbox value={draft.value.isOwn} whenChange={v => { draft.value.isOwn = v === true }} />
            Only mine
          </label>
          <div class="grid min-w-36 gap-1 text-sm">
            Status
            <Select value={draft.value.status ?? 'all'} whenValueChange={v => {
              draft.value.status = delayedStatuses.find(status => status === v)
            }}>
              <SelectTrigger aria-label="Status"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All statuses</SelectItem>
                {delayedStatuses.map(status => <SelectItem key={status} value={status}>{statusBadge(status).label}</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          <Button variant="default" {...{ type: 'submit' }}>Apply filters</Button>
        </form>
      )
    }

    function renderRow(item: DelayedItem) {
      const id = item.search_id
      const unavailable = expired(item.expires_at, list.now.value)
      const progress = progressPercent(item.progress)
      const task = delayedLocation(id, route)
      const to = { ...task, query: { ...task.query, returnTo: route.fullPath } }
      return (
        <TableRow key={id}>
          <TableCell class="min-w-52 max-w-lg whitespace-normal">
            <RouterLink class="line-clamp-3 text-primary wrap-anywhere hover:underline" to={to}>
              {item.request.query || 'All logs'}
            </RouterLink>
            <div class="mt-1 text-xs text-muted-foreground wrap-anywhere">{id}</div>
            <div class="mt-1 text-xs text-muted-foreground">{date(item.request.from)} – {date(item.request.to)}</div>
          </TableCell>
          <TableCell>{item.owner_name || '—'}</TableCell>
          <TableCell>
            {unavailable ? <StatusBadge label="Expired" tone="warning" /> : <StatusBadge {...statusBadge(item.status)} />}
            {!unavailable && item.status === 'in_progress' && (
              <div class="mt-2 grid gap-1 text-xs tabular-nums">
                <Progress label="Request progress" aria-label="Request progress" value={progress} />
                {progress}%
              </div>
            )}
            {item.error && <div class="mt-1 max-w-xs text-xs whitespace-normal text-destructive wrap-anywhere">{item.error}</div>}
          </TableCell>
          <TableCell class="text-right tabular-nums">{diskSize(item.disk_usage)}</TableCell>
          <TableCell class="tabular-nums">
            <div>{date(item.started_at)}</div>
            <div class="mt-1 text-xs text-muted-foreground">Expires {date(item.expires_at)}</div>
          </TableCell>
          <TableCell>
            {!unavailable && (
              <div class="flex flex-wrap items-center gap-2">
                {item.status === 'done' && item.request.with_docs &&
                  <SavedSearchActions fields={fields.value} key={id} id={id} canExport />}
                <DelayedActions id={id} status={item.status} whenRefresh={list.refresh} whenDeleted={() => list.remove(id)} />
              </div>
            )}
          </TableCell>
        </TableRow>
      )
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <PageHeader />
        <div class="flex flex-wrap items-center justify-between gap-3">
          <h1 class="m-0 text-2xl font-semibold">Delayed requests</h1>
          <Button variant="outline" loading={list.mode.value === 'refresh'} disabled={list.loading.value} whenClick={list.refresh}>Refresh</Button>
        </div>
        {renderFilters()}
        {list.warning.value && <div role="status">{list.warning.value}</div>}
        <LoadingPanel loading={list.loading.value && !list.items.value.length} label="Loading requests…">
          {!!visible.value.length && (
            <div class="rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Query</TableHead>
                    <TableHead>Owner</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead class="text-right">Disk usage</TableHead>
                    <TableHead>Started</TableHead>
                    <TableHead>Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>{visible.value.map(renderRow)}</TableBody>
              </Table>
            </div>
          )}
        </LoadingPanel>
        {list.error.value ? (
          <RequestError message={list.error.value}>
            <Button variant="outline" whenClick={list.retry}>Retry</Button>
          </RequestError>
        ) : (!list.loading.value || !!list.items.value.length) && (
          <div class="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
            <span role="status">
              {!list.items.value.length ? 'No delayed requests found.'
                : !visible.value.length ? 'No matches in the loaded requests.'
                : filters.value.search ? `${visible.value.length} matches in ${list.items.value.length} loaded requests`
                : `Loaded ${list.items.value.length} requests`}
            </span>
            {list.hasMore.value && <Button variant="outline" loading={list.mode.value === 'more'} disabled={list.loading.value} whenClick={list.loadMore}>Load more</Button>}
          </div>
        )}
      </div>
    )
  },
})
