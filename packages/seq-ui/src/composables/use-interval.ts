import { ref } from 'vue'
import { defaultFrom } from '#seq-ui/constants/search'
import type { Duration } from '#seq-ui/types/duration'
import { resolveRange, toRange } from './search/range'

export type IntervalState = ReturnType<typeof useInterval>

export const useInterval = (initialFrom: Duration = defaultFrom(), initialTo: Duration = {}) => {
  const from = ref(initialFrom)
  const to = ref(initialTo)

  function setInterval(newFrom: Duration = defaultFrom(), newTo: Duration = {}) {
    from.value = newFrom
    to.value = newTo
  }

  return { from, to, setInterval, toDates: () => resolveRange(toRange(from.value, to.value)) }
}
