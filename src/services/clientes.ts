import { supabase } from './supabase'

/** Clientes del negocio (por ahora: para fiados y pedidos para llevar). */
export interface Cliente {
  id: string
  negocio_id: string
  nombre: string
  telefono: string | null
}

function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

export async function listarClientes(negocioId: string): Promise<Cliente[]> {
  return ok(await supabase.from('clientes').select('id, negocio_id, nombre, telefono')
    .eq('negocio_id', negocioId).order('nombre')) ?? []
}

export async function crearCliente(negocioId: string, nombre: string, telefono?: string | null): Promise<Cliente> {
  const data = ok(await supabase.from('clientes')
    .insert({ negocio_id: negocioId, nombre: nombre.trim(), telefono: telefono?.trim() || null })
    .select('id, negocio_id, nombre, telefono').single())
  if (!data) throw new Error('No se pudo crear el cliente')
  return data as Cliente
}
