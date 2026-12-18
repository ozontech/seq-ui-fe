import { LoadingPanel } from '#seq-ui/components/loading-panel'
import { RequestError } from '#seq-ui/components/request-error'
import { defineComponent, watch } from 'vue'
import { useRoute } from 'vue-router'

import { useSeqUi } from '#seq-ui/adapters'
import { PageHeader } from '#seq-ui/components/layout/header'
import { useLogById } from '#seq-ui/composables/use-log-by-id'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { Button } from '#seq-ui-kit'
import LogView from '#seq-ui-slots/LogView'
import NotFound from '#seq-ui-slots/NotFound'

export default defineComponent({
  name: 'LogPage',
  setup() {
    const route = useRoute()
    const profile = useProfileStore()
    const tokens = useTokensStore()
    const { state, retry } = useLogById(() => {
      const id = route.params.id
      return typeof id === 'string' ? id : undefined
    })

    watch(state, (result) => {
      if (result.status === 'error') {
        useSeqUi().logger.error(result.error)
      }
      if (result.status === 'ready') {
        // Field metadata is optional. Its failure must not hide a loaded log.
        Promise.all([profile.getPinned(), tokens.fetchKeywords()])
          .catch(error => useSeqUi().logger.error(error))
      }
    })

    const renderContent = () => {
      const result = state.value
      switch (result.status) {
        case 'loading':
          return null
        case 'not-found':
          return <NotFound />
        case 'error':
          return (
            <RequestError message="Could not load log.">
              <Button variant="secondary" whenClick={retry}>Retry</Button>
            </RequestError>
          )
        case 'ready':
          return (
            <LogView
              log={result.log}
              query={typeof route.query.q === 'string' ? route.query.q : undefined}
              pinned={profile.pinned}
            />
          )
      }
    }

    return () => (
      <div class="seq-ui flex min-w-0 flex-col gap-5">
        <PageHeader />
        <LoadingPanel kind="log" loading={state.value.status === 'loading'} label="Loading log…">
          {renderContent()}
        </LoadingPanel>
      </div>
    )
  },
})
