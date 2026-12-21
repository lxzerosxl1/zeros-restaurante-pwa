<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { filterNavItems, type ZUserMenuItem } from '@zeros/ui'
import { navItems } from './navigation'
import { ability, roleLabel } from './plugins/ability'
import { useSession } from './composables/useSession'
import PwaUpdate from './components/PwaUpdate.vue'
import BarraCarga from './components/BarraCarga.vue'
import IndicadorConexion from './components/IndicadorConexion.vue'
import CapaActualizando from './components/CapaActualizando.vue'
import { precargarPaginas } from './router/precarga'

const route = useRoute()
const router = useRouter()
const { user, rol, membresias, negocioActual, isLoggedIn, logout, setNegocio } = useSession()

// (D) Con sesión, precarga en segundo plano las pantallas del rol
watch([isLoggedIn, rol], ([dentro, r]) => { if (dentro) precargarPaginas(r) }, { immediate: true })

/** Páginas con meta.layout = 'blank' (login, 404…) se muestran sin menú ni barra. */
const blank = computed(() => route.meta.layout === 'blank')

// El rol en el negocio actual define qué se ve en el menú
watch(rol, r => ability.setRole(r), { immediate: true })
const menu = computed(() => filterNavItems(navItems, ability.can))

const userItems: (ZUserMenuItem | 'divider')[] = [
  { title: 'Inicio', icon: 'house', to: '/' },
]

function cambiarNegocio(id: string) {
  setNegocio(id)
  router.push('/')
}

async function onLogout() {
  await logout()
  router.push('/login')
}
</script>

<template>
  <VApp v-if="blank" class="z-layout-blank"><BarraCarga /><IndicadorConexion /><CapaActualizando /><RouterView /><PwaUpdate /></VApp>
  <ZLayout v-else :nav-items="menu" title="Restaurante José">
    <template #navbar-start><ZNavSearch :items="menu" /></template>
    <template #navbar-end>
      <!-- Negocio actual: siempre visible; si tiene varios, permite cambiar -->
      <VMenu v-if="negocioActual" :disabled="membresias.length < 2">
        <template #activator="{ props }">
          <VBtn
            v-bind="props" variant="tonal" color="primary" size="small" prepend-icon="store" class="text-none"
            :append-icon="membresias.length > 1 ? 'chevron-down' : undefined"
          >
            <span class="d-none d-sm-inline">{{ negocioActual.negocio }}</span>
          </VBtn>
        </template>
        <VList density="compact">
          <VListItem
            v-for="m in membresias" :key="m.negocioId" :title="m.negocio" :subtitle="roleLabel[m.rol]"
            :active="m.negocioId === negocioActual?.negocioId" @click="cambiarNegocio(m.negocioId)"
          />
        </VList>
      </VMenu>
      <VChip v-else-if="user" color="warning" size="small" label prepend-icon="triangle-exclamation-point">Sin negocio</VChip>
      <ZThemeSwitcher />
      <ZUserMenu :name="user?.name ?? ''" :role="roleLabel[rol]" :items="userItems" @logout="onLogout" />
    </template>
    <BarraCarga />
    <IndicadorConexion />
    <CapaActualizando />
    <RouterView v-slot="{ Component, route: r }">
      <Transition :name="r.meta.transicion ?? 'ruta-ninguna'" mode="out-in">
        <div :key="r.path"><component :is="Component" /></div>
      </Transition>
    </RouterView>
    <PwaUpdate />
  </ZLayout>
</template>

<style>
/* Evita la barra horizontal mientras una pantalla entra/sale */
.z-layout__main { overflow-x: clip; }

.ruta-adelante-enter-active, .ruta-adelante-leave-active,
.ruta-atras-enter-active, .ruta-atras-leave-active {
  transition: transform 0.22s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.22s ease;
}
.ruta-adelante-enter-from { transform: translateX(48px); opacity: 0; }
.ruta-adelante-leave-to   { transform: translateX(-48px); opacity: 0; }
.ruta-atras-enter-from    { transform: translateX(-48px); opacity: 0; }
.ruta-atras-leave-to      { transform: translateX(48px); opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .ruta-adelante-enter-active, .ruta-adelante-leave-active,
  .ruta-atras-enter-active, .ruta-atras-leave-active { transition: none; }
}
</style>
