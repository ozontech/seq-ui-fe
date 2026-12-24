import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { RequestError } from '#seq-ui/components/request-error'
import { computed, defineComponent } from 'vue'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { Button, Progress, StatusBadge } from '#seq-ui-kit'
import LogTable from '#seq-ui-slots/LogTable'
import LogPagination from '#seq-ui-slots/LogPagination'
import { LogFooter } from '#seq-ui/components/log-footer'
import DelayedStart from '#seq-ui-slots/DelayedStart'
import { useDelayedRepeat } from '#seq-ui/composables/delayed/repeat'
import type { DelayedResult } from '#seq-ui/api/services/delayed'
import { DelayedActions } from '#seq-ui/components/delayed/actions'
import { PageHeader } from '#seq-ui/components/layout/header'
import { ResultWidgets } from '#seq-ui/components/delayed/result-widgets'
import { SavedSearchActions } from '#seq-ui/components/delayed/saved-search-actions'
import { useDelayedFields } from '#seq-ui/composables/delayed/fields'
import { diskSize, progressPercent, statusBadge, useDelayedDate } from '#seq-ui/composables/delayed/common'
import { useDelayedResult } from '#seq-ui/composables/delayed/result'
import { useSavedLayout } from '#seq-ui/composables/delayed/result-widgets'
import { useLogColumns } from '#seq-ui/composables/search/use-log-columns'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { logSource } from '#seq-ui/helpers/log-source'
import { LS_COLUMNS_KEY } from '#seq-ui/stores/config'
import { useProfileStore } from '#seq-ui/stores/profile'

