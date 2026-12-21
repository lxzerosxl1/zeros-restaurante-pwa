import type { AbonoFila, VentaFila } from '@/services/reportes'
import { fechaCorta, nombresTipo, partirFecha, type ResumenVentas } from './resumenVentas'

/**
 * Exporta el reporte de ventas a Excel (exceljs) y PDF (jspdf + jspdf-autotable).
 * Las librerías se cargan solo al exportar, para no hacer más pesada la app del mozo.
 */
export interface DatosReporte {
  negocio: string
  desde: string
  hasta: string
  filtros: string
  resumen: ResumenVentas
  filas: VentaFila[]
  abonos: AbonoFila[]
}

const SOLES = '"S/ "#,##0.00'
const nombreArchivo = (d: DatosReporte, ext: string): string =>
  `Reporte de ventas ${d.desde}${d.desde !== d.hasta ? ` a ${d.hasta}` : ''}.${ext}`
const periodo = (d: DatosReporte): string =>
  d.desde === d.hasta ? fechaCorta(d.desde) : `${fechaCorta(d.desde)} al ${fechaCorta(d.hasta)}`
const generado = (): string => new Date().toLocaleString('es-PE', { dateStyle: 'short', timeStyle: 'short' })

export function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = nombre
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

// =====================================================================
// Excel
// =====================================================================
export async function exportarExcel(d: DatosReporte): Promise<void> {
  const ExcelJS = (await import('exceljs')).default
  const wb = new ExcelJS.Workbook()
  wb.creator = d.negocio
  wb.created = new Date()
  const r = d.resumen

  const encabezado = (ws: import('exceljs').Worksheet, columnas: number) => {
    ws.mergeCells(1, 1, 1, columnas)
    ws.getCell(1, 1).value = `${d.negocio} · Reporte de ventas`
    ws.getCell(1, 1).font = { bold: true, size: 14 }
    ws.mergeCells(2, 1, 2, columnas)
    ws.getCell(2, 1).value = `Periodo: ${periodo(d)}   ·   ${d.filtros}   ·   Generado: ${generado()}`
    ws.getCell(2, 1).font = { color: { argb: 'FF6B7280' } }
  }
  const estiloCabecera = (row: import('exceljs').Row) => {
    row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    row.eachCell(c => {
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF374151' } }
      c.alignment = { vertical: 'middle' }
    })
  }

  // ---------- Hoja Resumen ----------
  const ws = wb.addWorksheet('Resumen')
  ws.columns = [{ width: 30 }, { width: 12 }, { width: 16 }, { width: 16 }, { width: 16 }, { width: 16 }]
  encabezado(ws, 6)

  ws.addRow([])
  ws.addRow(['Ventas por tipo de pedido']).font = { bold: true, size: 12 }
  estiloCabecera(ws.addRow(['Tipo', 'Pedidos', 'Total', 'Efectivo', 'Yape', 'Fiado']))
  for (const t of r.porTipo) ws.addRow([t.nombre, t.pedidos, t.total, t.efectivo, t.yape, t.fiado])
  const fTotal = ws.addRow(['TOTAL', r.pedidos, r.total, r.efectivo, r.yape, r.fiado])
  fTotal.font = { bold: true }
  fTotal.eachCell(c => { c.border = { top: { style: 'thin' } } })

  ws.addRow([])
  ws.addRow(['Dinero recibido en el periodo']).font = { bold: true, size: 12 }
  estiloCabecera(ws.addRow(['Concepto', '', 'Efectivo', 'Yape', 'Total']))
  ws.addRow(['Ventas cobradas', '', r.efectivo, r.yape, r.efectivo + r.yape])
  ws.addRow(['Cobro de deudas (fiado)', '', r.abonosEfectivo, r.abonosYape, r.abonosEfectivo + r.abonosYape])
  const fRec = ws.addRow(['TOTAL RECIBIDO', '', r.recibidoEfectivo, r.recibidoYape, r.recibidoTotal])
  fRec.font = { bold: true }
  ws.addRow([])
  ws.addRow(['Quedó fiado (por cobrar) en el periodo', '', r.fiado])
  ws.addRow(['Ticket promedio', '', r.ticketPromedio])
  ws.eachRow(row => row.eachCell((c, col) => { if (col >= 3 && typeof c.value === 'number') c.numFmt = SOLES }))

  // ---------- Hoja Ventas ----------
  const wv = wb.addWorksheet('Ventas', { views: [{ state: 'frozen', ySplit: 4 }] })
  const cols = ['Fecha', 'Hora', 'N°', 'Tipo', 'Mesa / Cliente', 'Mozo', 'Total', 'Efectivo', 'Yape', 'Fiado', 'Fiado a']
  wv.columns = [12, 8, 8, 16, 24, 18, 12, 12, 12, 12, 22].map(width => ({ width }))
  encabezado(wv, cols.length)
  wv.addRow([])
  estiloCabecera(wv.addRow(cols))
  for (const f of d.filas) {
    const { fecha, hora } = partirFecha(f.fecha)
    wv.addRow([fecha, hora, f.numero, nombresTipo[f.tipo], f.destino, f.mozo, f.total, f.efectivo, f.yape, f.fiado, f.cliente_fiado])
  }
  const primera = 5
  const ultima = 4 + d.filas.length
  if (d.filas.length) {
    const tot = wv.addRow(['TOTAL', '', '', '', '', '',
      { formula: `SUM(G${primera}:G${ultima})` }, { formula: `SUM(H${primera}:H${ultima})` },
      { formula: `SUM(I${primera}:I${ultima})` }, { formula: `SUM(J${primera}:J${ultima})` }, ''])
    tot.font = { bold: true }
    wv.autoFilter = { from: { row: 4, column: 1 }, to: { row: ultima, column: cols.length } }
  }
  for (const c of ['G', 'H', 'I', 'J']) wv.getColumn(c).numFmt = SOLES

  // ---------- Hoja Cobros de fiado ----------
  const wa = wb.addWorksheet('Cobros de fiado')
  wa.columns = [{ width: 12 }, { width: 8 }, { width: 28 }, { width: 14 }, { width: 14 }]
  encabezado(wa, 5)
  wa.addRow([])
  estiloCabecera(wa.addRow(['Fecha', 'Hora', 'Cliente', 'Método', 'Monto']))
  for (const a of d.abonos) {
    const { fecha, hora } = partirFecha(a.fecha)
    wa.addRow([fecha, hora, a.cliente, a.metodo === 'yape' ? 'Yape' : 'Efectivo', a.monto])
  }
  wa.getColumn('E').numFmt = SOLES

  const buffer = await wb.xlsx.writeBuffer()
  descargar(new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), nombreArchivo(d, 'xlsx'))
}

