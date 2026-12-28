import { cargarFuentesCarta } from './fuentesCarta'
import { soles } from './formato'

/**
 * "Exportar carta en foto": dibuja la carta del día en una imagen vertical de 1080 × 1920 (tamaño de estado de WhatsApp),
 * con el mismo estilo que la carta pública: crema, verde, precio en amarillo, títulos a mano y hojas de adorno.
 * Se dibuja directo en un canvas, sin librerías. Si hay muchos platos, achica las letras hasta que todo entre.
 */
export interface ItemFoto { nombre: string; precio: number; precioAntes?: number | null }
export interface DatosCartaFoto {
  negocio: string
  fecha: Date
  precioMenu: number
  entradas: string[]
  segundos: string[]
  categorias: { nombre: string; items: ItemFoto[] }[]
  telefono?: string | null
  horario?: string | null
}

const C = {
  crema: '#fbf3e4', papel: '#fffaf1', verde: '#1f4a2c', verdeMedio: '#3f6e35', hoja: '#7fa65a',
  oliva: '#b4c27f', amarillo: '#f5bb3a', amarilloSuave: '#f7cf6b', tinta: '#1d2a1f', suave: '#5a6857',
}
const ANCHO = 1080
const ALTO = 1920
const MARGEN = 64
const PIE = 210 // espacio fijo abajo para la despedida y los datos
const LETRA = 'Nunito, system-ui, sans-serif'
const MANO = 'Courgette, "Segoe Script", cursive'

/** Íconos de Lucide (24 × 24) para dibujarlos con trazo. */
const ICONOS: Record<string, string[]> = {
  gorro: [
    'M10 11v5', 'M14 11v5', 'M6 16h12',
    'M6 12.65c0-.457-.316-.844-.727-1.041A4 4 0 0 1 7.52 4.034a1.53 1.53 0 0 0 1.367-.547 4 4 0 0 1 6.225 0 1.53 1.53 0 0 0 1.367.547 4 4 0 0 1 2.248 7.575c-.411.197-.727.584-.727 1.04V19a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2z',
  ],
  campana: ['M3 20a1 1 0 0 1-1-1v-1a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v1a1 1 0 0 1-1 1Z', 'M20 16a8 8 0 1 0-16 0', 'M12 4v4', 'M10 4h4'],
  estrella: ['M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.12 2.12 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.12 2.12 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.12 2.12 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.12 2.12 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.12 2.12 0 0 0 1.597-1.16z'],
  corazon: ['M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5'],
  sopa: [
    'M4 12a1 1 0 0 0-.99 1.133A9 9 0 0 0 12 21a9 9 0 0 0 8.99-7.867A1 1 0 0 0 20 12z', 'M7 21h10', 'M19.5 12 22 6',
    'M11.248 3c.273.1.808.53.747 1.36-.05.83-.938 1.2-.989 2.02-.06.78.333 1.24.727 1.62',
    'M16.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.725 1.62',
    'M6.252 3c.268.1.794.53.745 1.36-.06.83-.923 1.2-.993 2.02-.05.78.338 1.24.735 1.62',
  ],
}

type Ctx = CanvasRenderingContext2D

function icono(ctx: Ctx, nombre: string, x: number, y: number, tam: number, color: string, relleno = false) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(tam / 24, tam / 24)
  ctx.lineWidth = 2
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  ctx.fillStyle = color
  for (const d of ICONOS[nombre]) {
    const p = new Path2D(d)
    if (relleno) ctx.fill(p)
    ctx.stroke(p)
  }
  ctx.restore()
}

function caja(ctx: Ctx, x: number, y: number, w: number, h: number, r: number) {
  r = Math.min(r, h / 2, w / 2)
  ctx.beginPath()
  ctx.moveTo(x + r, y)
  ctx.arcTo(x + w, y, x + w, y + h, r)
  ctx.arcTo(x + w, y + h, x, y + h, r)
  ctx.arcTo(x, y + h, x, y, r)
  ctx.arcTo(x, y, x + w, y, r)
  ctx.closePath()
}

