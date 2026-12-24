<script setup lang="ts">
import { configureSeqUi, useSeqUi } from '#seq-ui/adapters'

function switchUser() {
  useSeqUi().auth.user.value = { name: 'another-user' }
}

function switchSource() {
  configureSeqUi({ config: { apiUrl: '/second-api' } })
}
</script>

<template>
  <button @click="switchUser">Switch user</button>
  <button @click="switchSource">Switch source</button>
  <NuxtLink to="/seq/logs/event-2">Next log</NuxtLink>
  <!-- Reuse the page on parameter changes so the layer must react to the new ID. -->
  <NuxtPage :page-key="false" />
</template>
