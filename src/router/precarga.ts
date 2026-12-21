import type { Rol } from '@/plugins/ability'

/**
 * (D) Precarga las pantallas que cada rol usa, en segundo plano y cuando el equipo está libre,
 * para que cambiar de página sea instantáneo. Usa las mismas rutas de import() que el router.
 */
const paginas = {
  dashboard: () => import('@/pages/DashboardPage.vue'),
  reporteVentas: () => import('@/pages/ReporteVentasPage.vue'),
  reporteGastos: () => import('@/pages/ReporteGastosPage.vue'),
  mesas: () => import('@/pages/MesasPage.vue'),
  pedido: () => import('@/pages/PedidoPage.vue'),
  despacho: () => import('@/pages/DespachoPage.vue'),
  cocina: () => import('@/pages/CocinaPage.vue'),
  caja: () => import('@/pages/CajaPage.vue'),
  gastos: () => import('@/pages/GastosPage.vue'),
  carta: () => import('@/pages/CartaPage.vue'),
  salon: () => import('@/pages/SalonPage.vue'),
  negocio: () => import('@/pages/NegocioPage.vue'),
  pasada: () => import('@/pages/PasadaPage.vue'),
}
type Pagina = keyof typeof paginas

const porRol: Record<Rol, Pagina[]> = {
  admin: ['dashboard', 'mesas', 'pedido', 'caja', 'carta', 'gastos', 'despacho', 'reporteVentas', 'reporteGastos', 'cocina', 'salon', 'negocio', 'pasada'],
  mozo: ['mesas', 'pedido', 'despacho', 'carta'],
  cocina: ['cocina', 'carta'],
  caja: ['mesas', 'pedido', 'caja', 'despacho', 'gastos', 'carta'],
  despacho: ['pasada'],
  cliente: ['carta'],
}

const hechas = new Set<Pagina>()

export function precargarPaginas(rol: Rol) {
  const pendientes = porRol[rol].filter(p => !hechas.has(p))
  if (!pendientes.length) return
  const tarea = () => {
    for (const p of pendientes) {
      hechas.add(p)
      paginas[p]().catch(() => hechas.delete(p)) // si falla, se intentará otra vez luego
    }
  }
  if ('requestIdleCallback' in window) window.requestIdleCallback(tarea, { timeout: 4000 })
  else setTimeout(tarea, 1500)
}
