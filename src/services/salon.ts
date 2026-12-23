import { supabase } from './supabase'

/** Salón: zonas (Salón principal, Terraza…) y sus mesas. */
export type EstadoMesa = 'libre' | 'ocupada' | 'por_cobrar'

export interface Zona {
  id: string
  negocio_id: string
  nombre: string
  orden: number
}

export type FormaMesa = 'cuadrada' | 'redonda' | 'rectangular'

export interface Mesa {
  id: string
  negocio_id: string
  zona_id: string | null
  numero: string
  capacidad: number
  estado: EstadoMesa
  activo: boolean
  /** Plano del salón (null = aún no ubicada). */
  pos_x: number | null
  pos_y: number | null
  ancho: number
  alto: number
  forma: FormaMesa
  /** Código secreto del QR de la mesa (carta digital). */
  qr_token: string
}

export type TipoElemento = 'barra' | 'cocina' | 'puerta' | 'bano' | 'caja' | 'pared' | 'planta' | 'texto'

/** Elemento fijo del plano para orientarse. */
export interface ElementoSalon {
  id: string
  zona_id: string | null
  tipo: TipoElemento
  etiqueta: string | null
  pos_x: number
  pos_y: number
  ancho: number
  alto: number
}

export const tiposElemento: { value: TipoElemento; title: string; icon: string; ancho: number; alto: number }[] = [
  { value: 'barra', title: 'Barra', icon: 'wine', ancho: 220, alto: 60 },
  { value: 'cocina', title: 'Cocina', icon: 'cooking-pot', ancho: 200, alto: 120 },
  { value: 'caja', title: 'Caja', icon: 'wallet', ancho: 120, alto: 70 },
  { value: 'puerta', title: 'Entrada', icon: 'door-open', ancho: 120, alto: 40 },
  { value: 'bano', title: 'Baños', icon: 'toilet', ancho: 120, alto: 90 },
  { value: 'pared', title: 'Pared', icon: 'brick-wall', ancho: 240, alto: 20 },
  { value: 'planta', title: 'Planta', icon: 'sprout', ancho: 60, alto: 60 },
  { value: 'texto', title: 'Texto', icon: 'type', ancho: 160, alto: 40 },
]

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

// ---------- Plano ----------
const num = (v: unknown): number | null => (v == null ? null : Number(v))

export async function listarMesasPlano(negocioId: string): Promise<Mesa[]> {
  const mesas = await listarMesas(negocioId)
  return mesas.map(m => ({ ...m, pos_x: num(m.pos_x), pos_y: num(m.pos_y) }))
}

/** Guarda posición, tamaño y forma de varias mesas. */
export async function guardarPlanoMesas(mesas: Pick<Mesa, 'id' | 'pos_x' | 'pos_y' | 'ancho' | 'alto' | 'forma'>[]): Promise<void> {
  await Promise.all(mesas.map(async ({ id, ...datos }) => ok(await supabase.from('mesas').update(datos).eq('id', id))))
}

export async function listarElementos(negocioId: string): Promise<ElementoSalon[]> {
  const data: ElementoSalon[] = ok(await supabase.from('elementos_salon')
    .select('id, zona_id, tipo, etiqueta, pos_x, pos_y, ancho, alto').eq('negocio_id', negocioId)) ?? []
  return data.map(e => ({ ...e, pos_x: Number(e.pos_x), pos_y: Number(e.pos_y) }))
}

/** Crea o actualiza elementos (los nuevos llegan con id que empieza en "nuevo-"). */
export async function guardarElementos(negocioId: string, elementos: ElementoSalon[]): Promise<void> {
  await Promise.all(elementos.map(async ({ id, ...datos }) => {
    if (id.startsWith('nuevo-')) ok(await supabase.from('elementos_salon').insert({ ...datos, negocio_id: negocioId }))
    else ok(await supabase.from('elementos_salon').update(datos).eq('id', id))
  }))
}

export async function eliminarElementos(ids: string[]): Promise<void> {
  if (ids.length) ok(await supabase.from('elementos_salon').delete().in('id', ids))
}
