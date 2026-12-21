import { supabase } from './supabase'

/** Datos del dashboard (función SQL reporte_dashboard, solo admin). */
export interface Reporte {
  ventas: number
  pedidos: number
  menus: number
  descartables: number
  gastos: number
  fiado_pendiente: number
  por_dia: { dia: string; ventas: number; gastos: number }[]
  por_hora: { hora: number; pedidos: number; ventas: number }[]
  top: { nombre: string; cantidad: number; de_menu: boolean }[]
  por_tipo: { tipo: 'mesa' | 'para_llevar' | 'delivery'; pedidos: number; ventas: number }[]
  por_metodo: { metodo: string; monto: number }[]
  por_mozo: { nombre: string; pedidos: number; ventas: number }[]
  gastos_categoria: { categoria: string; monto: number }[]
}

/** Convierte a número todo lo que llega como texto (numeric de Postgres). */
function numeros<T>(v: T): T {
  if (Array.isArray(v)) return v.map(numeros) as T
  if (v && typeof v === 'object') {
    return Object.fromEntries(Object.entries(v).map(([k, x]) =>
      [k, typeof x === 'string' && /^-?\d+(\.\d+)?$/.test(x) && k !== 'dia' && k !== 'nombre' ? Number(x) : numeros(x)])) as T
  }
  return v
}

export async function obtenerReporte(negocioId: string, desde: string, hasta: string): Promise<Reporte> {
  const { data, error } = await supabase.rpc('reporte_dashboard', { p_negocio: negocioId, p_desde: desde, p_hasta: hasta })
  if (error) throw new Error(error.message)
  return numeros(data as Reporte)
}

// ---------- Reporte de ventas (página Reportes) ----------
export interface VentaFila {
  id: string
  numero: number
  /** 'YYYY-MM-DDTHH:mm' en hora del negocio */
  fecha: string
  tipo: 'mesa' | 'para_llevar' | 'delivery'
  destino: string
  mozo: string
  total: number
  efectivo: number
  yape: number
  fiado: number
  otros: number
  cliente_fiado: string
}

export interface AbonoFila {
  fecha: string
  cliente: string
  metodo: string
  monto: number
}

export interface ReporteVentas {
  pedidos: VentaFila[]
  abonos: AbonoFila[]
}

export async function obtenerReporteVentas(negocioId: string, desde: string, hasta: string): Promise<ReporteVentas> {
  const { data, error } = await supabase.rpc('reporte_ventas', { p_negocio: negocioId, p_desde: desde, p_hasta: hasta })
  if (error) throw new Error(error.message)
  const d = data as ReporteVentas
  return {
    pedidos: (d.pedidos ?? []).map(p => ({
      ...p, total: Number(p.total), efectivo: Number(p.efectivo), yape: Number(p.yape), fiado: Number(p.fiado), otros: Number(p.otros),
    })),
    abonos: (d.abonos ?? []).map(a => ({ ...a, monto: Number(a.monto) })),
  }
}
