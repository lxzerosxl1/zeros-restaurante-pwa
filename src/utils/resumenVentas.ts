import type { AbonoFila, VentaFila } from '@/services/reportes'

/** Resumen de ventas para la página Reportes y sus exportaciones (Excel/PDF). */
export const nombresTipo: Record<VentaFila['tipo'], string> = { mesa: 'Mesa', para_llevar: 'Recojo en local', delivery: 'Delivery' }

export interface FilaTipo {
  tipo: VentaFila['tipo']
  nombre: string
  pedidos: number
  total: number
  efectivo: number
  yape: number
  fiado: number
}

export interface ResumenVentas {
  pedidos: number
  total: number
  efectivo: number
  yape: number
  fiado: number
  otros: number
  ticketPromedio: number
  porTipo: FilaTipo[]
  abonosEfectivo: number
  abonosYape: number
  /** Dinero que realmente entró: ventas cobradas + deudas de fiado cobradas en el periodo. */
  recibidoEfectivo: number
  recibidoYape: number
  recibidoTotal: number
}

const r2 = (n: number): number => Math.round(n * 100) / 100

export function resumir(filas: VentaFila[], abonos: AbonoFila[]): ResumenVentas {
  const suma = (k: 'total' | 'efectivo' | 'yape' | 'fiado' | 'otros', xs = filas) => r2(xs.reduce((s, f) => s + f[k], 0))
  const porTipo = (Object.keys(nombresTipo) as VentaFila['tipo'][]).map(tipo => {
    const xs = filas.filter(f => f.tipo === tipo)
    return { tipo, nombre: nombresTipo[tipo], pedidos: xs.length, total: suma('total', xs), efectivo: suma('efectivo', xs), yape: suma('yape', xs), fiado: suma('fiado', xs) }
  })
  const abonosEfectivo = r2(abonos.filter(a => a.metodo === 'efectivo').reduce((s, a) => s + a.monto, 0))
  const abonosYape = r2(abonos.filter(a => a.metodo === 'yape').reduce((s, a) => s + a.monto, 0))
  const efectivo = suma('efectivo')
  const yape = suma('yape')
  return {
    pedidos: filas.length,
    total: suma('total'),
    efectivo, yape,
    fiado: suma('fiado'),
    otros: suma('otros'),
    ticketPromedio: filas.length ? r2(suma('total') / filas.length) : 0,
    porTipo,
    abonosEfectivo, abonosYape,
    recibidoEfectivo: r2(efectivo + abonosEfectivo),
    recibidoYape: r2(yape + abonosYape),
    recibidoTotal: r2(efectivo + abonosEfectivo + yape + abonosYape),
  }
}

/** '2026-12-21T13:05' → { fecha: '21/12/2026', hora: '13:05' } */
export function partirFecha(iso: string): { fecha: string; hora: string } {
  const [d, h] = iso.split('T')
  const [y, m, dd] = (d ?? '').split('-')
  return { fecha: `${dd}/${m}/${y}`, hora: h ?? '' }
}

export const fechaCorta = (iso: string): string => partirFecha(`${iso}T00:00`).fecha