// =====================================================================
// PDF
// =====================================================================
export async function exportarPDF(d: DatosReporte): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const { autoTable } = await import('jspdf-autotable')
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' })
  const r = d.resumen
  const s = (n: number): string => `S/ ${n.toFixed(2)}`
  const gris: [number, number, number] = [55, 65, 81]
  const finY = (): number => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY

  doc.setFontSize(16)
  doc.text(`${d.negocio} · Reporte de ventas`, 14, 16)
  doc.setFontSize(9)
  doc.setTextColor(107, 114, 128)
  doc.text(`Periodo: ${periodo(d)}   ·   ${d.filtros}   ·   Generado: ${generado()}`, 14, 22)
  doc.setTextColor(0)

  // Resumen por tipo
  autoTable(doc, {
    startY: 28,
    head: [['Tipo', 'Pedidos', 'Total', 'Efectivo', 'Yape', 'Fiado']],
    body: r.porTipo.map(t => [t.nombre, String(t.pedidos), s(t.total), s(t.efectivo), s(t.yape), s(t.fiado)]),
    foot: [['TOTAL', String(r.pedidos), s(r.total), s(r.efectivo), s(r.yape), s(r.fiado)]],
    headStyles: { fillColor: gris }, footStyles: { fillColor: [229, 231, 235], textColor: 20 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' }, 4: { halign: 'right' }, 5: { halign: 'right' } },
    margin: { left: 14, right: 150 }, styles: { fontSize: 9 },
  })

  // Dinero recibido (al lado)
  autoTable(doc, {
    startY: 28,
    head: [['Dinero recibido', 'Efectivo', 'Yape', 'Total']],
    body: [
      ['Ventas cobradas', s(r.efectivo), s(r.yape), s(r.efectivo + r.yape)],
      ['Cobro de deudas (fiado)', s(r.abonosEfectivo), s(r.abonosYape), s(r.abonosEfectivo + r.abonosYape)],
    ],
    foot: [['TOTAL RECIBIDO', s(r.recibidoEfectivo), s(r.recibidoYape), s(r.recibidoTotal)]],
    headStyles: { fillColor: gris }, footStyles: { fillColor: [229, 231, 235], textColor: 20 },
    columnStyles: { 1: { halign: 'right' }, 2: { halign: 'right' }, 3: { halign: 'right' } },
    margin: { left: 155, right: 14 }, styles: { fontSize: 9 },
  })
  const yResumen = finY()
  doc.setFontSize(9)
  doc.text(`Quedó fiado en el periodo: ${s(r.fiado)}   ·   Ticket promedio: ${s(r.ticketPromedio)}`, 155, yResumen + 6)

  // Detalle
  autoTable(doc, {
    startY: Math.max(yResumen + 12, 80),
    head: [['Fecha', 'Hora', 'N°', 'Tipo', 'Mesa / Cliente', 'Mozo', 'Total', 'Efectivo', 'Yape', 'Fiado', 'Fiado a']],
    body: d.filas.map(f => {
      const { fecha, hora } = partirFecha(f.fecha)
      return [fecha, hora, String(f.numero), nombresTipo[f.tipo], f.destino, f.mozo, s(f.total),
        f.efectivo ? s(f.efectivo) : '', f.yape ? s(f.yape) : '', f.fiado ? s(f.fiado) : '', f.cliente_fiado]
    }),
    foot: [['TOTAL', '', '', '', '', '', s(r.total), s(r.efectivo), s(r.yape), s(r.fiado), '']],
    headStyles: { fillColor: gris }, footStyles: { fillColor: [229, 231, 235], textColor: 20 },
    columnStyles: { 6: { halign: 'right' }, 7: { halign: 'right' }, 8: { halign: 'right' }, 9: { halign: 'right' } },
    styles: { fontSize: 8 }, margin: { left: 14, right: 14 },
  })

  // Cobros de fiado
  if (d.abonos.length) {
    autoTable(doc, {
      startY: finY() + 8,
      head: [['Cobros de fiado', 'Hora', 'Cliente', 'Método', 'Monto']],
      body: d.abonos.map(a => {
        const { fecha, hora } = partirFecha(a.fecha)
        return [fecha, hora, a.cliente, a.metodo === 'yape' ? 'Yape' : 'Efectivo', s(a.monto)]
      }),
      headStyles: { fillColor: gris }, columnStyles: { 4: { halign: 'right' } },
      styles: { fontSize: 8 }, margin: { left: 14, right: 120 },
    })
  }

  // Número de página
  const paginas = doc.getNumberOfPages()
  for (let i = 1; i <= paginas; i++) {
    doc.setPage(i)
    doc.setFontSize(8)
    doc.setTextColor(150)
    doc.text(`Página ${i} de ${paginas}`, doc.internal.pageSize.getWidth() - 14, doc.internal.pageSize.getHeight() - 8, { align: 'right' })
  }

  doc.save(nombreArchivo(d, 'pdf'))
}
