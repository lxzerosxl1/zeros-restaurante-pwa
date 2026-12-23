import type { EstadoEntrega, TipoPedido } from '@/services/pedidos'

/**
 * Identidad visual común de pedidos (docs/NEGOCIO.md §16). Mismos colores que la franja de Cocina:
 *   Mesa = primario (armchair) · Recojo = secundario (store) · Delivery = info (motorbike)
 */
export interface Estilo { texto: string; icono: string; color: string }

export const estiloTipo: Record<TipoPedido, Estilo & { corto: string }> = {
  mesa: { texto: 'Mesa', corto: 'Mesa', icono: 'armchair', color: 'primary' },
  para_llevar: { texto: 'Recojo en local', corto: 'Recojo', icono: 'store', color: 'secondary' },
  delivery: { texto: 'Delivery', corto: 'Delivery', icono: 'motorbike', color: 'info' },
}

/** Etiqueta grande del pedido: "MESA 5", "RECOJO", "DELIVERY". */
export const etiquetaPedido = (p: { tipo: TipoPedido; mesaNumero?: string | null }): string =>
  p.tipo === 'mesa' ? `Mesa ${p.mesaNumero ?? '?'}` : estiloTipo[p.tipo].texto

export interface EstadoVisual extends Estilo {
  /** Requiere atención de caja ahora (pidió la cuenta / ya se entregó y falta cobrar). */
  urgente: boolean
}

const entrega: Record<EstadoEntrega, EstadoVisual> = {
  preparando: { texto: 'En cocina', icono: 'chef-hat', color: 'secondary', urgente: false },
  listo: { texto: 'Listo para entregar', icono: 'bell-ring', color: 'success', urgente: false },
  en_camino: { texto: 'En camino', icono: 'motorbike', color: 'info', urgente: false },
  entregado: { texto: 'Entregado · falta cobrar', icono: 'hand-coins', color: 'warning', urgente: true },
}

/** Estado desde el punto de vista de la caja. */
export function estadoParaCaja(p: {
  tipo: TipoPedido
  estado: string
  entrega_estado?: EstadoEntrega | null
  mesaEstado?: string | null
}): EstadoVisual {
  if (p.estado === 'pagado') return { texto: 'Pagado', icono: 'circle-check', color: 'success', urgente: false }
  if (p.tipo === 'mesa') {
    return p.mesaEstado === 'por_cobrar'
      ? { texto: 'Pidió la cuenta', icono: 'receipt', color: 'warning', urgente: true }
      : { texto: 'En consumo', icono: 'utensils', color: 'secondary', urgente: false }
  }
  return entrega[p.entrega_estado ?? 'preparando']
}

/** Orden para caja: lo urgente primero, luego lo listo, luego por antigüedad. */
export function prioridadCaja(p: Parameters<typeof estadoParaCaja>[0]): number {
  const e = estadoParaCaja(p)
  if (e.urgente) return 0
  if (p.entrega_estado === 'listo' || p.entrega_estado === 'en_camino') return 1
  return 2
}
