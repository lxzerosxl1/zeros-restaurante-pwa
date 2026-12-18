<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { filterNavItems, type ZUserMenuItem } from '@zeros/ui'
import { navItems } from './navigation'
import { ability, roleLabel } from './plugins/ability'
import { useSession } from './composables/useSession'
import PwaUpdate from './components/PwaUpdate.vue'

const route = useRoute()
const router = useRouter()
const { user, logout } = useSession()

/** Páginas con meta.layout = 'blank' (login, 404…) se muestran sin menú ni barra. */
const blank = computed(() => route.meta.layout === 'blank')

// El rol del usuario define qué se ve en el menú
watch(user, u => ability.setRole(u?.role ?? 'user'), { immediate: true })
const menu = computed(() => filterNavItems(navItems, ability.can))

const userItems: (ZUserMenuItem | 'divider')[] = [
  { title: 'Inicio', icon: 'house', to: '/' },
]

function onLogout() {
  logout()
  router.push('/login')
}
</script>

<template>
  <VApp v-if="blank" class="z-layout-blank"><RouterView /><PwaUpdate /></VApp>
  <ZLayout v-else :nav-items="menu" title="Zeros">
    <template #navbar-start><ZNavSearch :items="menu" /></template>
    <template #navbar-end>
      <ZThemeSwitcher />
      <ZUserMenu :name="user?.name ?? ''" :role="roleLabel[ability.role.value]" :items="userItems" @logout="onLogout" />
    </template>
    <RouterView />
    <PwaUpdate />
  </ZLayout>
</template>
