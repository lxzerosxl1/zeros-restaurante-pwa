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

/** Un cliente conocido para el autocompletar del pedido para llevar, con sus últimos datos de entrega. */
export interface ClienteConocido {
  nombre: string
  telefono: string
  direccion: string
  referencia: string
}

const clave = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()

/**
 * Nombres para el autocompletar de "Nombre del cliente" (recojo y delivery): los de pedidos para llevar de los
 * últimos 6 meses (con su último teléfono y dirección) y los clientes de fiado. Sin repetir; el más reciente primero.
 */
export async function listarClientesConocidos(negocioId: string): Promise<ClienteConocido[]> {
  const desde = new Date(Date.now() - 180 * 86_400_000).toISOString()
  const [pedidos, clientes] = await Promise.all([
    supabase.from('pedidos').select('cliente_nombre, telefono_contacto, direccion_entrega, referencia_entrega')
      .eq('negocio_id', negocioId).neq('tipo', 'mesa').not('cliente_nombre', 'is', null).gte('created_at', desde)
      .order('created_at', { ascending: false }).limit(1000),
    supabase.from('clientes').select('nombre, telefono').eq('negocio_id', negocioId),
  ])
  const m = new Map<string, ClienteConocido>()
  for (const p of (pedidos.data ?? []) as any[]) {
    const k = clave(p.cliente_nombre ?? '')
    if (!k) continue
    const c = m.get(k)
    if (!c) {
      m.set(k, { nombre: p.cliente_nombre.trim(), telefono: p.telefono_contacto ?? '', direccion: p.direccion_entrega ?? '', referencia: p.referencia_entrega ?? '' })
    } else {
      // Ya está el más reciente; completa solo lo que le falte con pedidos anteriores
      c.telefono ||= p.telefono_contacto ?? ''
      c.direccion ||= p.direccion_entrega ?? ''
      c.referencia ||= p.referencia_entrega ?? ''
    }
  }
  for (const c of (clientes.data ?? []) as any[]) {
    const k = clave(c.nombre ?? '')
    if (!k) continue
    const ya = m.get(k)
    if (ya) ya.telefono ||= c.telefono ?? ''
    else m.set(k, { nombre: c.nombre.trim(), telefono: c.telefono ?? '', direccion: '', referencia: '' })
  }
  return [...m.values()]
}
