import { computed, watch, type Ref } from 'vue'
import { getApi } from '#seq-ui/api/client'
import { useSeqUi } from '#seq-ui/adapters'
import { useTokensStore } from '#seq-ui/stores/tokens'
import type { Log } from '#seq-ui/types/messages'

// Load once per page, even when the list has many export buttons. A missing
// catalogue must not block manual entry or fields present in saved documents.
export function useDelayedFields(rows?: Ref<Log[]>) {
  const tokens = useTokensStore()
  watch(() => useSeqUi().auth.user.value?.name && getApi().seqUiServer, client => {
    if (client) void tokens.fetchKeywords().catch(() => undefined)
  }, { immediate: true })

  return computed(() => {
    const names = new Set<string>()
    for (const field of tokens.keywords) if (field.name) names.add(field.name)
    for (const row of rows?.value ?? []) {
      for (const key of Object.keys(row)) names.add(key)
    }
    names.delete('_id')
    return [...names]
  })
}
