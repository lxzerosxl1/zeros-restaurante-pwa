import { createAbility } from '@zeros/ui'

/**
 * Permisos por rol. Úsalos en el menú (`ability` en un ítem), en las rutas (`meta.ability`)
 * y en las páginas: v-if="ability.can({ action: 'read', subject: 'Reportes' })".
 * 'manage' = cualquier acción · 'all' = cualquier sujeto.
 */
export const ability = createAbility({
  roles: {
    admin: [{ action: 'manage', subject: 'all' }],
    user: [{ action: 'read', subject: 'Common' }],
  },
  initial: 'user',
  storageKey: 'app-role',
})

export const roleLabel: Record<string, string> = { admin: 'Administrador', user: 'Usuario' }
