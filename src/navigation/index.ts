import type { ZNavItem } from '@zeros/ui'

/**
 * Menú de la app (lateral u horizontal, según el Theme Customizer).
 * Ítems: { heading }, { title, icon, to }, { title, icon, children: [...] },
 * y opcionalmente badge, href (externo), disabled y ability (permiso).
 * Íconos: nombres de Lucide en kebab-case (https://lucide.dev/icons).
 */
export const navItems: ZNavItem[] = [
  { title: 'Inicio', icon: 'house', to: '/' },
  // { heading: 'Módulos', icon: 'layout-grid' },
  // { title: 'Clientes', icon: 'users', to: '/clientes' },
]
