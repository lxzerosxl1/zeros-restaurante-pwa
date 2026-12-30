import { supabase } from './supabase'

/** Pedidos e ítems. Crear/agregar siempre por la función SQL enviar_pedido (precios desde la base). */
export type TipoPedido = 'mesa' | 'para_llevar' | 'delivery'
export type EstadoPedido = 'abierto' | 'en_cocina' | 'listo' | 'entregado' | 'pagado' | 'anulado'
export type EstadoEntrega = 'preparando' | 'listo' | 'en_camino' | 'entregado'
export type EstadoItem = 'pendiente' | 'enviado' | 'preparando' | 'listo' | 'entregado' | 'anulado'

export interface Pedido {
  id: string
  negocio_id: string
  numero: number
  tipo: TipoPedido
  estado: EstadoPedido
  mesa_id: string | null
  mozo_id: string | null
  cliente_nombre: string | null
  direccion_entrega: string | null
  telefono_contacto: string | null
  referencia_entrega: string | null
  /** Solo para llevar: preparando → listo → en_camino (delivery) → entregado. */
  entrega_estado: EstadoEntrega | null
  entregado_en: string | null
  total: number
  created_at: string
}

export interface PedidoItem {
  id: string
  pedido_id: string
  producto_id: string | null
  nombre: string
  precio_unitario: number
  cantidad: number
  nota: string | null
  estado: EstadoItem
  item_padre_id: string | null
  es_menu: boolean
  es_descartable: boolean
  created_at: string
  /** Última vez que cambió (p. ej. cuando cocina lo marcó listo). */
  updated_at: string
}

/** Lo que el celular manda: solo ids, cantidades y notas (nunca precios). */
export type ItemEnvio =
  | { producto_id: string; cantidad: number; nota?: string }
  | { entrada_id: string; segundo_id: string; cantidad: number; nota_entrada?: string; nota_segundo?: string }

export const estadoItem: Record<EstadoItem, { texto: string; color: string; icono: string }> = {
  pendiente: { texto: 'Pendiente', color: 'secondary', icono: 'clock' },
  enviado: { texto: 'En cocina', color: 'warning', icono: 'chef-hat' },
  preparando: { texto: 'Preparando', color: 'warning', icono: 'flame' },
  listo: { texto: 'Listo', color: 'success', icono: 'bell-ring' },
  entregado: { texto: 'Entregado', color: 'secondary', icono: 'check' },
  anulado: { texto: 'Anulado', color: 'error', icono: 'x' },
}

const CERRADOS = '(pagado,anulado)'

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
const aPedido = (p: Pedido): Pedido => ({ ...p, total: Number(p.total) })

export async function listarPedidosAbiertos(negocioId: string): Promise<Pedido[]> {
  const data: Pedido[] = ok(await supabase.from('pedidos').select('*')
    .eq('negocio_id', negocioId).not('estado', 'in', CERRADOS).order('created_at')) ?? []
  return data.map(aPedido)
}

export async function obtenerPedido(id: string): Promise<Pedido | null> {
  const data = ok(await supabase.from('pedidos').select('*').eq('id', id).maybeSingle())
  return data ? aPedido(data) : null
}

export async function pedidoAbiertoDeMesa(mesaId: string): Promise<Pedido | null> {
  const data = ok(await supabase.from('pedidos').select('*')
    .eq('mesa_id', mesaId).not('estado', 'in', CERRADOS)
    .order('created_at', { ascending: false }).limit(1).maybeSingle())
  return data ? aPedido(data) : null
}

export async function listarItems(pedidoId: string): Promise<PedidoItem[]> {
  const data: PedidoItem[] = ok(await supabase.from('pedido_items').select('*')
    .eq('pedido_id', pedidoId).order('created_at')) ?? []
  return data.map(i => ({ ...i, precio_unitario: Number(i.precio_unitario) }))
}

/** Cuántos platos listos (por recoger) tiene cada pedido abierto. */
export async function contarListos(negocioId: string): Promise<Record<string, number>> {
  const data: { pedido_id: string }[] = ok(await supabase.from('pedido_items').select('pedido_id')
    .eq('negocio_id', negocioId).eq('estado', 'listo').eq('es_menu', false).eq('es_descartable', false)) ?? []
  const r: Record<string, number> = {}
  for (const i of data) r[i.pedido_id] = (r[i.pedido_id] ?? 0) + 1
  return r
}

export async function enviarPedido(args: {
  negocioId: string
  pedidoId: string | null
  tipo: TipoPedido
  mesaId: string | null
  clienteNombre: string | null
  items: ItemEnvio[]
}): Promise<string> {
  return ok(await supabase.rpc('enviar_pedido', {
    p_negocio: args.negocioId,
    p_pedido: args.pedidoId,
    p_tipo: args.tipo,
    p_mesa: args.mesaId,
    p_cliente_nombre: args.clienteNombre,
    p_items: args.items,
  })) as string
}

/** Etiqueta corta del tipo de pedido. */
export const nombreTipo: Record<TipoPedido, string> = { mesa: 'Mesa', para_llevar: 'Recojo en local', delivery: 'Delivery' }

/** Datos de entrega del delivery (se guardan después de crear el pedido). */
export async function guardarEntrega(pedidoId: string, d: { direccion: string; telefono: string; referencia: string }): Promise<void> {
  ok(await supabase.from('pedidos').update({
    direccion_entrega: d.direccion.trim() || null,
    telefono_contacto: d.telefono.trim() || null,
    referencia_entrega: d.referencia.trim() || null,
  }).eq('id', pedidoId))
}

/** El mozo recogió el plato listo y lo llevó. */
export async function marcarEntregado(itemId: string): Promise<void> {
  ok(await supabase.from('pedido_items').update({ estado: 'entregado' }).eq('id', itemId))
}

/** El cliente se cambió de sitio: el pedido pasa a otra mesa libre (0020). La anterior queda libre. */
export async function cambiarMesa(pedidoId: string, mesaId: string): Promise<void> {
  ok(await supabase.rpc('cambiar_mesa', { p_pedido: pedidoId, p_mesa: mesaId }))
}
