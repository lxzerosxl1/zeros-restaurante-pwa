import { onBeforeUnmount, watch, type Ref } from 'vue'
import type { RealtimeChannel } from '@supabase/supabase-js'
import { supabase } from '@/services/supabase'

/**
 * Escucha cambios en tiempo real (Supabase Realtime) de las tablas indicadas del negocio
 * y llama a `alCambiar` (agrupando ráfagas). También recarga al volver a la app
 * (el celular corta el socket cuando la pantalla se apaga).
 */
export function useCambiosEnVivo(negocioId: Ref<string>, tablas: string[], alCambiar: () => void) {
  let canal: RealtimeChannel | null = null
  let timer: ReturnType<typeof setTimeout> | undefined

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
    canal.subscribe()
  }

  const alVolver = () => { if (document.visibilityState === 'visible') disparar() }

  watch(negocioId, conectar, { immediate: true })
  document.addEventListener('visibilitychange', alVolver)

  onBeforeUnmount(() => {
    clearTimeout(timer)
    document.removeEventListener('visibilitychange', alVolver)
    desconectar()
  })
}
