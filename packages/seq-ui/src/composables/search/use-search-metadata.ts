import { watch } from 'vue'
import { getApi } from '#seq-ui/api/client'
import { useAsyncState } from '@vueuse/core'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useConfigStore } from '#seq-ui/stores/config'

// Call once in the page, even when it renders several independent searches.
export function useSearchMetadata() {
  const config = useConfigStore()
  const tokens = useTokensStore()
  const profile = useProfileStore()

  // The host may change the source or session without remounting the page.
  watch(() => getApi().seqUiServer, () => {
    void tokens.fetchKeywords().catch(() => undefined)
    void config.fetchLimits()
    void config.fetchLogsLifespan()
  })

  const { isLoading, error } = useAsyncState(async () => {
    config.loadConfig()
    await Promise.all([
      tokens.fetchKeywords(),
      config.fetchLimits(),
      config.fetchLogsLifespan(),
      profile.getPinned(),
    ])
  }, null)
  return { isLoading, error }
}
