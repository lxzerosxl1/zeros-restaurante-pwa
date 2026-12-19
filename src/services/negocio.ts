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
}

export async function obtenerNegocio(id: string): Promise<Negocio> {
  const { data, error } = await supabase.from('negocios')
    .select('id, nombre, precio_menu, precio_descartable, ruc, direccion, telefono').eq('id', id).single()
  if (error) throw new Error(error.message)
  return { ...data, precio_menu: Number(data.precio_menu), precio_descartable: Number(data.precio_descartable) }
}

export interface NegocioInput {
  nombre: string
  ruc: string | null
  direccion: string | null
  telefono: string | null
  precio_menu: number
  precio_descartable: number
}

export async function actualizarNegocio(id: string, datos: NegocioInput): Promise<void> {
  const { error } = await supabase.from('negocios').update(datos).eq('id', id)
  if (error) throw new Error(error.message)
}

/** Crea otro negocio y deja al usuario actual como admin. */
export async function crearNegocio(nombre: string): Promise<string> {
  const { data, error } = await supabase.rpc('crear_negocio', { p_nombre: nombre.trim() })
  if (error) throw new Error(error.message)
  return data as string
}
