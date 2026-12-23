import { supabase } from './supabase'

/** Datos y precios del negocio actual. */
export interface Negocio {
  id: string
  nombre: string
  precio_menu: number
  precio_descartable: number
  ruc: string | null
  direccion: string | null
  telefono: string | null
  /** Dirección web de la carta: /carta/<slug> */
  slug: string
  hora_apertura: string
  hora_cierre: string
}

export async function obtenerNegocio(id: string): Promise<Negocio> {
  const { data, error } = await supabase.from('negocios')
    .select('id, nombre, precio_menu, precio_descartable, ruc, direccion, telefono, slug, hora_apertura, hora_cierre').eq('id', id).single()
  if (error) throw new Error(error.message)
  return {
    ...data, precio_menu: Number(data.precio_menu), precio_descartable: Number(data.precio_descartable),
    hora_apertura: String(data.hora_apertura).slice(0, 5), hora_cierre: String(data.hora_cierre).slice(0, 5),
  }
}

export interface NegocioInput {
  nombre: string
  ruc: string | null
  direccion: string | null
  telefono: string | null
  precio_menu: number
  precio_descartable: number
  slug: string
  hora_apertura: string
  hora_cierre: string
}

export async function actualizarNegocio(id: string, datos: NegocioInput): Promise<void> {
  const { error } = await supabase.from('negocios').update(datos).eq('id', id)
  if (error) throw new Error(error.message.includes('negocios_slug') ? 'Ese link de carta ya lo usa otro negocio o no es válido' : error.message)
}

/** Crea otro negocio y deja al usuario actual como admin. */
export async function crearNegocio(nombre: string): Promise<string> {
  const { data, error } = await supabase.rpc('crear_negocio', { p_nombre: nombre.trim() })
  if (error) throw new Error(error.message)
  return data as string
}
