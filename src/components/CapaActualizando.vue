<script setup lang="ts">
import { actualizando } from '@/composables/useDespertar'

/**
 * (2) Al volver tras inactividad: atenúa la pantalla y bloquea los toques hasta que llegan los datos nuevos
 * (normalmente menos de 1 s), para que nadie actúe sobre información vieja.
 */
</script>

<template>
  <Transition name="capa">
    <div v-if="actualizando" class="capa" aria-busy="true" @click.stop.prevent @touchstart.stop.prevent>
      <VChip color="primary" variant="flat" size="large" class="capa__chip" prepend-icon="refresh-cw">Actualizando…</VChip>
    </div>
  </Transition>
</template>

<style scoped>
.capa {
  position: fixed; inset: 0; z-index: 2500; display: flex; justify-content: center; align-items: flex-start;
  padding-block-start: 88px; background: rgba(var(--v-theme-surface), 0.55); backdrop-filter: blur(1px); cursor: progress;
}
.capa__chip { box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18); }
.capa__chip :deep(.v-icon) { animation: girar 1s linear infinite; }
@keyframes girar { to { rotate: 360deg; } }
.capa-enter-active, .capa-leave-active { transition: opacity 0.2s; }
.capa-enter-from, .capa-leave-to { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .capa__chip :deep(.v-icon) { animation: none; } }
</style>
