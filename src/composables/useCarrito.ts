import { computed, ref, type Ref } from 'vue'
import { precioVigente, type Producto } from '@/services/carta'
import type { ItemEnvio } from '@/services/pedidos'

/** Carrito del mozo (lo que aún no se envía a cocina). */
export interface LineaProducto {
  key: string
  tipo: 'producto'
  producto: Producto
  cantidad: number
  nota: string
}

export interface LineaMenu {
  key: string
  tipo: 'menu'
  entrada: Producto
  segundo: Producto
  cantidad: number
  /** Cada plato del menú lleva su propia nota para cocina. */
  notaEntrada: string
  notaSegundo: string
}

export type LineaCarrito = LineaProducto | LineaMenu

export function useCarrito(precioMenu: Ref<number>, precioDescartable: Ref<number>, paraLlevar: Ref<boolean>) {
  const lineas = ref<LineaCarrito[]>([])

  function sumar(key: string, crear: () => LineaCarrito) {
    const l = lineas.value.find(x => x.key === key)
    if (l) l.cantidad++
    else lineas.value.push(crear())
  }

  const agregarProducto = (p: Producto) =>
    sumar(`p:${p.id}`, () => ({ key: `p:${p.id}`, tipo: 'producto', producto: p, cantidad: 1, nota: '' }))

  const agregarMenu = (entrada: Producto, segundo: Producto) => {
    const key = `m:${entrada.id}:${segundo.id}`
    sumar(key, () => ({ key, tipo: 'menu', entrada, segundo, cantidad: 1, notaEntrada: '', notaSegundo: '' }))
  }

  function cambiarCantidad(key: string, delta: number) {
    const l = lineas.value.find(x => x.key === key)
    if (!l) return
    l.cantidad += delta
    if (l.cantidad <= 0) quitar(key)
  }

  const quitar = (key: string) => { lineas.value = lineas.value.filter(x => x.key !== key) }
  const vaciar = () => { lineas.value = [] }

  const precioLinea = (l: LineaCarrito): number => (l.tipo === 'menu' ? precioMenu.value : precioVigente(l.producto)) * l.cantidad

  /** Cantidad por producto (para mostrar el contador en su card). */
  const cantidades = computed<Record<string, number>>(() => {
    const r: Record<string, number> = {}
    for (const l of lineas.value) if (l.tipo === 'producto') r[l.producto.id] = (r[l.producto.id] ?? 0) + l.cantidad
    return r
  })

  /** Unidades de cada producto en el carrito, contando también los platos dentro de menús (para comparar con el stock). */
  const pedidas = computed<Record<string, number>>(() => {
    const r: Record<string, number> = {}
    for (const l of lineas.value) {
      for (const p of l.tipo === 'menu' ? [l.entrada, l.segundo] : [l.producto]) r[p.id] = (r[p.id] ?? 0) + l.cantidad
    }
    return r
  })

  const unidades = computed<number>(() => lineas.value.reduce((s, l) => s + l.cantidad, 0))
  const descartables = computed<number>(() => !paraLlevar.value ? 0 : lineas.value.reduce(
    (s, l) => s + (l.tipo === 'menu' || l.producto.lleva_descartable ? l.cantidad : 0), 0))
  const subtotal = computed<number>(() => lineas.value.reduce((s, l) => s + precioLinea(l), 0))
  const total = computed<number>(() => subtotal.value + descartables.value * precioDescartable.value)

  const paraEnvio = (): ItemEnvio[] => lineas.value.map(l => l.tipo === 'menu'
    ? { entrada_id: l.entrada.id, segundo_id: l.segundo.id, cantidad: l.cantidad, nota_entrada: l.notaEntrada.trim(), nota_segundo: l.notaSegundo.trim() }
    : { producto_id: l.producto.id, cantidad: l.cantidad, nota: l.nota.trim() })

  return {
    lineas, agregarProducto, agregarMenu, cambiarCantidad, quitar, vaciar,
    precioLinea, cantidades, pedidas, unidades, descartables, subtotal, total, paraEnvio,
  }
}
