import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import type { ZAbilityRule } from '@zeros/ui'
import { ability } from '@/plugins/ability'
import { useSession } from '@/composables/useSession'

/**
 * Rutas de la app.
 * meta.layout: 'blank' = página sin menú (login, 404…). Sin valor = panel con menú.
 * meta.public: se puede ver sin iniciar sesión.
 * meta.ability: permiso necesario (si no lo tiene, va a la página 401).
 */
const routes: RouteRecordRaw[] = [
  { path: '/', component: () => import('@/pages/HomePage.vue'), meta: { title: 'Inicio' } },
  { path: '/login', component: () => import('@/pages/LoginPage.vue'), meta: { title: 'Iniciar sesión', layout: 'blank', public: true } },
  { path: '/no-autorizado', component: () => import('@/pages/misc/NotAuthorizedPage.vue'), meta: { title: 'Sin autorización', layout: 'blank' } },
  // Siempre al final: cualquier dirección que no exista muestra la 404
  { path: '/:pathMatch(.*)*', name: 'not-found', component: () => import('@/pages/misc/NotFoundPage.vue'), meta: { title: 'Página no encontrada', layout: 'blank', public: true } },
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: (_to, _from, saved) => saved ?? { top: 0 },
})

router.beforeEach(to => {
  const { isLoggedIn } = useSession()
  if (!to.meta.public && !isLoggedIn.value) return { path: '/login', query: { redirect: to.fullPath } }
  if (to.path === '/login' && isLoggedIn.value) return '/'
  const rule = to.meta.ability
  if (rule && !ability.can(rule)) return { path: '/no-autorizado', replace: true }
})

router.afterEach(to => {
  document.title = to.meta.title ? `${to.meta.title} · Zeros Starter` : 'Zeros Starter'
})

export default router

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    layout?: 'blank'
    public?: boolean
    ability?: ZAbilityRule
  }
}
