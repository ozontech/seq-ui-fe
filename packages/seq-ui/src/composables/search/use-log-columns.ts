import { computed, shallowRef } from 'vue'
import { useSeqUi } from '#seq-ui/adapters'

const fixed = new Set(['timestamp', 'message', 'actions'])

function additional(names: string[]) {
  return [...new Set(names.filter(name => name && !fixed.has(name)))]
}

// A dashboard block is local by default. Only the page opts into persistence.
export function useLogColumns(storageKey?: string) {
  const saved = storageKey && useSeqUi().storage.get(storageKey)
  const selected = shallowRef(additional(saved ? saved.split(',') : []))

  function set(names: string[]) {
    selected.value = additional(names)
    if (storageKey) useSeqUi().storage.set(storageKey, selected.value.join(','))
  }

  function toggle(name: string) {
    set(selected.value.includes(name)
      ? selected.value.filter(item => item !== name)
      : [...selected.value, name])
  }

  return {
    selected: computed(() => selected.value),
    set,
    toggle,
    moveToStart: (name: string) => set([name, ...selected.value]),
  }
}
