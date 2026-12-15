import { useAsyncState } from '@vueuse/core'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { useProfileStore } from '#seq-ui/stores/profile'
import { useConfigStore } from '#seq-ui/stores/config'

// Call once in the page, even when it renders several independent searches.
export function useSearchMetadata() {
  const config = useConfigStore()
  const tokens = useTokensStore()
  const profile = useProfileStore()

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
