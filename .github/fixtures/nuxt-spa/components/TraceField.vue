<script setup lang="ts">
import type { PropType } from 'vue'
import DefaultLogFieldValue from '#seq-ui/slots/log-field-value'
import type { LogFieldValueProps } from '#seq-ui/slots/types'

defineProps({
  name: { type: String as PropType<LogFieldValueProps['name']>, required: true },
  log: { type: Object as PropType<LogFieldValueProps['log']>, required: true },
})
</script>

<template>
  <a
    v-if="name === 'trace_id'"
    :href="`/traces/${log.trace_id}`"
  >{{ log.trace_id }}</a>
  <DefaultLogFieldValue v-else :name="name" :log="log" />
</template>
