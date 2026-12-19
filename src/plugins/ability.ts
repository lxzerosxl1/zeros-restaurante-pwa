import { createAbility } from '@zeros/ui'

/**
 * Permisos por rol. Úsalos en el menú (`ability` en un ítem), en las rutas (`meta.ability`)
 * y en las páginas: v-if="ability.can({ action: 'read', subject: 'Caja' })".
 * 'manage' = cualquier acción · 'all' = cualquier sujeto.
 *
 * Sujetos: Inicio, Carta, Disponibilidad (marcar agotado), Mesas, Salon (configurar zonas/mesas: solo admin), Pedidos, Despacho (recojo/delivery), Cocina, Caja, Delivery, Gastos, Reportes, Negocio, Usuarios.
 * Ojo: esto solo oculta pantallas. La seguridad real está en las políticas RLS de Supabase.
 */
export type Rol = 'admin' | 'mozo' | 'cocina' | 'caja' | 'cliente'

export const ability = createAbility<Rol>({
  roles: {
    admin: [{ action: 'manage', subject: 'all' }],
    mozo: [
      { action: 'read', subject: 'Inicio' },
      { action: 'read', subject: 'Carta' },
      { action: 'manage', subject: 'Mesas' },
      { action: 'manage', subject: 'Pedidos' },
      { action: 'manage', subject: 'Despacho' },
    ],
    cocina: [
      { action: 'read', subject: 'Inicio' },
      { action: 'read', subject: 'Carta' },
      { action: 'update', subject: 'Disponibilidad' },
      { action: 'manage', subject: 'Cocina' },
    ],
    caja: [
      { action: 'read', subject: 'Inicio' },
      { action: 'read', subject: 'Carta' },
      { action: 'update', subject: 'Disponibilidad' },
      { action: 'read', subject: 'Mesas' },
      { action: 'manage', subject: 'Pedidos' },
      { action: 'manage', subject: 'Caja' },
      { action: 'manage', subject: 'Delivery' },
      { action: 'manage', subject: 'Despacho' },
      { action: 'manage', subject: 'Gastos' },
    ],
    cliente: [
      { action: 'read', subject: 'Inicio' },
      { action: 'read', subject: 'Carta' },
    ],
  },
  initial: 'cliente',
  storageKey: 'rj-rol',
})

export const roleLabel: Record<Rol, string> = {
  admin: 'Administrador',
  mozo: 'Mozo',
  cocina: 'Cocina',
  caja: 'Caja',
  cliente: 'Cliente',
}
