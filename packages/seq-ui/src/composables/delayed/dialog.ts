import { computed, watch } from 'vue'
import { useRouter } from 'vue-router'
import { SEQ_UI_ROUTES } from '#seq-ui/routes'
import { useDelayedStart } from './start'
import { delayedLocation } from './common'

export function useDelayedDialog() {
  const router = useRouter()
  const state = useDelayedStart(async id => {
    const failure = await router.push(delayedLocation(id, router.currentRoute.value))
    if (failure) throw failure
  })
  const enabled = computed(() => state.available.value && router?.hasRoute(SEQ_UI_ROUTES.delayedRequest))
  watch(() => router?.currentRoute.value.fullPath, state.close)
  return { state, enabled }
}
