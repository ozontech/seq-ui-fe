import { RequestError } from '#seq-ui/components/request-error'
import { computed, defineComponent, ref, watch } from 'vue'
import { Search, X } from 'lucide-vue-next'
import { useFieldSearch } from '#seq-ui/composables/use-field-search'
import { Button } from '#seq-ui-kit'
import LogPagination from '#seq-ui-slots/LogPagination'
import LogTable from '#seq-ui-slots/LogTable'
import LogExport from '#seq-ui-slots/LogExport'
import DelayedStart from '#seq-ui-slots/DelayedStart'
import { useDelayedDialog } from '#seq-ui/composables/delayed/dialog'
import { LogFooter } from '#seq-ui/components/log-footer'
import { LoadingPanel } from '#seq-ui/components/loading-panel'
import SearchControls from '#seq-ui-slots/SearchControls'
import type { LogSearch } from '#seq-ui/composables/search'
import { prop } from '#seq-ui/lib/prop-types'
import { LogWidgets } from '#seq-ui/components/log-widgets/log-widgets'

export const MessagesLayout = defineComponent({
  name: 'MessagesLayout',
  props: { search: prop<LogSearch>().required() },
  setup(props) {
    const logs = props.search
    const fieldSearchHref = useFieldSearch(() => logs.run.value)
    const { results } = logs
    const layout = ref<HTMLDivElement>()
    const loadingHeight = ref<string>()
    // Keep an existing scrollbar during refresh without reserving the entire previous log list.
    watch(() => logs.waitingForContext.value || results.isLoading.value, loading => {
      loadingHeight.value = loading && layout.value
        ? `min(100dvh, ${layout.value.getBoundingClientRect().height}px)`
        : undefined
    })

    const { state: delayed, enabled } = useDelayedDialog()
    const canDelay = computed(() => logs.canDelay.value && enabled.value)
    const openDelayed = () => {
      if (canDelay.value) delayed.open(logs.delayedInput())
    }
    watch([logs.run, canDelay], delayed.close)

    function delayedAction() {
      return canDelay.value && (
        <Button size="sm" variant="outline" whenClick={openDelayed}>Run in background</Button>
      )
    }
    const pagination = results.pagination
    const panel = ref<HTMLElement>()
    watch(pagination.displayedPage, (page, previous) => {
      if (page && previous && panel.value && panel.value.getBoundingClientRect().top < 0) {
        panel.value.scrollIntoView({ block: 'start' })
      }
    }, { flush: 'post' })

    function renderContent() {
      const current = logs.run.value
      const error = results.error.value || results.loadMoreError.value
      if (logs.waitingForContext.value) return <LoadingPanel loading label="Waiting for the data source…" />
      if (!current) {
        return (
          <section class="flex flex-col items-center gap-2 py-12 text-center">
            <div class="flex flex-wrap gap-2">
              {logs.histogram.visible.value && (
                <Button variant="outline" whenClick={() => logs.histogram.changeVisibility(false)}>
                  Histogram <X size={14} aria-label="Remove histogram" />
                </Button>
              )}
              {logs.aggregations.widgets.value.map(({ id, config: ag }, index) => (
                <Button key={id} variant="outline" whenClick={() => logs.aggregations.deleteAggregation(index)}>
                  {ag.fn} ({ag.field || ag.groupBy}) <X size={14} aria-label="Remove aggregation" />
                </Button>
              ))}
            </div>
            <Search aria-hidden="true" class="text-muted-foreground" />
            <h2 class="text-lg font-medium">Search logs</h2>
            <p class="text-sm text-muted-foreground">
              Enter a query or leave it blank to see all logs in the selected time range.
            </p>
            <p class="text-sm text-muted-foreground">Press Enter or click Search to start.</p>
          </section>
        )
      }

      return (
        <>
          <LogWidgets
            histogram={logs.histogram}
            aggregations={logs.aggregations}
            interval={logs.interval}
            whenEditQuery={logs.editQuery}
          />
          {(logs.histogram.error.value || logs.aggregations.hasErrors.value) && canDelay.value && (
            <div class="flex flex-wrap items-center gap-2 text-sm">A widget failed to load. {delayedAction()}</div>
          )}
          {results.isLoading.value && <div role="status" class="sr-only">Loading logs…</div>}
          {results.phase.value !== 'error' && !(results.warning.value && !results.data.value.length) && (
            <div ref={panel}>
              <LogTable
                data={results.data.value}
                query={current.spec.expression}
                keywords={logs.keywords.value}
                timeDirection={results.timeDirection.value}
                setTimeDirection={results.setTimeDirection}
                isLoading={results.isLoading.value}
                loadMore={results.hasMore.value && !results.isLoadingMore.value && !results.loadMoreError.value
                  ? results.loadMore : undefined}
                pinned={logs.pinned.value}
                selectedColumns={logs.columns.selected.value}
                whenColumnsChange={logs.columns.set}
                whenMoveColumnToStart={logs.columns.moveToStart}
                topValueFields={logs.topValueFields.value}
                whenShowTopValues={logs.aggregations.showTopValues}
                whenEditQuery={logs.editQuery}
                fieldSearchHref={fieldSearchHref}
                compareIds={logs.compare.ids.value}
                whenCompareToggle={logs.compare.toggle}
              />
            </div>
          )}
          {results.warning.value && !pagination.pageError.value && !pagination.isChangingPage.value && (
            <div class="flex items-center gap-3">
              <span role="status">{results.warning.value}</span>
              {delayedAction()}
              {!results.loadMoreError.value && (
                <Button variant="secondary" disabled={results.isLoadingMore.value} whenClick={results.retry}>Retry</Button>
              )}
            </div>
          )}
          {results.isLoadingMore.value && <span role="status" class="sr-only">Loading more logs…</span>}
          {error && (
            <RequestError message={error}>
              {delayedAction()}
              <Button variant="secondary" whenClick={results.retry}>Retry</Button>
            </RequestError>
          )}
        </>
      )
    }

    return () => (
      <div ref={layout} class="w-full flex flex-col"
        style={{ gap: 'var(--seq-page-gap, 20px)', minHeight: loadingHeight.value }}>
        <SearchControls
          histogram={logs.histogram}
          aggregations={logs.aggregations}
          interval={logs.interval}
          fields={logs.keywords.value}
          functions={logs.functions}
          expression={logs.draft.value}
          whenExpressionChange={logs.setQuery}
          whenSubmit={logs.submitSearch}
          whenExport={logs.logExport.available.value ? logs.logExport.open : undefined}
          whenDelay={canDelay.value ? openDelayed : undefined}
        />
        {canDelay.value && <DelayedStart state={delayed} />}
        <LogExport state={logs.logExport} fields={logs.keywords.value} />
        {renderContent()}
        {(logs.run.value || logs.compare.ids.value.length > 0) && (
          <LogFooter compare={logs.compare} loading={results.isLoading.value} appending={results.isLoadingMore.value}>
            {logs.run.value && (
              <LogPagination
                view={pagination.view.value}
                displayedPage={pagination.displayedPage.value}
                pageSize={pagination.pageSize.value}
                totalPages={pagination.totalPages.value}
                isChangingPage={pagination.isChangingPage.value}
                pageError={pagination.pageError.value}
                setMode={pagination.setMode}
                goToPage={pagination.goToPage}
                retry={results.retry}
              />
            )}
          </LogFooter>
        )}
      </div>
    )
  },
})
