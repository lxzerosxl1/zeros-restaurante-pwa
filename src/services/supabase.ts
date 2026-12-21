import { createClient } from '@supabase/supabase-js'
import { carga } from '@/composables/useCarga'
import { conexion } from '@/composables/useConexion'

/**
 * Cliente único de Supabase. Los datos salen del archivo .env:
 * VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
 */
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** false mientras falte llenar el .env (el login lo avisa en vez de romper la app). */
export const supabaseConfigurado = !!url && !!anonKey

const TIEMPO_MAXIMO_MS = 15_000
const AVISO_LENTO_MS = 5_000

/**
 * fetch con control (A + C):
 * - enciende la barra de carga mientras la petición está en curso;
 * - avisa "conexión lenta" a los 5 s y corta a los 15 s;
 * - reintenta UNA vez solo las lecturas (GET). Las escrituras (pedidos, cobros) nunca se repiten solas,
 *   para no duplicar un pedido o un cobro.
 */
async function fetchControlado(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const metodo = (init.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase()
  const esLectura = metodo === 'GET' || metodo === 'HEAD'
  const fin = carga.iniciar()
  let lenta = false
  const avisoLento = setTimeout(() => { lenta = true; conexion.lentaInicio() }, AVISO_LENTO_MS)

  try {
    for (let intento = 0; ; intento++) {
      const ctrl = new AbortController()
      const externo = init.signal
      if (externo) externo.addEventListener('abort', () => ctrl.abort(externo.reason), { once: true })
      const corte = setTimeout(() => ctrl.abort(), TIEMPO_MAXIMO_MS)
      try {
        const res = await fetch(input, { ...init, signal: ctrl.signal })
        conexion.ok()
        return res
      } catch (e) {
        if (externo?.aborted) throw e
        if (!esLectura || intento >= 1) {
          conexion.fallo()
          throw new TypeError(esLectura
            ? 'No hay respuesta del servidor. Revisa tu conexión.'
            : 'No hay respuesta del servidor. Revisa si se guardó antes de intentarlo de nuevo.')
        }
        await new Promise(r => setTimeout(r, 800))
      } finally {
        clearTimeout(corte)
      }
    }
  } finally {
    clearTimeout(avisoLento)
    if (lenta) conexion.lentaFin()
    fin()
  }
}

export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'sin-configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
  global: { fetch: fetchControlado },
})
