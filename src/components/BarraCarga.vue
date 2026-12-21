<script setup lang="ts">
import { useCarga } from '@/composables/useCarga'

/** (A) Barra fina arriba de la pantalla mientras algo tarda (navegación o datos). */
const { visible } = useCarga()
</script>

<template>
  <Transition name="barra">
    <VProgressLinear v-if="visible" indeterminate color="primary" height="3" class="barra-carga" />
  </Transition>
</template>

<style scoped>
.barra-carga { position: fixed !important; inset-block-start: 0; inset-inline: 0; z-index: 3000; }
.barra-enter-active, .barra-leave-active { transition: opacity 0.2s; }
.barra-enter-from, .barra-leave-to { opacity: 0; }
</style>
