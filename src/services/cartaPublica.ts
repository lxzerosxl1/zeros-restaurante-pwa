import { supabase } from './supabase'

/** Carta pública (sin sesión): solo datos públicos, vía la función SQL carta_publica(). */
export interface ProductoPublico {
  id: string
  categoria_id: string | null
  nombre: string
  descripcion: string | null
  precio: number
  precio_promo: number | null
  promo_hasta: string | null
  imagen_url: string | null
  disponible: boolean
  destacado: boolean
  tipo_menu: 'entrada' | 'segundo' | null
  en_menu_hoy: boolean
}

export interface CartaPublica {
  negocio: { nombre: string; slug: string; direccion: string | null; telefono: string | null; precio_menu: number; hora_apertura: string; hora_cierre: string }
  mesa: { numero: string; zona: string | null } | null
  categorias: { id: string; nombre: string }[]
  productos: ProductoPublico[]
}

export async function obtenerCartaPublica(slug: string, tokenMesa?: string | null): Promise<CartaPublica | null> {
  const { data, error } = await supabase.rpc('carta_publica', { p_slug: slug, p_token: tokenMesa ?? null })
  if (error) throw new Error(error.message)
  if (!data) return null
  const c = data as CartaPublica
  return {
    ...c,
    negocio: { ...c.negocio, precio_menu: Number(c.negocio.precio_menu) },
    productos: c.productos.map(p => ({ ...p, precio: Number(p.precio), precio_promo: p.precio_promo == null ? null : Number(p.precio_promo) })),
  }
}
