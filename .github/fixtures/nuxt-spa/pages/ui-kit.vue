<script setup lang="ts">
import { ref } from 'vue'
import { ConfirmDialog, Progress } from '#seq-ui-kit'

const open = ref(false)
const actions = ref<string[]>([])
const progress = ref<number | null>(null)

function finish(action: string) {
  actions.value.push(action)
  open.value = false
}
</script>

<template>
  <main class="seq-ui">
    <Progress label="Export" :value="progress" :max="4" />
    <button @click="progress = (progress ?? -1) + 1">Advance</button>
    <button @click="open = true">Stop export</button>
    <ConfirmDialog
      :open="open"
      title="Stop export?"
      description="Your download will be cancelled."
      confirm-label="Stop"
      destructive
      :when-confirm="() => finish('confirm')"
      :when-cancel="() => finish('cancel')"
    />
    <output>{{ actions.join(',') }}</output>
  </main>
</template>
