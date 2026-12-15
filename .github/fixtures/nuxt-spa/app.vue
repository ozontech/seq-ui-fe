<template>
  <NuxtLink to="/seq/logs/event-2">Next log</NuxtLink>
  <!-- Reuse the page on parameter changes so the layer must react to the new ID. -->
  <NuxtPage :page-key="false" />
</template>