export default defineComponent({
  name: 'DelayedRequestPage',
  setup() {
    const route = useRoute()
    const router = useRouter()
    const id = computed(() => route.name === SEQ_UI_ROUTES.delayedRequest && typeof route.params.id === 'string'
      ? route.params.id : undefined)
    const back = computed(() => {
      const { returnTo } = route.query
      if (typeof returnTo === 'string' && /^\/[^/\\]/.test(returnTo)) {
        const target = router.resolve(returnTo)
        if (target.name === SEQ_UI_ROUTES.delayedRequests) return target.fullPath
      }
      return { name: SEQ_UI_ROUTES.delayedRequests, ...logSource(route) }
    })
    const format = useDelayedDate()
    const result = useDelayedResult(() => id.value)
    const { compare, pagination } = result
    const layout = useSavedLayout(result.task)
    const profile = useProfileStore()
    const columns = useLogColumns(LS_COLUMNS_KEY)
    const fields = useDelayedFields(result.rows)
    const repeat = useDelayedRepeat(result.task, layout.configs, fields)

    function renderSummary(task: DelayedResult, searchId: string) {
      const { request, status } = task
      const progress = progressPercent(task.progress)
      return (
        <section class="flex min-w-0 flex-col gap-3">
          <div class="flex flex-wrap items-center gap-3">
            <StatusBadge {...statusBadge(status)} />
            <span class="break-all font-mono text-sm text-muted-foreground">{searchId}</span>
            <Button size="sm" variant="outline" loading={result.refreshing.value} disabled={result.loading.value} whenClick={result.refresh}>Refresh</Button>
            <DelayedActions key={searchId} id={searchId} status={status}
              whenRefresh={result.refresh} whenDeleted={() => { void router.replace(back.value) }} />
          </div>
          <code class="rounded-md bg-muted p-3 whitespace-pre-wrap wrap-anywhere">{request.query || 'All logs'}</code>
          <dl class="flex flex-wrap gap-x-8 gap-y-2 text-sm">
            <div><dt class="text-muted-foreground">Time range</dt><dd>{format(request.from)} – {format(request.to)}</dd></div>
            <div><dt class="text-muted-foreground">Started</dt><dd>{format(task.started_at)}</dd></div>
            {task.done_at && <div><dt class="text-muted-foreground">Completed</dt><dd>{format(task.done_at)}</dd></div>}
            {task.canceled_at && <div><dt class="text-muted-foreground">Canceled</dt><dd>{format(task.canceled_at)}</dd></div>}
            <div><dt class="text-muted-foreground">Expires</dt><dd>{format(task.expires_at)}</dd></div>
            <div><dt class="text-muted-foreground">Disk usage</dt><dd>{diskSize(task.disk_usage)}</dd></div>
          </dl>
          {status === 'in_progress' && (
            <div class="flex items-center gap-3 text-sm tabular-nums">
              <Progress label="Delayed request progress" value={progress} />{progress}%
            </div>
          )}
          {status === 'canceled' && <div role="status">This delayed request was canceled.</div>}
          {(result.warning.value || status === 'error') && (
            <RequestError message={result.warning.value || 'The delayed request failed.'} />
          )}
          <SavedSearchActions key={searchId} id={searchId} whenRepeat={repeat.repeat}
            canExport={status === 'done' && request.with_docs && result.rows.value.length > 0}
            fields={fields.value} columns={columns.selected.value} />
          <DelayedStart state={repeat.state} />
        </section>
      )
    }

    function renderResults(task: DelayedResult) {
      const { matching, limit, loaded, capped } = result.counts.value
      return (
        <>
          <ResultWidgets key={id.value} task={task} layout={layout} />
          <div class="flex flex-wrap items-center gap-4 text-sm">
            <span>Matching events <strong>{matching ?? 'Unknown'}</strong></span>
            {task.request.with_docs
              ? <>
                  <span>Document limit <strong>{limit ?? 'Unknown'}</strong></span>
                  <span>Loaded documents <strong>{loaded}</strong></span>
                  {capped && <span class="text-muted-foreground">More events matched than could be saved.</span>}
                </>
              : <span>Documents were not saved for this request.</span>}
          </div>
          {task.request.with_docs && (
            <LogTable data={result.rows.value} query={task.request.query} keywords={fields.value}
              timeDirection={result.order.value} setTimeDirection={result.sort}
              compareIds={compare.ids.value} whenCompareToggle={compare.toggle}
              loadMore={result.hasMore.value ? result.loadMore : undefined} pinned={profile.pinned}
              selectedColumns={columns.selected.value} whenColumnsChange={columns.set}
              whenEditQuery={repeat.editQuery} fieldSearchHref={repeat.fieldSearchHref}
              queryFields={repeat.queryFields.value} topValueFields={repeat.queryFields.value}
              whenShowTopValues={repeat.showTopValues}
              whenMoveColumnToStart={columns.moveToStart} />
          )}
          {result.showLoadMore.value && <Button class="self-start" variant="outline" loading={result.appending.value}
            disabled={!result.hasMore.value} whenClick={result.loadMore}>Load more</Button>}
          {task.request.with_docs && (
            <LogFooter compare={compare}>
              <LogPagination view={pagination.view.value} displayedPage={pagination.displayedPage.value}
                totalPages={pagination.totalPages.value} pageSize={pagination.pageSize}
                isChangingPage={pagination.isChangingPage.value} pageError={pagination.pageError.value}
                goToPage={pagination.goToPage} setMode={pagination.setMode} retry={result.retry} />
            </LogFooter>
          )}
        </>
      )
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <PageHeader />
        <RouterLink class="self-start text-sm underline" to={back.value}>Back to delayed requests</RouterLink>
        <h1 class="m-0 text-2xl font-semibold">Delayed request</h1>
        <LoadingPanel kind="summary" loading={result.loading.value && !result.task.value} label="Loading delayed request…">
          {id.value && result.task.value && renderSummary(result.task.value, id.value)}
        </LoadingPanel>
        {result.task.value?.status === 'done' && renderResults(result.task.value)}
        {result.error.value && !pagination.pageError.value && <RequestError message={result.error.value}>
          <Button variant="outline" whenClick={result.retry}>Retry</Button>
        </RequestError>}
      </div>
    )
  },
})
