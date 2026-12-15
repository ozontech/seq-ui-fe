<script setup lang="ts">
import { useLogSearch, type LogSearch, type SearchSpec } from '#seq-ui/composables/search'
import { MessagesLayout } from '#seq-ui/components/layout/messages'

const props = defineProps<{ spec: SearchSpec }>()
const search: LogSearch = useLogSearch()
search.submitSpec(props.spec)

function exclude() {
  search.editQuery({ type: 'exclude', key: 'service', value: 'a"b\nc' })
}
</script>

<template>
  <section class="seq-ui" :aria-label="spec.expression">
    <button @click="exclude">Exclude field</button>
    <button @click="search.columns.toggle('trace_id')">Toggle trace</button>
    <output>{{ search.columns.selected.value.join(',') }}</output>
    <MessagesLayout :search="search" />
  </section>
</template>
