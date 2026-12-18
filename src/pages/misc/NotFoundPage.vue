<script setup lang="ts">
import character from '@/assets/images/character-404.svg'
import MiscLayout from './MiscLayout.vue'
</script>

<template>
  <MiscLayout code="404" title="Página no encontrada ⚠️" text="No encontramos la página que buscas." :image="character" shape="gem" color="primary">
    <template #actions><VBtn to="/">Volver al inicio</VBtn></template>
  </MiscLayout>
</template>
