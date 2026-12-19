import { supabase } from './supabase'
import type { Pedido } from './pedidos'

/** Caja: apertura/cierre, cobros (pago mixto) y anulación de ítems. */
export type MetodoPago = 'efectivo' | 'yape' | 'plin' | 'tarjeta' | 'transferencia' | 'fiado'

/**
 * Métodos que se usan en el restaurante: Efectivo, Yape/Plin (un solo método, se guarda como 'yape') y Fiado.
 * 'plin', 'tarjeta' y 'transferencia' siguen existiendo en la base, pero ya no se ofrecen.
 */
export const metodosPago: { value: MetodoPago; title: string; icon: string }[] = [
  { value: 'efectivo', title: 'Efectivo', icon: 'banknote' },
  { value: 'yape', title: 'Yape / Plin', icon: 'smartphone' },
  { value: 'fiado', title: 'Fiado', icon: 'notebook-pen' },
]
const todosMetodos: MetodoPago[] = ['efectivo', 'yape', 'plin', 'tarjeta', 'transferencia', 'fiado']
/** Agrupa métodos antiguos: plin se suma a Yape / Plin. */
const agrupar = (m: MetodoPago): MetodoPago => (m === 'plin' ? 'yape' : m)
/** Para cobrar una deuda no se puede volver a fiar. */
export const metodosAbono = metodosPago.filter(m => m.value !== 'fiado')
export const nombreMetodo = (m: MetodoPago): string =>
  metodosPago.find(x => x.value === agrupar(m))?.title ?? m.charAt(0).toUpperCase() + m.slice(1)

export interface Caja {
  id: string
  negocio_id: string
  estado: 'abierta' | 'cerrada'
  abierta_en: string
  monto_inicial: number
  cerrada_en: string | null
  monto_declarado: number | null
}

export interface Pago {
  id: string
  pedido_id: string
  metodo: MetodoPago
  monto: number
  recibido: number | null
  created_at: string
}

export interface PagoInput {
  metodo: MetodoPago
  monto: number
  recibido: number | null
  /** Obligatorio cuando metodo = 'fiado'. */
  cliente_id?: string | null
}

/** Deuda de un cliente: lo fiado menos lo que ya pagó. */
export interface SaldoFiado {
  cliente_id: string
  nombre: string
  telefono: string | null
  fiado: number
  abonado: number
  saldo: number
  ultimo: string | null
}

/** Pedido con datos de su mesa, para la lista de caja. */
export interface PedidoCaja extends Pedido {
  mesaNumero: string | null
  mesaEstado: string | null
}

export interface ResumenCaja {
  porMetodo: Record<MetodoPago, number>
  ventas: number
  pedidos: number
  gastosEfectivo: number
  /** Deudas cobradas en este turno (por método). */
  abonos: number
  abonosEfectivo: number
  efectivoEsperado: number
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}
const n = (v: unknown): number => Number(v) || 0
const aCaja = (c: any): Caja => ({ ...c, monto_inicial: n(c.monto_inicial), monto_declarado: c.monto_declarado == null ? null : n(c.monto_declarado) })
const aPedidoCaja = (p: any): PedidoCaja => ({ ...p, total: n(p.total), mesaNumero: p.mesas?.numero ?? null, mesaEstado: p.mesas?.estado ?? null })

// ---------- Apertura / cierre ----------
export async function cajaAbierta(negocioId: string): Promise<Caja | null> {
  const data = ok(await supabase.from('cajas').select('*').eq('negocio_id', negocioId).eq('estado', 'abierta').maybeSingle())
  return data ? aCaja(data) : null
}

export async function abrirCaja(negocioId: string, usuarioId: string, montoInicial: number): Promise<void> {
  ok(await supabase.from('cajas').insert({ negocio_id: negocioId, abierta_por: usuarioId, monto_inicial: montoInicial }))
}

export async function cerrarCaja(cajaId: string, usuarioId: string, declarado: number, observacion: string | null): Promise<void> {
  ok(await supabase.from('cajas').update({
    estado: 'cerrada', cerrada_por: usuarioId, cerrada_en: new Date().toISOString(),
    monto_declarado: declarado, observacion,
  }).eq('id', cajaId))
}

