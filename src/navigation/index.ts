import type { ZNavItem } from '@zeros/ui'

/**
 * Menú de la app (lateral u horizontal, según el Theme Customizer).
 * Ítems: { heading }, { title, icon, to }, { title, icon, children: [...] },
 * y opcionalmente badge, href (externo), disabled y ability (permiso).
 * Íconos: nombres de Lucide en kebab-case (https://lucide.dev/icons).
 */
export const navItems: ZNavItem[] = [
  { title: 'Dashboard', icon: 'chart-column', to: '/dashboard', ability: { action: 'read', subject: 'Reportes' } },
  { heading: 'Restaurante', icon: 'utensils' },
  { title: 'Mesas', icon: 'layout-grid', to: '/mesas', ability: { action: 'read', subject: 'Mesas' } },
  { title: 'Despacho', icon: 'motorbike', to: '/despacho', ability: { action: 'manage', subject: 'Despacho' } },
  { title: 'Cocina', icon: 'chef-hat', to: '/cocina', ability: { action: 'manage', subject: 'Cocina' } },
  { title: 'Caja', icon: 'wallet', to: '/caja', ability: { action: 'manage', subject: 'Caja' } },
  { title: 'Gastos', icon: 'trending-down', to: '/gastos', ability: { action: 'manage', subject: 'Gastos' } },
  { title: 'Carta', icon: 'book-open', to: '/carta', ability: { action: 'read', subject: 'Carta' } },
  { heading: 'Configuración', icon: 'settings' },
  { title: 'Negocio y usuarios', icon: 'store', to: '/negocio', ability: { action: 'manage', subject: 'Negocio' } },
  { title: 'Salón y mesas', icon: 'armchair', to: '/salon', ability: { action: 'manage', subject: 'Salon' } },
]
