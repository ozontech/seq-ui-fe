import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useTokensStore } from '#seq-ui/stores/tokens'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { withFieldCondition } from '#seq-ui/helpers/log-query'
import { logSource } from '#seq-ui/helpers/log-source'

export function useFieldSearch(getRange: () => { from: string; to: string } | null | undefined) {
  const router = useRouter()
  const tokens = useTokensStore()
  const indexed = computed(() => Object.keys(tokens.textFieldsMap).length > 0)
  return (key: string, value: string) => {
    const range = getRange()
    if (!range || !router.hasRoute(SEQ_UI_ROUTES.search)) return
    if (indexed.value && tokens.textFieldsMap[key] !== 'keyword') return
    const { params, query } = logSource(router.currentRoute.value)
    const q = withFieldCondition('', { key, value, type: 'add' })
    return router.resolve({
      name: SEQ_UI_ROUTES.search, params,
      query: { q, from: range.from, to: range.to, ...query },
    }).href
  }
}
