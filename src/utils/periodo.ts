/** Periodos para reportes: hoy, últimos 7 días, mes en curso o rango libre. */
export type Periodo = 'hoy' | 'semana' | 'mes' | 'rango'

export const isoFecha = (d: Date): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const desdeIso = (s: string): Date => new Date(`${s}T12:00:00`)
const sumarDias = (d: Date, n: number): Date => { const r = new Date(d); r.setDate(r.getDate() + n); return r }

export function rangoDe(p: Periodo, desde?: string, hasta?: string): { desde: string; hasta: string } {
  const hoy = new Date()
  if (p === 'semana') return { desde: isoFecha(sumarDias(hoy, -6)), hasta: isoFecha(hoy) }
  if (p === 'mes') return { desde: isoFecha(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: isoFecha(hoy) }
  if (p === 'rango' && desde && hasta) return desde <= hasta ? { desde, hasta } : { desde: hasta, hasta: desde }
  return { desde: isoFecha(hoy), hasta: isoFecha(hoy) }
}

/** El periodo anterior de la misma duración (para comparar). */
export function rangoAnterior(r: { desde: string; hasta: string }): { desde: string; hasta: string } {
  const d = desdeIso(r.desde)
  const h = desdeIso(r.hasta)
  const dias = Math.round((h.getTime() - d.getTime()) / 86_400_000) + 1
  return { desde: isoFecha(sumarDias(d, -dias)), hasta: isoFecha(sumarDias(d, -1)) }
}

export const diasEntre = (r: { desde: string; hasta: string }): number =>
  Math.round((desdeIso(r.hasta).getTime() - desdeIso(r.desde).getTime()) / 86_400_000) + 1

/** Variación % (null si no hay base para comparar). */
export const variacion = (actual: number, anterior: number): number | undefined =>
  anterior > 0 ? Math.round(((actual - anterior) / anterior) * 1000) / 10 : undefined
