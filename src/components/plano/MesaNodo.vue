<script setup lang="ts">
import { computed } from 'vue'
import type { FormaMesa, EstadoMesa } from '@/services/salon'
import { soles } from '@/utils/formato'

/** Una mesa dentro del plano: forma, número y estado en vivo (mismos colores que la vista de cuadrícula). */
const props = defineProps<{
  numero: string
  capacidad: number
  forma: FormaMesa
  estado: EstadoMesa
  total?: number | null
  minutos?: string | null
  listos?: number
  seleccionada?: boolean
  editable?: boolean
}>()

const color = computed<string>(() => ({ libre: 'success', ocupada: 'warning', por_cobrar: 'info' })[props.estado])
</script>

<template>
  <div
    class="mesa-nodo" :class="[`mesa-nodo--${forma}`, { 'mesa-nodo--sel': seleccionada, 'mesa-nodo--edit': editable, 'mesa-nodo--listo': !!listos }]"
    :style="{ '--c': `var(--v-theme-${color})` }"
  >
    <div class="mesa-nodo__numero">{{ numero }}</div>
    <template v-if="total != null">
      <div class="mesa-nodo__total">{{ soles(total) }}</div>
      <div v-if="minutos" class="mesa-nodo__min">{{ minutos }}</div>
    </template>
    <div v-else class="mesa-nodo__min"><VIcon icon="users" size="12" /> {{ capacidad }}</div>
    <span v-if="listos" class="mesa-nodo__listo"><VIcon icon="bell-ring" size="12" /> {{ listos }}</span>
  </div>
</template>

<style scoped>
.mesa-nodo {
  position: relative; inline-size: 100%; block-size: 100%;
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  border: 2px solid rgb(var(--c)); background: rgba(var(--c), 0.14); color: rgb(var(--v-theme-on-surface));
  border-radius: 12px; cursor: pointer; user-select: none; transition: box-shadow 0.15s;
}
.mesa-nodo--redonda { border-radius: 50%; }
.mesa-nodo--edit { cursor: grab; }
.mesa-nodo--sel { box-shadow: 0 0 0 3px rgb(var(--v-theme-primary)); }
.mesa-nodo__numero { font-size: 1.6rem; font-weight: 700; line-height: 1; }
.mesa-nodo__total { font-size: 0.8rem; font-weight: 600; margin-block-start: 2px; }
.mesa-nodo__min { font-size: 0.7rem; opacity: 0.8; display: flex; align-items: center; gap: 2px; }
.mesa-nodo--listo { animation: latido 1.4s ease-in-out infinite; }
@keyframes latido {
  0%, 100% { box-shadow: 0 0 0 0 rgba(var(--v-theme-success), 0.55); }
  50% { box-shadow: 0 0 0 10px rgba(var(--v-theme-success), 0); }
}
@media (prefers-reduced-motion: reduce) { .mesa-nodo--listo { animation: none; } }
.mesa-nodo__listo {
  position: absolute; inset-block-start: -10px; inset-inline-end: -10px; display: flex; align-items: center; gap: 2px;
  padding: 2px 6px; border-radius: 12px; font-size: 0.7rem; font-weight: 700;
  background: rgb(var(--v-theme-success)); color: rgb(var(--v-theme-on-success));
}
</style>
