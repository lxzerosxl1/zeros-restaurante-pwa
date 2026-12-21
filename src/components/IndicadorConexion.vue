<script setup lang="ts">
import { useConexion } from '@/composables/useConexion'

/** (C) Aviso de conexión: sin internet, servidor sin respuesta, lenta, reconectando o restablecida. */
const { aviso } = useConexion()
</script>

<template>
  <Transition name="aviso">
    <div v-if="aviso" class="conexion" :class="`bg-${aviso.color}`" role="status" aria-live="polite">
      <VIcon :icon="aviso.icono" size="18" :class="{ 'conexion__girar': aviso.icono === 'loader-circle' }" />
      <span>{{ aviso.texto }}</span>
    </div>
  </Transition>
</template>

<style scoped>
.conexion {
  position: fixed; z-index: 2900; inset-inline: 50% auto; translate: -50% 0;
  inset-block-end: calc(16px + env(safe-area-inset-bottom));
  display: flex; align-items: center; gap: 8px; max-inline-size: calc(100vw - 32px);
  padding: 8px 16px; border-radius: 999px; font-size: 0.875rem; font-weight: 500;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
}
.conexion__girar { animation: girar 1s linear infinite; }
@keyframes girar { to { rotate: 360deg; } }
.aviso-enter-active, .aviso-leave-active { transition: opacity 0.25s, transform 0.25s; }
.aviso-enter-from, .aviso-leave-to { opacity: 0; transform: translateY(12px); }
</style>
