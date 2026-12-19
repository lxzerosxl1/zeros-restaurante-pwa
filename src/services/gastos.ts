import { supabase } from './supabase'
import type { MetodoPago } from './caja'

/** Gastos del negocio (docs/NEGOCIO.md §10). */
export interface CategoriaGasto {
  id: string
  nombre: string
  icono: string
  orden: number
  activo: boolean
}

export interface Gasto {
  id: string
  categoria_id: string | null
  categoria: string
  descripcion: string | null
  proveedor: string | null
  monto: number
  metodo: MetodoPago
  fecha: string
  caja_id: string | null
  /** La caja del gasto ya está cerrada → no se puede editar. */
  cajaCerrada: boolean
  created_at: string
}

export interface GastoInput {
  id?: string
  categoria_id: string
  descripcion: string | null
  proveedor: string | null
  monto: number
  metodo: MetodoPago
  fecha: string
  /** Si sale de la caja abierta, su id; si se pagó aparte, null. */
  caja_id: string | null
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

// ---------- Categorías ----------
export async function listarCategoriasGasto(negocioId: string, todas = false): Promise<CategoriaGasto[]> {
  let q = supabase.from('categorias_gasto').select('id, nombre, icono, orden, activo').eq('negocio_id', negocioId)
  if (!todas) q = q.eq('activo', true)
  return ok(await q.order('orden').order('nombre')) ?? []
}

export async function guardarCategoriaGasto(negocioId: string, c: { id?: string; nombre: string; icono: string; orden: number; activo: boolean }): Promise<void> {
  const { id, ...datos } = c
  if (id) ok(await supabase.from('categorias_gasto').update(datos).eq('id', id))
  else ok(await supabase.from('categorias_gasto').insert({ ...datos, negocio_id: negocioId }))
}

// ---------- Gastos ----------
export async function listarGastos(negocioId: string, desde: string, hasta: string): Promise<Gasto[]> {
  const data: any[] = ok(await supabase.from('gastos')
    .select('id, categoria_id, categoria, descripcion, proveedor, monto, metodo, fecha, caja_id, created_at, cajas(estado)')
    .eq('negocio_id', negocioId).gte('fecha', desde).lte('fecha', hasta)
    .order('fecha', { ascending: false }).order('created_at', { ascending: false })) ?? []
  return data.map(g => ({ ...g, monto: Number(g.monto), cajaCerrada: g.cajas?.estado === 'cerrada' }))
}

export async function guardarGasto(negocioId: string, usuarioId: string, categoriaNombre: string, { id, ...datos }: GastoInput): Promise<void> {
  const fila = { ...datos, categoria: categoriaNombre }
  if (id) ok(await supabase.from('gastos').update(fila).eq('id', id))
  else ok(await supabase.from('gastos').insert({ ...fila, negocio_id: negocioId, registrado_por: usuarioId }))
}

export async function eliminarGasto(id: string): Promise<void> {
  ok(await supabase.from('gastos').delete().eq('id', id))
}
