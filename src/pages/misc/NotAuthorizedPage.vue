<script setup lang="ts">
import character from '@/assets/images/character-401.svg'
import MiscLayout from './MiscLayout.vue'
</script>

<template>
  <MiscLayout code="401" title="¡No tienes autorización! 🔐" text="No tienes permiso para ver esta página. Vuelve al inicio o pide acceso al administrador." :image="character" shape="cube" color="secondary">
    <template #actions><VBtn to="/">Volver al inicio</VBtn></template>
  </MiscLayout>
</template>
