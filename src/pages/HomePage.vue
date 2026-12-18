<script setup lang="ts">
import { useSession } from '@/composables/useSession'

/** Página de inicio. Reemplázala por el dashboard de tu proyecto. */
const { user } = useSession()

const steps = [
  { icon: 'file-plus', title: 'Crea una página', text: 'Agrega un archivo .vue en src/pages, por ejemplo ClientesPage.vue.' },
  { icon: 'route', title: 'Agrega la ruta', text: "Regístrala en src/router/index.ts: { path: '/clientes', component: … }." },
  { icon: 'panel-left', title: 'Ponla en el menú', text: "Añade { title: 'Clientes', icon: 'users', to: '/clientes' } en src/navigation." },
]
</script>

<template>
  <VRow>
    <VCol cols="12">
      <VCard>
        <VCardText class="pa-8">
          <h4 class="text-h4 mb-2">¡Hola, {{ user?.name }}! 👋</h4>
          <p class="text-body-1 mb-0">Tu proyecto con Zeros está listo. Empieza a construir en <code>src/pages</code>. Prueba el botón de engranaje de la derecha para cambiar colores, modo y layout.</p>
        </VCardText>
      </VCard>
    </VCol>
    <VCol v-for="(s, i) in steps" :key="s.title" cols="12" md="4">
      <VCard class="h-100">
        <VCardText>
          <VAvatar rounded color="primary" variant="tonal" size="42" class="mb-3"><VIcon :icon="s.icon" /></VAvatar>
          <h6 class="text-h6 mb-1">{{ i + 1 }}. {{ s.title }}</h6>
          <p class="text-body-2 mb-0">{{ s.text }}</p>
        </VCardText>
      </VCard>
    </VCol>
  </VRow>
</template>
