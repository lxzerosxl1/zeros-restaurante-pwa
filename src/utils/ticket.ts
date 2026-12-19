import type { Negocio } from '@/services/negocio'
import type { Pedido, PedidoItem } from '@/services/pedidos'
import { nombreMetodo, type Pago } from '@/services/caja'

/**
 * Ticket interno de 80 mm (42 caracteres por línea, letra monoespaciada):
 *   2 x Menú.............................S/ 22.00
 *     - Sopa de casa
 *   Descartable para llevar...............S/ 2.00
 */
const ANCHO = 42
const din = (v: number): string => `S/ ${v.toFixed(2)}`

function fila(izq: string, der: string): string {
  const max = ANCHO - der.length
  const t = izq.length > max - 1 ? izq.slice(0, max - 1) : izq
  return t.padEnd(max, '.') + der
}
const centro = (t: string): string => t.length >= ANCHO ? t.slice(0, ANCHO) : ' '.repeat(Math.floor((ANCHO - t.length) / 2)) + t
const linea = '-'.repeat(ANCHO)
/** Corta un texto largo en varias líneas de 42 caracteres. */
const partir = (t: string): string[] => t.match(new RegExp(`.{1,${ANCHO}}`, 'g')) ?? []
const escapar = (s: string): string => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)

export function textoTicket(negocio: Negocio, pedido: Pedido & { mesaNumero?: string | null }, items: PedidoItem[], pagos: Pago[]): string {
  const r: string[] = []
  r.push(centro(negocio.nombre.toUpperCase()))
  if (negocio.ruc) r.push(centro(`RUC ${negocio.ruc}`))
  if (negocio.direccion) r.push(centro(negocio.direccion))
  if (negocio.telefono) r.push(centro(`Tel. ${negocio.telefono}`))
  r.push(linea)
  r.push(`TICKET N° ${String(pedido.numero).padStart(6, '0')}`)
  r.push(`Fecha: ${new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })}`)
  r.push(pedido.tipo === 'mesa'
    ? `Mesa: ${pedido.mesaNumero ?? '-'}`
    : `${pedido.tipo === 'delivery' ? 'Delivery' : 'Recojo en local'}${pedido.cliente_nombre ? `: ${pedido.cliente_nombre}` : ''}`)
  if (pedido.tipo === 'delivery') {
    if (pedido.direccion_entrega) r.push(...partir(`Dir.: ${pedido.direccion_entrega}`))
    if (pedido.referencia_entrega) r.push(...partir(`Ref.: ${pedido.referencia_entrega}`))
    if (pedido.telefono_contacto) r.push(`Tel.: ${pedido.telefono_contacto}`)
  }
  r.push(linea)

  const activos = items.filter(i => i.estado !== 'anulado')
  for (const i of activos.filter(i => !i.item_padre_id && !i.es_descartable)) {
    r.push(fila(`${i.cantidad} x ${i.nombre}`, din(i.precio_unitario * i.cantidad)))
    if (i.es_menu) for (const h of activos.filter(h => h.item_padre_id === i.id)) r.push(`    - ${h.nombre}`.slice(0, ANCHO))
  }
  const desc = activos.find(i => i.es_descartable)
  if (desc) r.push(fila(desc.cantidad > 1 ? `${desc.cantidad} x ${desc.nombre}` : desc.nombre, din(desc.precio_unitario * desc.cantidad)))

  r.push(linea)
  r.push(fila('TOTAL', din(pedido.total)))
  r.push('')
  for (const p of pagos) {
    r.push(fila(nombreMetodo(p.metodo), din(p.monto)))
    if (p.metodo === 'efectivo' && p.recibido && p.recibido > p.monto) {
      r.push(fila('  Recibido', din(p.recibido)))
      r.push(fila('  Vuelto', din(p.recibido - p.monto)))
    }
  }
  r.push(linea)
  r.push(centro('¡Gracias por su preferencia!'))
  r.push(centro('Ticket interno'))
  return r.join('\n')
}

/** Imprime con un iframe oculto (funciona también con la app instalada como PWA). */
export function imprimirTicket(texto: string): void {
  const iframe = document.createElement('iframe')
  iframe.style.cssText = 'position:fixed;inset-inline-end:0;inset-block-end:0;inline-size:0;block-size:0;border:0'
  document.body.appendChild(iframe)
  const doc = iframe.contentDocument!
  doc.open()
  doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Ticket</title><style>
    @page { size: 80mm auto; margin: 3mm; }
    body { margin: 0; }
    pre { font: 12px/1.35 "Courier New", monospace; margin: 0; white-space: pre; }
  </style></head><body><pre>${escapar(texto)}</pre></body></html>`)
  doc.close()
  setTimeout(() => {
    iframe.contentWindow?.focus()
    iframe.contentWindow?.print()
    setTimeout(() => iframe.remove(), 1000)
  }, 100)
}
