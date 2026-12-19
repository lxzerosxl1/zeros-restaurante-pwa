const pen = new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN' })

/** 12.5 → "S/ 12.50" */
/** Fecha local de hoy en formato YYYY-MM-DD (la que se guarda en la base). */
export function hoyISO(): string {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export const soles = (n: number | string): string => pen.format(Number(n) || 0)
