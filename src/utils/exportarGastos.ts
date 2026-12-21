import type { Gasto } from '@/services/gastos'
import { descargar } from './exportarReporte'
import { fechaCorta } from './resumenVentas'

/** Exporta el reporte de gastos a Excel y PDF (librerías cargadas solo al exportar). */
export interface DatosGastos {
  negocio: string
  desde: string
  hasta: string
  filtros: string
  gastos: Gasto[]
  porCategoria: { nombre: string; monto: number; cantidad: number; porcentaje: number }[]
  porProveedor: { nombre: string; monto: number; cantidad: number }[]
  total: number
  deCaja: number
  aparte: number
}

const SOLES = '"S/ "#,##0.00'
const periodo = (d: DatosGastos): string => d.desde === d.hasta ? fechaCorta(d.desde) : `${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}`
const archivo = (d: DatosGastos, ext: string): string => `Reporte de gastos ${d.desde}${d.desde !== d.hasta ? ` a ${d.hasta}` : ''}.${ext}`
const generado = (): string => new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })
export const metodoTexto = (g: Gasto): string => (g.metodo === 'efectivo' ? 'Efectivo' : 'Yape')
export const origenTexto = (g: Gasto): string => (g.caja_id ? 'De caja' : 'Aparte')

export async function exportarGastosExcel(d: DatosGastos): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = d.negocio

  const encabezado = (ws: import('exceljs').Worksheet, n: number) => {
    ws.mergeCells(1, 1, 1, n)
    ws.getCell(1, 1).value = `${d.negocio} · Reporte de gastos`
    ws.getCell(1, 1).font = { bold: true, size: 14 }
    ws.mergeCells(2, 1, 2, n)
    ws.getCell(2, 1).value = `Periodo: ${periodo(d)}   ·   ${d.filtros}   ·   Generado: ${generado()}`
    ws.getCell(2, 1).font = { color: { argb: 'FF6B7280' } }
  }
  const cabecera = (row: import('exceljs').Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    row.eachCell(c => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF374151' } } })
  }

  // Resumen
  const ws = wb.addWorksheet('Resumen')
  ws.columns = [{ width: 30 }, { width: 12 }, { width: 16 }, { width: 12 }]
  encabezado(ws, 4)
  ws.addRow([])
  for (const [t, v] of [['Total gastado', d.total], ['Salió de la caja (efectivo)', d.deCaja], ['Pagado aparte', d.aparte]] as const) {
    const row = ws.addRow([t, '', v])
    row.getCell(3).numFmt = SOLES
    row.font = { bold: t === 'Total gastado' }
  }
  ws.addRow([])
  ws.addRow(['Por categoría']).font = { bold: true, size: 12 }
  cabecera(ws.addRow(['Categoría', 'Gastos', 'Monto', '%']))
  for (const c of d.porCategoria) {
    const row = ws.addRow([c.nombre, c.cantidad, c.monto, c.porcentaje / 100])
    row.getCell(3).numFmt = SOLES
    row.getCell(4).numFmt = '0.0%'
  }
  ws.addRow([])
  ws.addRow(['Por proveedor']).font = { bold: true, size: 12 }
  cabecera(ws.addRow(['Proveedor', 'Gastos', 'Monto']))
  for (const p of d.porProveedor) ws.addRow([p.nombre, p.cantidad, p.monto]).getCell(3).numFmt = SOLES

  // Detalle
  const wd = wb.addWorksheet('Gastos', { views: [{ state: 'frozen', ySplit: 4 }] })
  const cols = ['Fecha', 'Categoría', 'Detalle', 'Proveedor', 'Método', 'Origen', 'Monto']
  wd.columns = [12, 20, 30, 20, 12, 12, 14].map(width => ({ width }))
  encabezado(wd, cols.length)
  wd.addRow([])
  cabecera(wd.addRow(cols))
  for (const g of d.gastos) wd.addRow([fechaCorta(g.fecha), g.categoria, g.descripcion ?? '', g.proveedor ?? '', metodoTexto(g), origenTexto(g), g.monto])
  if (d.gastos.length) {
    wd.addRow(['TOTAL', '', '', '', '', '', { formula: `SUM(G5:G${4 + d.gastos.length})` }]).font = { bold: true }
    wd.autoFilter = { from: { row: 4, column: 1 }, to: { row: 4 + d.gastos.length, column: cols.length } }
  }
  wd.getColumn('G').numFmt = SOLES

  const buffer = await wb.xlsx.writeBuffer()
  descargar(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), archivo(d, 'xlsx'))
}

export async function exportarGastosPDF(d: DatosGastos): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' })
  const s = (n: number): string => `S/ ${n.toFixed(2)}`
  const gris: [number, number, number] = [55, 65, 81]
  const finY = (): number => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

  doc.setFontSize(16)
  doc.text(`${d.negocio} · Reporte de gastos`, 14, 16)
  doc.setFontSize(9)
  doc.setTextColor(107, 114, 128)
  doc.text(`Periodo: ${periodo(d)}   ·   ${d.filtros}`, 14, 22)
  doc.text(`Generado: ${generado()}`, 14, 27)
  doc.setTextColor(0)

  autoTable(doc, {
    startY: 32,
    body: [['Total gastado', s(d.total)], ['Salió de la caja (efectivo)', s(d.deCaja)], ['Pagado aparte', s(d.aparte)]],
    theme: 'plain', styles: { fontSize: 10 }, columnStyles: { 1: { halign: 'right', fontStyle: 'bold' } }, margin: { left: 14, right: 110 },
  })

  autoTable(doc, {
    startY: finY() + 6,
    head: [['Categoría', 'Gastos', 'Monto', '%']],
    body: d.porCategoria.map(c => [c.nombre, String(c.cantidad), s(c.monto), `${c.porcentaje.toFixed(1)}%`]),
    foot: [['TOTAL', String(d.gastos.length), s(d.total), '100%']],
    headStyles: { fillColor: gris }, footStyles: { fillColor: [229, 231, 235], textColor: 20 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } }, styles: { fontSize: 9 },
  })

  autoTable(doc, {
    startY: finY() + 8,
    head: [['Fecha', 'Categoría', 'Detalle', 'Proveedor', 'Método', 'Origen', 'Monto']],
    body: d.gastos.map(g => [fechaCorta(g.fecha), g.categoria, g.descripcion ?? '', g.proveedor ?? '', metodoTexto(g), origenTexto(g), s(g.monto)]),
    foot: [['TOTAL', '', '', '', '', '', s(d.total)]],
    headStyles: { fillColor: gris }, footStyles: { fillColor: [229, 231, 235], textColor: 20 },
    columnStyles: { 6: { halign: 'right' } }, styles: { fontSize: 8 },
  })

  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(150)
    doc.text(`Página ${i} de ${paginas}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' })
  }
  doc.save(archivo(d, 'pdf'))
}