/** Parte el texto en líneas que entran en `ancho`. */
function lineas(ctx: Ctx, texto: string, ancho: number): string[] {
  const res: string[] = []
  let actual = ''
  for (const palabra of texto.split(/\s+/)) {
    const prueba = actual ? `${actual} ${palabra}` : palabra
    if (ctx.measureText(prueba).width <= ancho || !actual) actual = prueba
    else { res.push(actual); actual = palabra }
  }
  if (actual) res.push(actual)
  return res
}

function hoja(ctx: Ctx, x: number, y: number, largo: number, giro: number, color: string) {
  ctx.save()
  ctx.translate(x, y)
  ctx.rotate((giro * Math.PI) / 180)
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.bezierCurveTo(largo * 0.3, -largo * 0.28, largo * 0.75, -largo * 0.24, largo, 0)
  ctx.bezierCurveTo(largo * 0.75, largo * 0.24, largo * 0.3, largo * 0.28, 0, 0)
  ctx.fillStyle = color
  ctx.fill()
  ctx.restore()
}

/** Rama de hojas que sale de una esquina. `sx`, `sy` = ±1 según la esquina. */
function rama(ctx: Ctx, x: number, y: number, sx: number, sy: number, tam: number) {
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(sx * (tam / 200), sy * (tam / 200))
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.quadraticCurveTo(90, 70, 170, 170)
  ctx.strokeStyle = C.verdeMedio
  ctx.lineWidth = 3
  ctx.stroke()
  const hojas: [number, number, number, number][] = [[20, 30, 20, 70], [45, 55, -40, 64], [60, 70, 35, 60], [90, 95, -30, 56], [105, 110, 45, 52], [130, 135, -20, 46], [145, 150, 55, 40]]
  hojas.forEach(([hx, hy, giro, largo], i) => hoja(ctx, hx, hy, largo, giro + (i % 2 ? -60 : 30), i % 2 ? C.hoja : C.verdeMedio))
  ctx.restore()
}

