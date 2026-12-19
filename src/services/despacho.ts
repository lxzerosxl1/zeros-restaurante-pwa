import { supabase } from './supabase'
import type { EstadoEntrega, Pedido } from './pedidos'

/** Despacho de pedidos para llevar (recojo en local y delivery). */
function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

function inicioDeHoy(): string {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

/** Pendientes de entregar + los entregados hoy. */
export async function listarDespacho(negocioId: string): Promise<Pedido[]> {
  const data: Pedido[] = ok(await supabase.from('pedidos').select('*')
    .eq('negocio_id', negocioId).neq('tipo', 'mesa').neq('estado', 'anulado')
    .or(`entrega_estado.neq.entregado,entregado_en.gte.${inicioDeHoy()}`)
    .order('created_at')) ?? []
  return data.map(p => ({ ...p, total: Number(p.total) }))
}

export async function cambiarEntrega(pedidoId: string, estado: EstadoEntrega): Promise<void> {
  ok(await supabase.from('pedidos').update({
    entrega_estado: estado,
    entregado_en: estado === 'entregado' ? new Date().toISOString() : null,
  }).eq('id', pedidoId))
  // Al entregar, los platos listos quedan como entregados
  if (estado === 'entregado') {
    ok(await supabase.from('pedido_items').update({ estado: 'entregado' }).eq('pedido_id', pedidoId).eq('estado', 'listo'))
  }
}
