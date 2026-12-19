import { FunctionsHttpError } from '@supabase/supabase-js'
import { supabase } from './supabase'
import type { Rol } from '@/plugins/ability'

/** Usuarios (miembros) del negocio. Crear cuentas y claves va por la Edge Function "crear-usuario". */
export interface Miembro {
  id: string
  usuario_id: string
  rol: Rol
  activo: boolean
  nombre: string
  email: string
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function listarMiembros(negocioId: string): Promise<Miembro[]> {
  const data: any[] = ok(await supabase.from('miembros')
    .select('id, usuario_id, rol, activo, perfiles(nombre, email)')
    .eq('negocio_id', negocioId)) ?? []
  return data
    .map(m => ({ id: m.id, usuario_id: m.usuario_id, rol: m.rol, activo: m.activo, nombre: m.perfiles?.nombre ?? '', email: m.perfiles?.email ?? '' }))
    .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, 'es'))
}

export async function cambiarRol(miembroId: string, rol: Rol): Promise<void> {
  ok(await supabase.from('miembros').update({ rol }).eq('id', miembroId))
}

export async function cambiarActivo(miembroId: string, activo: boolean): Promise<void> {
  ok(await supabase.from('miembros').update({ activo }).eq('id', miembroId))
}

export async function cambiarNombre(usuarioId: string, nombre: string): Promise<void> {
  ok(await supabase.from('perfiles').update({ nombre: nombre.trim() }).eq('id', usuarioId))
}

/** Llama a la Edge Function y devuelve su mensaje de error en español si falla. */
async function funcion<T>(body: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.functions.invoke('crear-usuario', { body })
  if (error) {
    if (error instanceof FunctionsHttpError) {
      const detalle = await error.context.json().catch(() => null)
      throw new Error(detalle?.error ?? 'No se pudo completar la acción')
    }
    throw new Error('No se pudo conectar con la función "crear-usuario". ¿Ya la desplegaste en Supabase?')
  }
  return data as T
}

export function crearUsuario(negocioId: string, u: { nombre: string; email: string; password: string; rol: Rol }) {
  return funcion<{ ok: true; existente: boolean }>({ accion: 'crear', negocio_id: negocioId, ...u })
}

export function cambiarPassword(negocioId: string, usuarioId: string, password: string) {
  return funcion<{ ok: true }>({ accion: 'cambiar_password', negocio_id: negocioId, usuario_id: usuarioId, password })
}
