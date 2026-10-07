import { defineComponent } from 'vue'
import { isEqual } from 'lodash'

import { MessagesLayout } from '#seq-ui/components/layout/messages'

import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useConfigStore } from '#seq-ui/stores/config'
import { useSearchStore } from '#seq-ui/stores/search'
import { pickByIndex } from '#seq-ui/helpers/search'
import { useAsyncState } from '@vueuse/core'
import { useBlock } from '#seq-ui/composables/block'

export default defineComponent({
  name: 'SearchPage',
  // TODO: Can't convert this object property.
  beforeRouteUpdate(toRoute, fromRoute, next) {
    const { compare: _tcompare } = toRoute.query
    const { compare: _fcompare } = fromRoute.query
    const block = useBlock()

    if (!isEqual(_tcompare, _fcompare)) {
      return next()
    }

    block.messages.loadDataFromQuery({ route: toRoute }).then((id) => {
      const searchQuery = pickByIndex(toRoute.query as Record<string, string>, id)
      const oldQuery = pickByIndex(fromRoute.query as Record<string, string>, id)
      if (isEqual(searchQuery, oldQuery)) {
        return
      }
      const keys = Object.keys(searchQuery)
      if (keys.length === 0) {
        return
      }
      block.fetch()
    })

    return next()
  },
  setup() {
    const configStore = useConfigStore()
    const tokensStore = useTokensStore()
    const profileStore = useProfileStore()

    useAsyncState(async () => {
      useSearchStore().clear()
      const block = useBlock()

      configStore.loadConfig()

      Promise.all([
        tokensStore.fetchKeywords(),
        configStore.fetchLimits(),
        configStore.fetchLogsLifespan(),
        profileStore.getPinned(),
      ])

      block.messages.loadDataFromQuery({ hard: true })

      if (!block.messages.firstSearch) {
        block.fetch()
      }
    }, null)

    return () => (
      <div class="seq-ui">
        <MessagesLayout/>
      </div>
    )
  },
})
