import { supabase } from './supabase'
import { listarDespacho } from './despacho'
import type { Pedido, PedidoItem } from './pedidos'

/**
 * Datos de la pantalla Pasada (runner): pedidos de mesa abiertos + recojo/delivery pendientes o de hoy,
 * con sus platos (sin anulados ni descartables).
 */
export interface PedidoPasada extends Pedido {
  mesaNumero: string | null
  platos: PedidoItem[]
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function listarPasada(negocioId: string): Promise<PedidoPasada[]> {
  const [mesa, llevar] = await Promise.all([
    supabase.from('pedidos').select('*, mesas(numero)').eq('negocio_id', negocioId).eq('tipo', 'mesa')
      .not('estado', 'in', '(pagado,anulado)').order('created_at'),
    listarDespacho(negocioId),
  ])
  const deMesa: any[] = ok(mesa) ?? []
  const pedidos: PedidoPasada[] = [
    ...deMesa.map(p => ({ ...p, total: Number(p.total), mesaNumero: p.mesas?.numero ?? null, platos: [] })),
    ...llevar.map(p => ({ ...p, mesaNumero: null, platos: [] })),
  ]
  if (!pedidos.length) return []

  const items: PedidoItem[] = ok(await supabase.from('pedido_items').select('*')
    .in('pedido_id', pedidos.map(p => p.id)).neq('estado', 'anulado').eq('es_descartable', false)
    .order('created_at')) ?? []
  const porPedido = new Map<string, PedidoItem[]>()
  for (const i of items) porPedido.set(i.pedido_id, [...(porPedido.get(i.pedido_id) ?? []), i])
  for (const p of pedidos) p.platos = porPedido.get(p.id) ?? []
  return pedidos
}

/** Platos que cocina prepara (sin el ítem "Menú" padre). */
export const platosCocina = (p: PedidoPasada): PedidoItem[] => p.platos.filter(i => !i.es_menu)

export async function cambiarEstadoPlatos(ids: string[], estado: 'listo' | 'entregado'): Promise<void> {
  if (ids.length) ok(await supabase.from('pedido_items').update({ estado }).in('id', ids))
}