function fondo(ctx: Ctx, alto: number) {
  ctx.fillStyle = C.crema
  ctx.fillRect(0, 0, ANCHO, alto)
  // Sol amarillo arriba a la derecha
  const g = ctx.createRadialGradient(ANCHO - 30, 40, 40, ANCHO - 30, 40, 260)
  g.addColorStop(0, C.amarillo)
  g.addColorStop(0.7, C.amarilloSuave)
  g.addColorStop(1, 'rgba(247, 207, 107, 0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.arc(ANCHO - 30, 40, 260, 0, Math.PI * 2)
  ctx.fill()
  rama(ctx, -10, -10, 1, 1, 250)
  rama(ctx, -10, alto + 10, 1, -1, 190)
  rama(ctx, ANCHO + 10, alto + 10, -1, -1, 170)
}

/** Cinta verde con ícono y título a mano. Devuelve su alto. */
function cinta(ctx: Ctx, texto: string, ico: string, y: number, k: number, pintar: boolean): number {
  const alto = 96 * k
  ctx.font = `${58 * k}px ${MANO}`
  const tIco = 52 * k
  const ancho = Math.min(ANCHO - 2 * MARGEN, ctx.measureText(texto).width + tIco + 110 * k)
  if (pintar) {
    const x = (ANCHO - ancho) / 2
    ctx.fillStyle = C.verde
    caja(ctx, x, y, ancho, alto, 26 * k)
    ctx.fill()
    icono(ctx, ico, x + 40 * k, y + (alto - tIco) / 2, tIco, C.papel)
    ctx.fillStyle = C.papel
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(texto, x + 40 * k + tIco + 22 * k, y + alto / 2 + 2 * k)
  }
  return alto
}

/** Columna de vinetas (menú). Devuelve el alto. */
function vinetas(ctx: Ctx, titulo: string, ico: string, items: string[], x: number, y: number, ancho: number, k: number, pintar: boolean): number {
  let yy = y
  const tIco = 46 * k
  ctx.font = `900 ${40 * k}px ${LETRA}`
  if (pintar) {
    icono(ctx, ico, x, yy, tIco, C.verde)
    ctx.fillStyle = C.verde
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    ctx.fillText(titulo, x + tIco + 14 * k, yy + tIco / 2)
  }
  yy += tIco + 22 * k
  ctx.font = `600 ${36 * k}px ${LETRA}`
  const alto = 48 * k
  for (const item of items) {
    const ls = lineas(ctx, item, ancho - 40 * k)
    if (pintar) {
      ctx.fillStyle = C.verde
      ctx.beginPath()
      ctx.arc(x + 10 * k, yy + alto / 2, 6 * k, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = C.tinta
      ls.forEach((l, i) => ctx.fillText(l, x + 36 * k, yy + alto / 2 + i * alto))
    }
    yy += ls.length * alto
  }
  return yy - y
}

/** Una categoría de la carta complementaria. Devuelve su alto. */
function categoria(ctx: Ctx, cat: DatosCartaFoto['categorias'][number], x: number, y: number, ancho: number, k: number, pintar: boolean): number {
  let yy = y
  const tIco = 34 * k
  ctx.font = `${44 * k}px ${MANO}`
  const tituloLs = lineas(ctx, `${cat.nombre}:`, ancho - tIco - 12 * k)
  if (pintar) {
    icono(ctx, 'estrella', x, yy + 6 * k, tIco, C.verde, true)
    ctx.fillStyle = C.verde
    ctx.textBaseline = 'middle'
    ctx.textAlign = 'left'
    tituloLs.forEach((l, i) => ctx.fillText(l, x + tIco + 12 * k, yy + 24 * k + i * 54 * k))
  }
  yy += tituloLs.length * 54 * k + 14 * k
  const alto = 44 * k
  for (const it of cat.items) {
    ctx.font = `900 ${32 * k}px ${LETRA}`
    const precio = soles(it.precio)
    const wPrecio = ctx.measureText(precio).width
    ctx.font = `600 ${32 * k}px ${LETRA}`
    const ls = lineas(ctx, it.nombre, ancho - wPrecio - 46 * k)
    if (pintar) {
      ctx.fillStyle = C.hoja
      ctx.beginPath()
      ctx.arc(x + 8 * k, yy + alto / 2, 5 * k, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillStyle = C.tinta
      ctx.textAlign = 'left'
      ls.forEach((l, i) => ctx.fillText(l, x + 26 * k, yy + alto / 2 + i * alto))
      ctx.font = `900 ${32 * k}px ${LETRA}`
      ctx.fillStyle = C.verde
      ctx.textAlign = 'right'
      ctx.fillText(precio, x + ancho, yy + alto / 2)
      ctx.textAlign = 'left'
    }
    yy += ls.length * alto + 4 * k
  }
  return yy - y
}

/** Dibuja (o solo mide, con pintar = false) todo menos el pie. Devuelve dónde termina. */
function contenido(ctx: Ctx, d: DatosCartaFoto, k: number, pintar: boolean): number {
  let y = 70 * k
  const tGorro = 120 * k
  if (pintar) icono(ctx, 'gorro', (ANCHO - tGorro) / 2, y, tGorro, C.verde)
  y += tGorro + 6 * k

  // Nombre del negocio: se achica si es largo
  let tam = 88 * k
  ctx.font = `900 ${tam}px ${LETRA}`
  while (ctx.measureText(d.negocio).width > ANCHO - 2 * 190 && tam > 40) {
    tam -= 2
    ctx.font = `900 ${tam}px ${LETRA}`
  }
  if (pintar) {
    ctx.fillStyle = C.verde
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(d.negocio, ANCHO / 2, y + tam / 2)
  }
  y += tam + 18 * k

  // Fecha entre dos rayas
  const fecha = d.fecha.toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase()
  ctx.font = `800 ${32 * k}px ${LETRA}`
  if (pintar) {
    const w = ctx.measureText(fecha).width
    ctx.fillStyle = C.verde
    ctx.textAlign = 'center'
    ctx.fillText(fecha, ANCHO / 2, y + 18 * k)
    ctx.fillRect(ANCHO / 2 - w / 2 - 90 * k, y + 17 * k, 64 * k, 3 * k)
    ctx.fillRect(ANCHO / 2 + w / 2 + 26 * k, y + 17 * k, 64 * k, 3 * k)
    // "¡Buen provecho!" a mano, inclinado
    ctx.save()
    ctx.translate(ANCHO - 165, 118 * k)
    ctx.rotate(-0.17)
    ctx.font = `${42 * k}px ${MANO}`
    ctx.fillStyle = C.verde
    ctx.fillText('¡Buen', 0, -24 * k)
    ctx.fillText('Provecho!', 0, 26 * k)
    ctx.restore()
  }
  y += 70 * k

  const interior = ANCHO - 2 * MARGEN
  // ---------- Menú del día ----------
  if (d.entradas.length && d.segundos.length) {
    const hCinta = cinta(ctx, 'Menú del Día', 'campana', y, k, false)
    const yRec = y + hCinta / 2
    const colAncho = (interior - 3 * 40 * k) / 2
    const yCols = yRec + hCinta / 2 + 34 * k
    const h1 = vinetas(ctx, 'Entrada o Sopa:', 'sopa', d.entradas, MARGEN + 40 * k, yCols, colAncho, k, false)
    const h2 = vinetas(ctx, 'Segundos:', 'campana', d.segundos, MARGEN + 80 * k + colAncho, yCols, colAncho, k, false)
    const hCols = Math.max(h1, h2)
    const hPrecio = 84 * k
    const hRec = hCinta / 2 + 34 * k + hCols + 30 * k + hPrecio / 2
    if (pintar) {
      ctx.fillStyle = C.papel
      caja(ctx, MARGEN, yRec, interior, hRec, 34 * k)
      ctx.fill()
      ctx.strokeStyle = C.oliva
      ctx.lineWidth = 4 * k
      ctx.stroke()
      cinta(ctx, 'Menú del Día', 'campana', y, k, true)
      vinetas(ctx, 'Entrada o Sopa:', 'sopa', d.entradas, MARGEN + 40 * k, yCols, colAncho, k, true)
      vinetas(ctx, 'Segundos:', 'campana', d.segundos, MARGEN + 80 * k + colAncho, yCols, colAncho, k, true)
      ctx.fillStyle = C.oliva
      ctx.fillRect(MARGEN + 60 * k + colAncho - 1.5 * k, yCols, 3 * k, hCols)
      // Precio en la píldora amarilla, montada sobre el borde de abajo
      const texto = `Menú del Día:  ${soles(d.precioMenu)}`
      ctx.font = `900 ${46 * k}px ${LETRA}`
      const w = ctx.measureText(texto).width + 90 * k
      const yP = yRec + hRec - hPrecio / 2
      ctx.fillStyle = C.amarillo
      caja(ctx, (ANCHO - w) / 2, yP, w, hPrecio, hPrecio / 2)
      ctx.fill()
      ctx.fillStyle = C.verde
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(texto, ANCHO / 2, yP + hPrecio / 2 + 2 * k)
      // Rayitas a los lados del precio
      ctx.strokeStyle = C.verde
      ctx.lineWidth = 4 * k
      ctx.lineCap = 'round'
      for (const lado of [-1, 1]) {
        const xb = ANCHO / 2 + lado * (w / 2 + 30 * k)
        ctx.beginPath(); ctx.moveTo(xb, yP + 22 * k); ctx.lineTo(xb + lado * 26 * k, yP + 10 * k); ctx.stroke()
        ctx.beginPath(); ctx.moveTo(xb, yP + hPrecio - 22 * k); ctx.lineTo(xb + lado * 26 * k, yP + hPrecio - 10 * k); ctx.stroke()
      }
    }
    y = yRec + hRec + hPrecio / 2 + 46 * k
  }

  // ---------- Carta complementaria: dos columnas, cada categoría en la más corta ----------
  if (d.categorias.length) {
    const titulo = d.entradas.length && d.segundos.length ? 'Carta Complementaria' : 'Nuestra Carta'
    const hCinta = cinta(ctx, titulo, 'estrella', y, k, false)
    const yRec = y + hCinta / 2
    const yCols = yRec + hCinta / 2 + 34 * k
    const colAncho = (interior - 3 * 40 * k) / 2
    const xs = [MARGEN + 40 * k, MARGEN + 80 * k + colAncho]
    const posiciones: { x: number; y: number; c: DatosCartaFoto['categorias'][number] }[] = []
    const alturas = [0, 0]
    for (const c of d.categorias) {
      const h = categoria(ctx, c, 0, 0, colAncho, k, false)
      const col = alturas[0] <= alturas[1] ? 0 : 1
      posiciones.push({ x: xs[col], y: yCols + alturas[col], c })
      alturas[col] += h + 26 * k
    }
    const hCols = Math.max(...alturas) - 26 * k
    const hRec = hCinta / 2 + 34 * k + hCols + 34 * k
    if (pintar) {
      ctx.fillStyle = C.papel
      caja(ctx, MARGEN, yRec, interior, hRec, 34 * k)
      ctx.fill()
      ctx.strokeStyle = C.oliva
      ctx.lineWidth = 4 * k
      ctx.stroke()
      cinta(ctx, titulo, 'estrella', y, k, true)
      if (d.categorias.length > 1) {
        ctx.fillStyle = C.oliva
        ctx.fillRect(MARGEN + 60 * k + colAncho - 1.5 * k, yCols, 3 * k, hCols)
      }
      for (const p of posiciones) categoria(ctx, p.c, p.x, p.y, colAncho, k, true)
    }
    y = yRec + hRec
  }
  return y
}

function pie(ctx: Ctx, d: DatosCartaFoto, alto: number) {
  const y = alto - PIE
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const texto = 'Disfruta de nuestra deliciosa comida'
  let tam = 60
  ctx.font = `${tam}px ${MANO}`
  while (ctx.measureText(texto).width > ANCHO - 2 * 190 && tam > 34) ctx.font = `${(tam -= 2)}px ${MANO}`
  ctx.fillStyle = C.verde
  const w = ctx.measureText(texto).width
  ctx.fillText(texto, ANCHO / 2 - 24, y + 50)
  icono(ctx, 'corazon', ANCHO / 2 + w / 2 - 6, y + 28, 44, C.amarillo)
  // Trazo amarillo bajo la frase
  ctx.strokeStyle = C.amarillo
  ctx.lineWidth = 7
  ctx.lineCap = 'round'
  ctx.beginPath()
  ctx.moveTo(ANCHO / 2 - w / 2 + 40, y + 98)
  ctx.quadraticCurveTo(ANCHO / 2, y + 84, ANCHO / 2 + w / 2 - 60, y + 96)
  ctx.stroke()
  const datos = [d.telefono ? `Pedidos: ${d.telefono}` : '', d.horario ?? ''].filter(Boolean).join('   ·   ')
  if (datos) {
    ctx.font = `700 32px ${LETRA}`
    ctx.fillStyle = C.suave
    ctx.fillText(datos, ANCHO / 2, y + 150)
  }
}

/** Genera la imagen PNG de la carta del día. */
export async function generarCartaEnFoto(d: DatosCartaFoto): Promise<Blob> {
  await cargarFuentesCarta()
  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  canvas.width = ANCHO
  canvas.height = ALTO
  // Busca el tamaño de letra más grande con el que todo entra (mín. 55 %); si ni así entra, la imagen se alarga
  let k = 1
  while (k > 0.55 && contenido(ctx, d, k, false) > ALTO - PIE - 30) k -= 0.03
  const alto = Math.max(ALTO, Math.ceil(contenido(ctx, d, k, false) + PIE + 30))
  canvas.height = alto
  fondo(ctx, alto)
  contenido(ctx, d, k, true)
  pie(ctx, d, alto)
  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('No se pudo crear la imagen'))), 'image/png'))
}
