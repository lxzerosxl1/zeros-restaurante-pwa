<script setup lang="ts">
import { useRegisterSW } from 'virtual:pwa-register/vue'

/** Avisos de la PWA: lista para usar sin conexión y "hay una versión nueva". */
const { needRefresh, offlineReady, updateServiceWorker } = useRegisterSW()
</script>

<template>
  <VSnackbar v-model="needRefresh" :timeout="-1" location="bottom end" color="surface">
    Hay una versión nueva de la aplicación.
    <template #actions>
      <VBtn variant="text" color="secondary" @click="needRefresh = false">Después</VBtn>
      <VBtn color="primary" @click="updateServiceWorker()">Actualizar</VBtn>
    </template>
  </VSnackbar>
  <VSnackbar v-model="offlineReady" :timeout="4000" location="bottom end" color="success">
    La aplicación ya funciona sin conexión.
  </VSnackbar>
</template>
