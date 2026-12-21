import { ref } from 'vue'
import { supabase, supabaseConfigurado } from '@/services/supabase'

/**
 * (B) "Despertar" la app al volver después de un rato (pantalla bloqueada, otra pestaña, sin internet):
 * renueva la sesión de Supabase y reconecta el tiempo real ANTES de que el usuario toque algo.
 * El router y useCambiosEnVivo esperan a que termine, así no compiten las peticiones.
 *
 * (2) Mientras la pantalla recarga sus datos tras despertar, `actualizando` = true:
 * la capa "Actualizando…" atenúa el contenido y bloquea los toques (datos posiblemente viejos).
 */
const UMBRAL_MS = 30_000
const MAX_ACTUALIZANDO_MS = 6_000
let ocultoDesde = 0
let promesa: Promise<void> | null = null

export const actualizando = ref(false)
let limite: ReturnType<typeof setTimeout> | undefined

function empezarActualizando() {
  actualizando.value = true
  clearTimeout(limite)
  // Por seguridad: nunca bloquear la pantalla más de 6 s
  limite = setTimeout(terminarActualizando, MAX_ACTUALIZANDO_MS)
}

/** Lo llama la pantalla cuando ya recargó sus datos (ver useCambiosEnVivo). */
export function terminarActualizando() {
  clearTimeout(limite)
  actualizando.value = false
}

export function despertar(): Promise<void> {
  if (!supabaseConfigurado) return Promise.resolve()
  promesa ??= (async () => {
    try {
      await supabase.auth.getSession() // si el token venció, lo renueva aquí
      if (!supabase.realtime.isConnected()) supabase.realtime.connect()
    } catch {
      /* si falla, el indicador de conexión ya lo muestra */
    } finally {
      setTimeout(() => { promesa = null }, 0)
    }
  })()
  return promesa
}

/** Si la app se está despertando, espera a que termine. */
export const esperarDespertar = (): Promise<void> => promesa ?? Promise.resolve()

let instalado = false
export function instalarDespertar() {
  if (instalado || typeof document === 'undefined') return
  instalado = true
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { ocultoDesde = Date.now(); return }
    if (ocultoDesde && Date.now() - ocultoDesde > UMBRAL_MS) {
      empezarActualizando()
      despertar()
      // Pantallas sin datos en vivo no llaman a terminarActualizando: se libera al terminar de despertar
      setTimeout(() => { if (!hayPantallaEnVivo) esperarDespertar().then(terminarActualizando) }, 0)
    }
  })
  window.addEventListener('online', () => { despertar() })
}

/** Cuántas pantallas abiertas usan datos en vivo (useCambiosEnVivo). */
let hayPantallaEnVivo = 0
export function registrarPantallaEnVivo(): () => void {
  hayPantallaEnVivo++
  return () => { hayPantallaEnVivo = Math.max(0, hayPantallaEnVivo - 1) }
}
