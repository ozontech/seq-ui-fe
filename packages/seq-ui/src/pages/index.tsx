import { defineComponent } from 'vue'
import { useAsyncState } from '@vueuse/core'

import { MessagesLayout } from '#seq-ui/components/layout/messages'
import { useLogSearch } from '#seq-ui/composables/search/use-log-search'
import { useSearchRoute } from '#seq-ui/composables/search/use-search-route'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useConfigStore } from '#seq-ui/stores/config'

export default defineComponent({
  name: 'SearchPage',
  setup() {
    const configStore = useConfigStore()
    const tokensStore = useTokensStore()
    const profileStore = useProfileStore()

    useAsyncState(async () => {
      configStore.loadConfig()
      await Promise.all([
        tokensStore.fetchKeywords(),
        configStore.fetchLimits(),
        configStore.fetchLogsLifespan(),
        profileStore.getPinned(),
      ])
    }, null)

    const search = useLogSearch({ navigation: useSearchRoute() })

    return () => (
      <div class="seq-ui">
        <MessagesLayout search={search} />
      </div>
    )
  },
})
