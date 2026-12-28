import { supabase } from './supabase'
import { hoyISO } from '@/utils/formato'
import { comprimirImagen } from '@/utils/imagen'

/** Precio que se cobra hoy: el de promoción si está vigente (igual que la función SQL enviar_pedido). */
export const precioVigente = (p: { precio: number; precio_promo: number | null; promo_hasta: string | null }): number =>
  p.precio_promo != null && (!p.promo_hasta || p.promo_hasta >= hoyISO()) ? p.precio_promo : p.precio

/** Carta del negocio: categorías, productos y menú del día. */
export type TipoMenu = 'entrada' | 'segundo'

export const tiposMenu: { title: string; value: TipoMenu }[] = [
  { title: 'Entrada o sopa', value: 'entrada' },
  { title: 'Segundo', value: 'segundo' },
]

export interface Categoria {
  id: string
  negocio_id: string
  nombre: string
  orden: number
  activo: boolean
}

export interface Producto {
  id: string
  negocio_id: string
  categoria_id: string | null
  nombre: string
  descripcion: string | null
  precio: number
  imagen_url: string | null
  disponible: boolean
  activo: boolean
  tipo_menu: TipoMenu | null
  menu_fecha: string | null
  /** Suma S/ 1 de descartable si es para llevar (false en bebidas). */
  lleva_descartable: boolean
  /** false = no pasa por cocina: el mozo lo lleva directo (p. ej. gaseosas). */
  prepara_cocina: boolean
  /** Lo que queda (null = sin límite). No leerlo directo: usar stockDe(), que descarta el de días anteriores. */
  stock: number | null
  /** Con fecha: vale solo ese día (platos de cocina). null: continúa día a día (gaseosas). */
  stock_fecha: string | null
  /** Carta pública: aparece en "Destacados". */
  destacado: boolean
  /** Precio de promoción (se muestra tachado el normal) y hasta qué fecha (null = sin fecha fin). */
  precio_promo: number | null
  promo_hasta: string | null
}

export interface CategoriaInput {
  id?: string
  nombre: string
  orden: number
}

/** Stock que vale hoy: null = sin límite. Negativo = se vendió más de lo contado. */
export const stockDe = (p: Pick<Producto, 'stock' | 'stock_fecha'>): number | null =>
  p.stock == null || (p.stock_fecha && p.stock_fecha !== hoyISO()) ? null : p.stock

export interface ProductoInput {
  id?: string
  categoria_id: string | null
  nombre: string
  descripcion: string | null
  precio: number
  imagen_url: string | null
  disponible: boolean
  tipo_menu: TipoMenu | null
  lleva_descartable: boolean
  prepara_cocina: boolean
  destacado: boolean
  precio_promo: number | null
  promo_hasta: string | null
}

/** Lanza el error de Supabase como Error normal (para mostrarlo en la interfaz). */
function ok<T>(res: { data: T; error: { message: string } | null }): T {
  if (res.error) throw new Error(res.error.message)
  return res.data
}

// ---------- Categorías ----------
export async function listarCategorias(negocioId: string): Promise<Categoria[]> {
  return ok(await supabase.from('categorias').select('*')
    .eq('negocio_id', negocioId).eq('activo', true)
    .order('orden').order('nombre')) ?? []
}

export async function guardarCategoria(negocioId: string, { id, ...datos }: CategoriaInput): Promise<void> {
  if (id) ok(await supabase.from('categorias').update(datos).eq('id', id))
  else ok(await supabase.from('categorias').insert({ ...datos, negocio_id: negocioId }))
}

/** Borra la categoría; sus productos quedan "Sin categoría". */
export async function eliminarCategoria(id: string): Promise<void> {
  ok(await supabase.from('categorias').delete().eq('id', id))
}

// ---------- Productos ----------
export async function listarProductos(negocioId: string): Promise<Producto[]> {
  const data: Producto[] = ok(await supabase.from('productos').select('*')
    .eq('negocio_id', negocioId).eq('activo', true)
    .order('nombre')) ?? []
  return data.map(p => ({ ...p, precio: Number(p.precio), precio_promo: p.precio_promo == null ? null : Number(p.precio_promo) }))
}

export async function guardarProducto(negocioId: string, { id, ...datos }: ProductoInput): Promise<void> {
  if (id) ok(await supabase.from('productos').update(datos).eq('id', id))
  else ok(await supabase.from('productos').insert({ ...datos, negocio_id: negocioId }))
}

/** Baja lógica: los pedidos antiguos siguen mostrando el producto. */
export async function darDeBajaProducto(id: string): Promise<void> {
  ok(await supabase.from('productos').update({ activo: false }).eq('id', id))
}

export async function cambiarDisponible(id: string, disponible: boolean): Promise<void> {
  ok(await supabase.from('productos').update({ disponible }).eq('id', id))
}

/** Límite del bucket "productos" (migración 0002). */
const MAX_FOTO = 2 * 1024 * 1024

/** Indica cuánto queda (null = sin límite). Admin y caja: todo; cocina: solo sus platos. */
export async function ajustarStock(id: string, stock: number | null): Promise<void> {
  ok(await supabase.rpc('ajustar_stock', { p_producto: id, p_stock: stock }))
}

/** Sube la foto (ya comprimida a WebP, máx. 800 px) al bucket "productos" y devuelve su URL pública. */
export async function subirImagenProducto(negocioId: string, file: File): Promise<string> {
  const foto = await comprimirImagen(file)
  if (foto.size > MAX_FOTO) throw new Error('No se pudo optimizar esta foto. Prueba con otra de menos de 2 MB.')
  const ext = foto.type === 'image/webp' ? 'webp' : foto.type === 'image/png' ? 'png' : 'jpg'
  const path = `${negocioId}/${crypto.randomUUID()}.${ext}`
  // Cada foto tiene nombre único: se puede guardar en caché 1 año sin riesgo
  ok(await supabase.storage.from('productos').upload(path, foto, { contentType: foto.type, cacheControl: '31536000' }))
  return supabase.storage.from('productos').getPublicUrl(path).data.publicUrl
}

// ---------- Menú del día ----------
/**
 * Deja en el menú de hoy exactamente los productos indicados:
 * a esos les pone menu_fecha = hoy y a los demás que estaban hoy se lo quita.
 */
export async function guardarMenuHoy(negocioId: string, ids: string[], hoy: string): Promise<void> {
  let quitar = supabase.from('productos').update({ menu_fecha: null }).eq('negocio_id', negocioId).eq('menu_fecha', hoy)
  if (ids.length) quitar = quitar.not('id', 'in', `(${ids.join(',')})`)
  ok(await quitar)
  if (ids.length) ok(await supabase.from('productos').update({ menu_fecha: hoy }).in('id', ids))
}
