<script setup lang="ts">
/**
 * (1) Esqueleto de carga: siluetas grises con el mismo acomodo que la pantalla real.
 * Solo se usa en la PRIMERA carga de una pantalla (cuando aún no hay nada que mostrar).
 */
withDefaults(defineProps<{
  cantidad?: number
  /** Columnas por tamaño de pantalla (igual que VCol). */
  cols?: number | string
  sm?: number | string
  md?: number | string
  lg?: number | string
  alto?: number
  /** 'tarjeta' = card con bloques · 'lista' = filas con avatar · 'grafico' = card con título y área. */
  tipo?: 'tarjeta' | 'lista' | 'grafico'
}>(), { cantidad: 8, cols: 6, sm: 4, md: 3, alto: 120, tipo: 'tarjeta' })
</script>

<template>
  <VSkeletonLoader v-if="tipo === 'lista'" :type="`list-item-avatar-two-line@${cantidad}`" class="bg-transparent" aria-label="Cargando" />
  <VRow v-else density="compact" aria-busy="true" aria-label="Cargando">
    <VCol v-for="n in cantidad" :key="n" :cols="cols" :sm="sm" :md="md" :lg="lg">
      <VSkeletonLoader
        :type="tipo === 'grafico' ? 'heading, image' : 'avatar, heading, text'"
        :height="alto" class="esqueleto rounded-lg"
      />
    </VCol>
  </VRow>
</template>

<style scoped>
.esqueleto { border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); }
.esqueleto :deep(.v-skeleton-loader__avatar) { margin-inline: auto; }
</style>
