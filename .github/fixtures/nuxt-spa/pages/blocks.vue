<script setup lang="ts">
import { ref } from 'vue'
import { useSearchMetadata, type SearchSpec } from '#seq-ui/composables/search'
import SearchBlock from '../components/SearchBlock.vue'

useSearchMetadata()
const blocks = ref<{ id: string, spec: SearchSpec }[]>([
  { id: 'first', spec: { expression: 'alpha OR beta', range: { from: 600, to: 0 } } },
  { id: 'second', spec: { expression: 'gamma', range: { from: 120, to: 60 } } },
])
</script>

<template>
  <main>
    <button @click="blocks.reverse()">Reverse blocks</button>
    <button @click="blocks.shift()">Remove first</button>
    <SearchBlock v-for="block in blocks" :key="block.id" :spec="block.spec" />
  </main>
</template>