export async function resumenCaja(caja: Caja): Promise<ResumenCaja> {
  const [pagos, gastos, abonosRes] = await Promise.all([
    supabase.from('pagos').select('pedido_id, metodo, monto').eq('caja_id', caja.id),
    supabase.from('gastos').select('monto').eq('caja_id', caja.id).eq('metodo', 'efectivo'),
    supabase.from('abonos_fiado').select('metodo, monto').eq('caja_id', caja.id),
  ])
  const abs: { metodo: MetodoPago; monto: number }[] = ok(abonosRes) ?? []
  const abonos = abs.reduce((s, a) => s + n(a.monto), 0)
  const abonosEfectivo = abs.filter(a => a.metodo === 'efectivo').reduce((s, a) => s + n(a.monto), 0)
  const ps: { pedido_id: string; metodo: MetodoPago; monto: number }[] = ok(pagos) ?? []
  const gs: { monto: number }[] = ok(gastos) ?? []
  const porMetodo = Object.fromEntries(todosMetodos.map(m => [m, 0])) as Record<MetodoPago, number>
  for (const p of ps) porMetodo[agrupar(p.metodo)] += n(p.monto)
  const ventas = ps.reduce((s, p) => s + n(p.monto), 0)
  const gastosEfectivo = gs.reduce((s, g) => s + n(g.monto), 0)
  return {
    porMetodo, ventas, gastosEfectivo, abonos, abonosEfectivo,
    pedidos: new Set(ps.map(p => p.pedido_id)).size,
    efectivoEsperado: caja.monto_inicial + porMetodo.efectivo + abonosEfectivo - gastosEfectivo,
  }
}

// ---------- Pedidos ----------
export async function listarPorCobrar(negocioId: string): Promise<PedidoCaja[]> {
  const data: any[] = ok(await supabase.from('pedidos').select('*, mesas(numero, estado)')
    .eq('negocio_id', negocioId).not('estado', 'in', '(pagado,anulado)').order('created_at')) ?? []
  return data.map(aPedidoCaja).filter(p => p.total > 0)
}

export async function listarCobrados(cajaId: string): Promise<PedidoCaja[]> {
  const data: any[] = ok(await supabase.from('pedidos').select('*, mesas(numero, estado)')
    .eq('caja_id', cajaId).eq('estado', 'pagado').order('updated_at', { ascending: false })) ?? []
  return data.map(aPedidoCaja)
}

export async function listarPagos(pedidoId: string): Promise<Pago[]> {
  const data: Pago[] = ok(await supabase.from('pagos').select('*').eq('pedido_id', pedidoId).order('created_at')) ?? []
  return data.map(p => ({ ...p, monto: n(p.monto), recibido: p.recibido == null ? null : n(p.recibido) }))
}

export async function cobrarPedido(pedidoId: string, pagos: PagoInput[]): Promise<void> {
  ok(await supabase.rpc('cobrar_pedido', { p_pedido: pedidoId, p_pagos: pagos }))
}

export async function anularItem(itemId: string): Promise<void> {
  ok(await supabase.rpc('anular_item', { p_item: itemId }))
}

// ---------- Fiados ----------
/** Clientes que deben (saldo > 0), el mayor primero. */
export async function listarDeudores(negocioId: string): Promise<SaldoFiado[]> {
  const data: any[] = ok(await supabase.from('saldos_fiado').select('*')
    .eq('negocio_id', negocioId).gt('saldo', 0).order('saldo', { ascending: false })) ?? []
  return data.map(d => ({ ...d, fiado: n(d.fiado), abonado: n(d.abonado), saldo: n(d.saldo) }))
}

/** El cliente paga (todo o parte) de su deuda; entra a la caja abierta. */
export async function registrarAbono(args: {
  negocioId: string; clienteId: string; cajaId: string; metodo: MetodoPago; monto: number; usuarioId: string
}): Promise<void> {
  ok(await supabase.from('abonos_fiado').insert({
    negocio_id: args.negocioId, cliente_id: args.clienteId, caja_id: args.cajaId,
    metodo: args.metodo, monto: args.monto, cajero_id: args.usuarioId,
  }))
}
