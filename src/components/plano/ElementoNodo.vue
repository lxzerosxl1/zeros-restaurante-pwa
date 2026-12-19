<script setup lang="ts">
import { computed } from 'vue'
import { tiposElemento, type TipoElemento } from '@/services/salon'

/** Elemento fijo del plano (barra, cocina, entrada…). Solo orienta: no se puede tocar en modo ver. */
const props = defineProps<{ tipo: TipoElemento; etiqueta: string | null; seleccionada?: boolean; editable?: boolean }>()
const info = computed(() => tiposElemento.find(t => t.value === props.tipo)!)
</script>

<template>
  <div
    class="elemento" :class="[`elemento--${tipo}`, { 'elemento--sel': seleccionada, 'elemento--edit': editable }]"
  >
    <template v-if="tipo !== 'pared'">
      <VIcon v-if="tipo !== 'texto'" :icon="info.icon" size="18" />
      <span class="elemento__texto">{{ etiqueta || info.title }}</span>
    </template>
  </div>
</template>

<style scoped>
.elemento {
  inline-size: 100%; block-size: 100%; display: flex; align-items: center; justify-content: center; gap: 6px;
  border: 2px dashed rgba(var(--v-theme-on-surface), 0.3); border-radius: 8px;
  background: rgba(var(--v-theme-on-surface), 0.06); color: rgba(var(--v-theme-on-surface), 0.75);
  user-select: none; pointer-events: none;
}
.elemento--edit { pointer-events: auto; cursor: grab; }
.elemento--sel { box-shadow: 0 0 0 3px rgb(var(--v-theme-primary)); }
.elemento--pared { background: rgba(var(--v-theme-on-surface), 0.55); border: 0; border-radius: 2px; }
.elemento--texto { border: 0; background: transparent; }
.elemento--planta { border-radius: 50%; border-style: solid; border-color: rgba(var(--v-theme-success), 0.5); background: rgba(var(--v-theme-success), 0.12); color: rgb(var(--v-theme-success)); }
.elemento__texto { font-size: 0.8rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
</style>
