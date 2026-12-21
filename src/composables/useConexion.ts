import { computed, reactive, readonly } from 'vue'

/**
 * (C) Estado de la conexión: internet del equipo, peticiones lentas o fallidas y tiempo real.
 * Lo alimentan el fetch de Supabase (services/supabase.ts) y useCambiosEnVivo.
 */
const estado = reactive({
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
  lentas: 0,
  fallo: false,
  tiempoReal: true,
  restablecida: false,
})

let hubo = false
function revisar() {
  const problema = !estado.online || estado.fallo || estado.lentas > 0 || !estado.tiempoReal
  if (problema) hubo = true
  else if (hubo) {
    hubo = false
    estado.restablecida = true
    setTimeout(() => { estado.restablecida = false }, 2500)
  }
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { estado.online = true; estado.fallo = false; revisar() })
  window.addEventListener('offline', () => { estado.online = false; revisar() })
}

export const conexion = {
  lentaInicio() { estado.lentas++; revisar() },
  lentaFin() { estado.lentas = Math.max(0, estado.lentas - 1); revisar() },
  ok() { if (estado.fallo) { estado.fallo = false; revisar() } },
  fallo() { estado.fallo = true; revisar() },
  tiempoReal(ok: boolean) { if (estado.tiempoReal !== ok) { estado.tiempoReal = ok; revisar() } },
}

export interface AvisoConexion { color: string; icono: string; texto: string }

export function useConexion() {
  const aviso = computed<AvisoConexion | null>(() => {
    if (!estado.online) return { color: 'error', icono: 'wifi-off', texto: 'Sin internet. Los cambios no se guardan hasta que vuelva la conexión.' }
    if (estado.fallo) return { color: 'error', icono: 'cloud-off', texto: 'No se pudo conectar con el servidor. Intenta de nuevo en un momento.' }
    if (estado.lentas > 0) return { color: 'warning', icono: 'loader-circle', texto: 'Conexión lenta… esperando respuesta.' }
    if (!estado.tiempoReal) return { color: 'info', icono: 'radio', texto: 'Reconectando actualizaciones en vivo…' }
    if (estado.restablecida) return { color: 'success', icono: 'wifi', texto: 'Conexión restablecida' }
    return null
  })
  return { estado: readonly(estado), aviso }
}
