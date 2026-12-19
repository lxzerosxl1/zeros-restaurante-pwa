import { supabase } from './supabase'

/** Salón: zonas (Salón principal, Terraza…) y sus mesas. */
export type EstadoMesa = 'libre' | 'ocupada' | 'por_cobrar'

export interface Zona {
  id: string
  negocio_id: string
  nombre: string
  orden: number
}

export interface Mesa {
  id: string
  negocio_id: string
  zona_id: string | null
  numero: string
  capacidad: number
  estado: EstadoMesa
  activo: boolean
}

export interface MesaInput {
  id?: string
  zona_id: string | null
  numero: string
  capacidad: number
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

// ---------- Zonas ----------
export async function listarZonas(negocioId: string): Promise<Zona[]> {
  return ok(await supabase.from('zonas').select('*').eq('negocio_id', negocioId).order('orden').order('nombre')) ?? []
}

export async function guardarZona(negocioId: string, z: { id?: string; nombre: string; orden: number }): Promise<void> {
  const { id, ...datos } = z
  if (id) ok(await supabase.from('zonas').update(datos).eq('id', id))
  else ok(await supabase.from('zonas').insert({ ...datos, negocio_id: negocioId }))
}

/** Borra la zona; sus mesas quedan "Sin zona". */
export async function eliminarZona(id: string): Promise<void> {
  ok(await supabase.from('zonas').delete().eq('id', id))
}

// ---------- Mesas ----------
export async function listarMesas(negocioId: string): Promise<Mesa[]> {
  const data: Mesa[] = ok(await supabase.from('mesas').select('*').eq('negocio_id', negocioId).eq('activo', true)) ?? []
  // Orden natural: 2 antes que 10
  return data.sort((a, b) => a.numero.localeCompare(b.numero, 'es', { numeric: true }))
}

/**
 * Crea o edita mesas. Si el número ya existió (mesa dada de baja), la reactiva.
 * Varias a la vez para "crear mesas de la 1 a la 10".
 */
export async function guardarMesas(negocioId: string, mesas: MesaInput[]): Promise<void> {
  const nuevas = mesas.filter(m => !m.id).map(m => ({ ...m, negocio_id: negocioId, activo: true }))
  for (const m of mesas.filter(m => m.id)) {
    const { id, ...datos } = m
    ok(await supabase.from('mesas').update(datos).eq('id', id!))
  }
  if (nuevas.length) ok(await supabase.from('mesas').upsert(nuevas, { onConflict: 'negocio_id,numero' }))
}

/** Baja lógica: los pedidos anteriores conservan su mesa. */
export async function darDeBajaMesa(id: string): Promise<void> {
  ok(await supabase.from('mesas').update({ activo: false }).eq('id', id))
}

export async function obtenerMesa(id: string): Promise<Mesa | null> {
  return ok(await supabase.from('mesas').select('*').eq('id', id).maybeSingle())
}

/** El mozo pide la cuenta (por_cobrar); caja la libera al cobrar. */
export async function cambiarEstadoMesa(id: string, estado: EstadoMesa): Promise<void> {
  ok(await supabase.from('mesas').update({ estado }).eq('id', id))
}
