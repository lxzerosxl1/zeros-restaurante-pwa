import { supabase } from './supabase'

/** Cola de cocina: cada plato por separado, el más antiguo primero (docs/NEGOCIO.md §4). */
export interface PlatoCocina {
  id: string
  nombre: string
  cantidad: number
  nota: string | null
  enviado_en: string | null
  created_at: string
  esDeMenu: boolean
  pedidoNumero: number
  tipo: 'mesa' | 'para_llevar' | 'delivery'
  destino: string // "Mesa 5" · "Llevar: Juan"
  imagen_url: string | null
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function listarCola(negocioId: string): Promise<PlatoCocina[]> {
  const data: any[] = ok(await supabase.from('pedido_items')
    .select('id, nombre, cantidad, nota, enviado_en, created_at, item_padre_id, productos(imagen_url), pedidos(numero, tipo, cliente_nombre, mesas(numero))')
    .eq('negocio_id', negocioId)
    .in('estado', ['enviado', 'preparando'])
    .eq('es_menu', false).eq('es_descartable', false)
    .order('enviado_en', { ascending: true })
    .order('created_at', { ascending: true })) ?? []

  return data.map(i => {
    const p = i.pedidos ?? {}
    const destino = p.tipo === 'mesa'
      ? `Mesa ${p.mesas?.numero ?? '?'}`
      : `${p.tipo === 'delivery' ? 'Delivery' : 'Recojo'}${p.cliente_nombre ? `: ${p.cliente_nombre}` : ''}`
    return {
      id: i.id, nombre: i.nombre, cantidad: i.cantidad, nota: i.nota,
      enviado_en: i.enviado_en, created_at: i.created_at, esDeMenu: !!i.item_padre_id,
      pedidoNumero: p.numero ?? 0, tipo: p.tipo ?? 'mesa', destino,
      imagen_url: i.productos?.imagen_url ?? null,
    }
  })
}

export async function marcarListo(id: string): Promise<void> {
  ok(await supabase.from('pedido_items').update({ estado: 'listo' }).eq('id', id))
}

/** Por si tocaron el plato equivocado. */
export async function deshacerListo(id: string): Promise<void> {
  ok(await supabase.from('pedido_items').update({ estado: 'enviado' }).eq('id', id))
}
