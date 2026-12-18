<script setup lang="ts">
/**
 * Estructura común de las páginas de estado (404, 401, mantenimiento, próximamente):
 * título, texto, contenido extra, personaje y un piso curvo con una figura decorativa propia.
 */
defineProps<{ code?: string; title: string; text: string; image: string; shape: 'sphere' | 'hexagon' | 'gem' | 'cube'; color?: string }>()
</script>

<template>
  <div class="z-misc">
    <div class="z-misc__content">
      <h1 v-if="code" class="z-misc__code">{{ code }}</h1>
      <h4 class="text-h4 mb-2">{{ title }}</h4>
      <p class="text-body-1 mb-6">{{ text }}</p>
      <slot />
    </div>
    <img :src="image" alt="" class="z-misc__img">
    <div class="z-misc__actions"><slot name="actions" /></div>
    <!-- Figura decorativa dibujada con SVG propio -->
    <svg class="z-misc__shape" viewBox="0 0 100 100" aria-hidden="true" :style="{ color: `rgb(var(--v-theme-${color ?? 'primary'}))` }">
      <defs>
        <radialGradient id="zMiscShade" cx="35%" cy="30%" r="75%">
          <stop offset="0" stop-color="#fff" stop-opacity=".55" />
          <stop offset="1" stop-color="#000" stop-opacity=".25" />
        </radialGradient>
      </defs>
      <template v-if="shape === 'sphere'">
        <circle cx="50" cy="50" r="40" fill="currentColor" /><circle cx="50" cy="50" r="40" fill="url(#zMiscShade)" />
      </template>
      <template v-else-if="shape === 'hexagon'">
        <polygon points="50,8 88,30 88,72 50,94 12,72 12,30" fill="currentColor" /><polygon points="50,8 88,30 88,72 50,94 12,72 12,30" fill="url(#zMiscShade)" />
      </template>
      <template v-else-if="shape === 'gem'">
        <polygon points="50,6 90,38 74,90 26,90 10,38" fill="currentColor" /><polygon points="50,6 90,38 50,50" fill="#fff" opacity=".25" /><polygon points="26,90 50,50 74,90" fill="#000" opacity=".18" />
      </template>
      <template v-else>
        <polygon points="50,10 88,30 50,50 12,30" fill="currentColor" opacity=".75" /><polygon points="12,30 50,50 50,92 12,72" fill="currentColor" /><polygon points="88,30 50,50 50,92 88,72" fill="currentColor" /><polygon points="88,30 50,50 50,92 88,72" fill="#000" opacity=".2" />
      </template>
    </svg>
    <div class="z-misc__floor" aria-hidden="true" />
  </div>
</template>
