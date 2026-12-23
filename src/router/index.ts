import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import type { ZAbilityRule } from '@zeros/ui'
import { ability } from '@/plugins/ability'
import { useSession } from '@/composables/useSession'
import { carga } from '@/composables/useCarga'
import { esperarDespertar } from '@/composables/useDespertar'

/**
 * Rutas de la app.
 * meta.layout: 'blank' = página sin menú (login, 404…). Sin valor = panel con menú.
 * meta.public: se puede ver sin iniciar sesión.
 * meta.ability: permiso necesario (si no lo tiene, va a la página 401).
 */
const routes: RouteRecordRaw[] = [
  { path: '/', component: () => import('@/pages/HomePage.vue'), meta: { title: 'Inicio' } },
  { path: '/dashboard', component: () => import('@/pages/DashboardPage.vue'), meta: { title: 'Dashboard', ability: { action: 'read', subject: 'Reportes' } } },
  { path: '/reportes', redirect: '/reportes/ventas' },
  { path: '/reportes/ventas', component: () => import('@/pages/ReporteVentasPage.vue'), meta: { title: 'Reporte de ventas', ability: { action: 'read', subject: 'Reportes' } } },
  { path: '/reportes/gastos', component: () => import('@/pages/ReporteGastosPage.vue'), meta: { title: 'Reporte de gastos', ability: { action: 'read', subject: 'Reportes' } } },
  { path: '/mesas', component: () => import('@/pages/MesasPage.vue'), meta: { title: 'Mesas', nivel: 1, ability: { action: 'read', subject: 'Mesas' } } },
  { path: '/pedido', component: () => import('@/pages/PedidoPage.vue'), meta: { title: 'Pedido', nivel: 2, ability: { action: 'manage', subject: 'Pedidos' } } },
  { path: '/pasada', component: () => import('@/pages/PasadaPage.vue'), meta: { title: 'Pasada', layout: 'blank', ability: { action: 'manage', subject: 'Pasada' } } },
  { path: '/despacho', component: () => import('@/pages/DespachoPage.vue'), meta: { title: 'Despacho', ability: { action: 'manage', subject: 'Despacho' } } },
  { path: '/cocina', component: () => import('@/pages/CocinaPage.vue'), meta: { title: 'Cocina', ability: { action: 'manage', subject: 'Cocina' } } },
  { path: '/caja', component: () => import('@/pages/CajaPage.vue'), meta: { title: 'Caja', ability: { action: 'manage', subject: 'Caja' } } },
  { path: '/gastos', component: () => import('@/pages/GastosPage.vue'), meta: { title: 'Gastos', ability: { action: 'manage', subject: 'Gastos' } } },
  { path: '/carta', component: () => import('@/pages/CartaPage.vue'), meta: { title: 'Carta', ability: { action: 'read', subject: 'Carta' } } },
  { path: '/negocio', component: () => import('@/pages/NegocioPage.vue'), meta: { title: 'Negocio y usuarios', ability: { action: 'manage', subject: 'Negocio' } } },
  { path: '/salon', component: () => import('@/pages/SalonPage.vue'), meta: { title: 'Salón', ability: { action: 'manage', subject: 'Salon' } } },
  // Carta pública (QR): sin sesión ni menú del personal
  { path: '/carta/:negocio', component: () => import('@/pages/CartaPublicaPage.vue'), meta: { title: 'Carta', layout: 'blank', public: true } },
  { path: '/carta/:negocio/m/:token', component: () => import('@/pages/CartaPublicaPage.vue'), meta: { title: 'Carta', layout: 'blank', public: true } },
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

// (A) Barra de carga durante cada navegación (incluye descargar la página la primera vez)
let finNavegacion: (() => void) | null = null
router.beforeEach(() => {
  finNavegacion?.()
  finNavegacion = carga.iniciar()
})

router.beforeEach(async to => {
  const { isLoggedIn, rol, init } = useSession()
  await init() // espera a leer la sesión guardada de Supabase
  await esperarDespertar() // (B) si la app vuelve de estar inactiva, primero renueva la sesión
  ability.setRole(rol.value)
  if (!to.meta.public && !isLoggedIn.value) return { path: '/login', query: { redirect: to.fullPath } }
  if (to.path === '/login' && isLoggedIn.value) return '/'
  // Cada rol arranca en su pantalla de trabajo
  if (to.path === '/' && isLoggedIn.value) {
    const inicio: Partial<Record<string, string>> = { admin: '/dashboard', mozo: '/mesas', cocina: '/cocina', caja: '/mesas', despacho: '/pasada' }
    if (inicio[rol.value]) return inicio[rol.value]
  }
  const rule = to.meta.ability
  if (rule && !ability.can(rule)) return { path: '/no-autorizado', replace: true }
})

/**
 * Animación entre pantallas con meta.nivel (p. ej. Mesas = 1 → Pedido = 2):
 * subir de nivel entra desde la derecha; bajar, desde la izquierda.
 */
router.beforeEach((to, from) => {
  const a = from.meta.nivel
  const b = to.meta.nivel
  to.meta.transicion = a && b && a !== b ? (b > a ? 'ruta-adelante' : 'ruta-atras') : undefined
})

// (C) Si tras publicar una versión nueva falta el archivo de una página, recarga esa ruta
router.onError((err, to) => {
  finNavegacion?.()
  if (/dynamically imported module|Importing a module script failed|Failed to fetch/i.test(String(err?.message))) {
    window.location.assign(to.fullPath)
  }
})

router.afterEach(to => {
  finNavegacion?.()
  finNavegacion = null
  document.title = to.meta.title ? `${to.meta.title} · Restaurante José` : 'Restaurante José'
})

export default router

declare module 'vue-router' {
  interface RouteMeta {
    title?: string
    layout?: 'blank'
    public?: boolean
    ability?: ZAbilityRule
    /** Profundidad de la pantalla para la animación de entrada/salida. */
    nivel?: number
    /** La calcula el router: 'ruta-adelante' | 'ruta-atras'. */
    transicion?: string
  }
}
