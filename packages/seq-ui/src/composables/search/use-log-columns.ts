import { computed, shallowRef, watch } from 'vue'
import { useSeqUi } from '#seq-ui/adapters'
import type { SearchNavigation } from './search-state'

const reservedColumns = new Set(['timestamp', 'message', 'actions', '_id', 'rawTime', '_unique_key', '_exists_'])

export function isAdditionalLogColumn(name: string) {
  // Column preferences use comma-separated names.
  return name.trim().length > 0 && !name.includes(',') && !reservedColumns.has(name)
}

function additional(names: string[]) {
  return [...new Set(names.filter(isAdditionalLogColumn))]
}

// Missing means use this browser's preferences. An explicit empty value
// shares a table with no extra columns, even with a different recipient.
export function parseColumns(raw: string | null | (string | null)[] | undefined) {
  if (raw === undefined) return
  return additional((Array.isArray(raw) ? raw : [raw]).flatMap(value => value?.split(',') ?? []))
}

// A dashboard block is local by default. Only the page opts into persistence.
export function useLogColumns(storageKey?: string, navigation?: Pick<SearchNavigation, 'current' | 'replaceColumns'>) {
  const saved = storageKey && useSeqUi().storage.get(storageKey)
  let local = parseColumns(saved) ?? []
  const selected = shallowRef(local)

  if (navigation) {
    watch(() => navigation.current.value?.columns, names => {
      const next = names === undefined ? local : additional(names)
      if (next.join(',') !== selected.value.join(',')) selected.value = next
    }, { immediate: true })
  }

  function set(names: string[]) {
    local = selected.value = additional(names)
    if (storageKey) useSeqUi().storage.set(storageKey, selected.value.join(','))
    navigation?.replaceColumns?.(selected.value)
  }

  function toggle(name: string) {
    set(selected.value.includes(name)
      ? selected.value.filter(item => item !== name)
      : [...selected.value, name])
  }

  function moveToStart(name: string) {
    if (!isAdditionalLogColumn(name) || selected.value[0] === name) return
    set([name, ...selected.value])
  }

  return {
    selected: computed(() => selected.value),
    set,
    toggle,
    moveToStart,
  }
}
