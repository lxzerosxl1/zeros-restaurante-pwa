import { onBeforeUnmount, watch, type Ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'
import { conexion } from './useConexion'
import { actualizando, esperarDespertar, registrarPantallaEnVivo, terminarActualizando } from './useDespertar'

/**
 * Escucha cambios en tiempo real (Supabase Realtime) de las tablas indicadas del negocio
 * y llama a `alCambiar` (agrupando ráfagas). Al volver a la app tras inactividad, espera a que
 * se renueve la sesión, recarga UNA vez y libera la capa "Actualizando…".
 */
export function useCambiosEnVivo(negocioId: Ref<string>, tablas: string[], alCambiar: () => void | Promise<void>) {
  let canal: RealtimeChannel | null = null
  let timer: ReturnType<typeof setTimeout> | undefined
  const desregistrar = registrarPantallaEnVivo()

  const disparar = () => {
    clearTimeout(timer)
    timer = setTimeout(alCambiar, 300)
  }

  function desconectar() {
    if (canal) supabase.removeChannel(canal)
    canal = null
  }

  function conectar(id: string) {
    desconectar()
    if (!id) return
    canal = supabase.channel(`vivo:${tablas.join(',')}:${id}:${Math.random().toString(36).slice(2, 8)}`)
    for (const table of tablas) {
      canal.on('postgres_changes', { event: '*', schema: 'public', table, filter: `negocio_id=eq.${id}` }, disparar)
    }
    canal.subscribe(status => {
      // (C) Indicador "Reconectando…" si el canal en vivo se cae; vuelve a normal al resuscribirse
      if (status === 'SUBSCRIBED') conexion.tiempoReal(true)
      else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') conexion.tiempoReal(false)
    })
  }

  /** (B + 2) Tras despertar: recarga ya (sin esperar los 300 ms) y libera la capa "Actualizando…". */
  async function recargarTrasVolver() {
    await esperarDespertar()
    clearTimeout(timer)
    try { await alCambiar() } finally { if (actualizando.value) terminarActualizando() }
  }

  const alVolver = () => { if (document.visibilityState === 'visible') recargarTrasVolver() }
  const alReconectar = () => { recargarTrasVolver() }

  watch(negocioId, conectar, { immediate: true })
  document.addEventListener('visibilitychange', alVolver)
  window.addEventListener('online', alReconectar)

  onBeforeUnmount(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', alVolver)
    window.removeEventListener('online', alReconectar)
    desregistrar()
    desconectar()
  })
}
