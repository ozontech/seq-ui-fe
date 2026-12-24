import { computed, shallowRef, watch, type Ref } from 'vue'
import type { DelayedResult } from '#seq-ui/api/services/delayed'
import { delayedWidgets } from '#seq-ui/normalizers/delayed-result'
import type { WidgetSize } from '#seq-ui/components/widget/size'

type SavedWidget = ReturnType<typeof delayedWidgets>['widgets'][number] & { id: string }
export type SavedLayout = ReturnType<typeof useSavedLayout>

// There is no update endpoint for completed tasks. Keep presentation changes
// local to this result and carry them into the next explicitly created task.
export function useSavedLayout(task: Ref<DelayedResult | undefined>) {
  const widgets = shallowRef<SavedWidget[]>([])
  const histogram = shallowRef<ReturnType<typeof delayedWidgets>['histogram']>()
  const configs = computed(() => widgets.value.map(item => item.config))
  let nextId = 0

  watch(task, value => {
    const saved = value?.status === 'done' ? delayedWidgets(value) : undefined
    widgets.value = saved?.widgets.map(item => ({ ...item, id: 'saved-' + ++nextId })) ?? []
    histogram.value = saved?.histogram
  }, { immediate: true, flush: 'sync' })

  function move(id: string, delta: number) {
    const list = widgets.value.slice()
    const index = list.findIndex(item => item.id === id)
    if (index < 0 || !list[index + delta]) return
    const [item] = list.splice(index, 1)
    list.splice(index + delta, 0, item)
    widgets.value = list
  }

  function resize(id: string, size: Partial<WidgetSize>) {
    widgets.value = widgets.value.map(item => {
      if (item.id !== id) return item
      const config = { ...item.config }
      if ('width' in size) config.width = size.width
      if ('height' in size) config.height = size.height
      return { ...item, config }
    })
  }

  return { widgets, histogram, configs, move, resize }
}
