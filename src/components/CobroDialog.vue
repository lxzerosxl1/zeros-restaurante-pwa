<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listarItems, nombreTipo, obtenerPedido, type PedidoItem } from '@/services/pedidos'
import {
  anularItem, cobrarPedido, listarDeudores, listarPagos, metodosPago,
  type MetodoPago, type PedidoCaja, type SaldoFiado,
} from '@/services/caja'
import { crearCliente, listarClientes, type Cliente } from '@/services/clientes'
import type { Negocio } from '@/services/negocio'
import { imprimirTicket, textoTicket } from '@/utils/ticket'
import { soles } from '@/utils/formato'
import { estadoParaCaja, estiloTipo, etiquetaPedido } from '@/utils/estilosPedido'

/**
 * Cobro de un pedido. Detalle simple tipo boleta (cantidad, producto, subtotal),
 * pago mixto con vuelto y "Fiado" a un cliente (docs/NEGOCIO.md §7).
 */
const props = defineProps<{ pedido: PedidoCaja | null; negocio: Negocio | null; cajaAbierta: boolean }>()
const open = defineModel<boolean>({ default: false })
/** cobrado: se cerró solo, sin la pantalla «Cobrado» (impresión apagada); el padre avisa con el monto. */
const emit = defineEmits<{ cambio: []; cobrado: [monto: number] }>()

interface LineaPago {
  metodo: MetodoPago
  monto: number | string
  recibido: number | string
  /** Fiado: cliente existente o nombre nuevo escrito. */
  cliente: Cliente | string | null
}

const items = ref<PedidoItem[]>([])
const total = ref(0)
const pagos = ref<LineaPago[]>([])
const clientes = ref<Cliente[]>([])
const deudas = ref<Record<string, number>>({})
const cargando = ref(false)
const cobrando = ref(false)
const cobrado = ref(false)
const editar = ref(false)
const error = ref('')
const itemAAnular = ref<PedidoItem | null>(null)
const autoImprimir = ref(localStorage.getItem('rj-auto-ticket') === 'si') // por defecto: no
watch(autoImprimir, v => localStorage.setItem('rj-auto-ticket', v ? 'si' : 'no'))

const num = (v: number | string): number => Math.round((Number(v) || 0) * 100) / 100

async function cargar() {
  if (!props.pedido) return
  cargando.value = true
  try {
    const [its, ped] = await Promise.all([listarItems(props.pedido.id), obtenerPedido(props.pedido.id)])
    items.value = its
    total.value = ped?.total ?? 0
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar'
  } finally {
    cargando.value = false
  }
}

async function cargarClientes() {
  if (!props.pedido) return
  try {
    const [cs, ds] = await Promise.all([listarClientes(props.pedido.negocio_id), listarDeudores(props.pedido.negocio_id)])
    clientes.value = cs
    deudas.value = Object.fromEntries(ds.map((d: SaldoFiado) => [d.cliente_id, d.saldo]))
  } catch { /* la lista de clientes es opcional para cobrar */ }
}

watch(open, async abierto => {
  if (!abierto) return
  error.value = ''
  cobrado.value = false
  editar.value = false
  await Promise.all([cargar(), cargarClientes()])
  pagos.value = [{ metodo: 'efectivo', monto: total.value, recibido: '', cliente: null }]
})

// ---------- Detalle (tipo boleta) ----------
const lineas = computed<PedidoItem[]>(() => items.value.filter(i => i.estado !== 'anulado' && !i.item_padre_id))
const cantidadItems = computed<number>(() => lineas.value.filter(i => !i.es_descartable).reduce((s, i) => s + i.cantidad, 0))

async function confirmarAnular() {
  if (!itemAAnular.value) return
  try {
    await anularItem(itemAAnular.value.id)
    itemAAnular.value = null
    await cargar()
    if (pagos.value.length === 1) pagos.value[0]!.monto = total.value
    emit('cambio')
    if (!lineas.value.some(i => !i.es_descartable)) open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo anular'
    itemAAnular.value = null
  }
}

// ---------- Pagos ----------
const suma = computed<number>(() => num(pagos.value.reduce((s, p) => s + num(p.monto), 0)))
const falta = computed<number>(() => num(total.value - suma.value))
const vuelto = (p: LineaPago): number => p.metodo === 'efectivo' && num(p.recibido) > num(p.monto) ? num(num(p.recibido) - num(p.monto)) : 0
const billetes = (p: LineaPago): number[] => [10, 20, 50, 100, 200].filter(b => b >= num(p.monto)).slice(0, 3)
const nombreCliente = (c: Cliente | string | null): string => (typeof c === 'string' ? c : c?.nombre ?? '').trim()
const deudaActual = (c: Cliente | string | null): number => (c && typeof c !== 'string' ? deudas.value[c.id] ?? 0 : 0)

const puedeCobrar = computed<boolean>(() =>
  props.cajaAbierta && total.value > 0 && Math.abs(falta.value) < 0.005
  && pagos.value.every(p => num(p.monto) > 0
    && (p.metodo !== 'efectivo' || !p.recibido || num(p.recibido) >= num(p.monto))
    && (p.metodo !== 'fiado' || !!nombreCliente(p.cliente))))

function agregarPago() {
  const usados = new Set(pagos.value.map(p => p.metodo))
  const metodo = metodosPago.find(m => !usados.has(m.value))?.value ?? 'efectivo'
  pagos.value.push({ metodo, monto: Math.max(falta.value, 0), recibido: '', cliente: null })
}

/** Si escribieron un nombre nuevo en Fiado, crea el cliente. */
async function clienteId(p: LineaPago): Promise<string | null> {
  if (p.metodo !== 'fiado' || !props.pedido) return null
  if (p.cliente && typeof p.cliente !== 'string') return p.cliente.id
  const nombre = nombreCliente(p.cliente)
  const existente = clientes.value.find(c => c.nombre.toLowerCase() === nombre.toLowerCase())
  if (existente) return existente.id
  const nuevo = await crearCliente(props.pedido.negocio_id, nombre)
  clientes.value.push(nuevo)
  return nuevo.id
}

async function cobrar() {
  if (!props.pedido || !puedeCobrar.value) return
  cobrando.value = true
  error.value = ''
  try {
    const lista = []
    for (const p of pagos.value) {
      lista.push({
        metodo: p.metodo,
        monto: num(p.monto),
        recibido: p.metodo === 'efectivo' && p.recibido ? num(p.recibido) : null,
        cliente_id: await clienteId(p),
      })
    }
    await cobrarPedido(props.pedido.id, lista)
    emit('cambio')
    if (autoImprimir.value) {
      // Con impresión: se muestra «Cobrado» con el botón para reimprimir
      cobrado.value = true
      await imprimir()
    } else {
      // Sin impresión: se cierra directo y el padre muestra un aviso
      emit('cobrado', total.value)
      open.value = false
    }
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cobrar'
  } finally {
    cobrando.value = false
  }
}

async function imprimir() {
  if (!props.pedido || !props.negocio) return
  const [its, pgs, ped] = await Promise.all([listarItems(props.pedido.id), listarPagos(props.pedido.id), obtenerPedido(props.pedido.id)])
  if (!ped) return
  imprimirTicket(textoTicket(props.negocio, { ...ped, mesaNumero: props.pedido.mesaNumero }, its, pgs))
}

const titulo = computed<string>(() => !props.pedido ? '' : props.pedido.tipo === 'mesa'
  ? `Mesa ${props.pedido.mesaNumero ?? ''} · #${props.pedido.numero}`
  : `${nombreTipo[props.pedido.tipo]} #${props.pedido.numero}${props.pedido.cliente_nombre ? ` · ${props.pedido.cliente_nombre}` : ''}`)
</script>

<template>
  <ZDialog v-model="open" :title="cobrado ? 'Cobrado' : 'Cobrar'" :subtitle="titulo" size="sm" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-3">{{ error }}</ZAlert>
    <ZAlert v-if="!cajaAbierta && !cobrado" type="warning" class="mb-3">Abre la caja para poder cobrar.</ZAlert>
    <VProgressLinear v-if="cargando" indeterminate color="primary" class="mb-2" />

    <!-- Cobrado -->
    <div v-if="cobrado" class="text-center py-6">
      <VAvatar color="success" variant="tonal" size="72" class="mb-3"><VIcon icon="circle-check" size="40" /></VAvatar>
      <h5 class="text-h5 mb-1">{{ soles(total) }} cobrado</h5>
      <p v-for="(p, i) in pagos.filter(x => vuelto(x) > 0)" :key="`v${i}`" class="text-h6 text-success mb-0">Vuelto: {{ soles(vuelto(p)) }}</p>
      <p v-for="(p, i) in pagos.filter(x => x.metodo === 'fiado')" :key="`f${i}`" class="text-body-1 text-warning mb-0">
        Fiado a {{ nombreCliente(p.cliente) }}: {{ soles(num(p.monto)) }}
      </p>
    </div>

    <template v-else>
      <!-- Tipo y estado del pedido -->
      <div v-if="pedido" class="d-flex flex-wrap ga-2 mb-4">
        <VChip :color="estiloTipo[pedido.tipo].color" variant="flat" label :prepend-icon="estiloTipo[pedido.tipo].icono">
          {{ etiquetaPedido(pedido) }}
        </VChip>
        <VChip :color="estadoParaCaja(pedido).color" variant="tonal" label :prepend-icon="estadoParaCaja(pedido).icono">
          {{ estadoParaCaja(pedido).texto }}
        </VChip>
        <VChip v-if="pedido.cliente_nombre" variant="outlined" label prepend-icon="user">{{ pedido.cliente_nombre }}</VChip>
      </div>

      <!-- Detalle tipo boleta -->
      <div class="seccion">Detalle</div>
      <div class="boleta">
        <div v-for="i in lineas" :key="i.id" class="boleta__fila">
          <span class="boleta__cant">{{ i.cantidad }}</span>
          <span class="boleta__nombre">{{ i.nombre }}</span>
          <span class="boleta__importe">{{ soles(i.precio_unitario * i.cantidad) }}</span>
          <VBtn
            v-if="editar && !i.es_descartable" icon="trash" size="x-small" variant="text" color="error"
            density="compact" title="Anular" @click="itemAAnular = i"
          />
        </div>
        <div class="boleta__total">
          <span>TOTAL <small class="text-medium-emphasis">({{ cantidadItems }} ítems)</small></span>
          <span>{{ soles(total) }}</span>
        </div>
        <div class="text-end">
          <VBtn size="x-small" variant="text" :color="editar ? 'primary' : 'secondary'" :prepend-icon="editar ? 'check' : 'pencil'" @click="editar = !editar">
            {{ editar ? 'Listo' : 'Anular ítems' }}
          </VBtn>
        </div>
      </div>

      <!-- Pagos -->
      <div class="seccion">Forma de pago</div>
      <div v-for="(p, i) in pagos" :key="i" class="pago">
        <div class="d-flex flex-wrap ga-2 mb-4">
          <VChip
            v-for="m in metodosPago" :key="m.value" :prepend-icon="m.icon" label size="small"
            :color="p.metodo === m.value ? (m.value === 'fiado' ? 'warning' : 'primary') : undefined"
            :variant="p.metodo === m.value ? 'flat' : 'outlined'" @click="p.metodo = m.value"
          >{{ m.title }}</VChip>
          <VSpacer />
          <VBtn v-if="pagos.length > 1" icon="x" size="x-small" variant="text" color="error" @click="pagos.splice(i, 1)" />
        </div>
        <VRow>
          <VCol :cols="p.metodo === 'efectivo' ? 6 : 12">
            <ZTextField v-model="p.monto" label="Monto" type="number" min="0" step="0.10" prefix="S/" hide-details />
          </VCol>
          <VCol v-if="p.metodo === 'efectivo'" cols="6">
            <ZTextField v-model="p.recibido" label="Recibido" type="number" min="0" step="0.10" prefix="S/" hide-details />
          </VCol>
          <VCol v-if="p.metodo === 'fiado'" cols="12">
            <ZCombobox
              v-model="p.cliente" :items="clientes" item-title="nombre" item-value="id" return-object
              label="Cliente que queda debiendo" placeholder="Busca o escribe un nombre nuevo" prepend-inner-icon="user"
              hide-details clearable
            />
            <div v-if="deudaActual(p.cliente) > 0" class="text-caption text-warning mt-2">
              Ya debe {{ soles(deudaActual(p.cliente)) }} · quedará en {{ soles(deudaActual(p.cliente) + num(p.monto)) }}
            </div>
            <div v-else-if="typeof p.cliente === 'string' && p.cliente.trim()" class="text-caption mt-2">Se registrará como cliente nuevo.</div>
          </VCol>
        </VRow>
        <div v-if="p.metodo === 'efectivo'" class="d-flex flex-wrap align-center ga-2 mt-4">
          <VChip size="small" @click="p.recibido = num(p.monto)">Exacto</VChip>
          <VChip v-for="b in billetes(p)" :key="b" size="small" @click="p.recibido = b">S/ {{ b }}</VChip>
          <VSpacer />
          <span v-if="vuelto(p) > 0" class="text-h6 text-success">Vuelto {{ soles(vuelto(p)) }}</span>
        </div>
      </div>

      <div class="d-flex align-center justify-space-between mt-2">
        <VBtn variant="text" prepend-icon="plus" size="small" :disabled="falta <= 0" @click="agregarPago">Otro método</VBtn>
        <span v-if="Math.abs(falta) >= 0.005" :class="falta > 0 ? 'text-warning' : 'text-error'" class="font-weight-medium">
          {{ falta > 0 ? `Falta ${soles(falta)}` : `Sobra ${soles(-falta)}` }}
        </span>
      </div>
      <VDivider class="my-4" />
      <ZSwitch v-model="autoImprimir" label="Imprimir ticket al cobrar" hide-details density="compact" />
    </template>

    <template #actions>
      <template v-if="cobrado">
        <VBtn variant="tonal" prepend-icon="printer" @click="imprimir">Imprimir ticket</VBtn>
        <VSpacer />
        <VBtn @click="open = false">Listo</VBtn>
      </template>
      <template v-else>
        <VSpacer />
        <VBtn variant="tonal" color="secondary" @click="open = false">Cancelar</VBtn>
        <VBtn color="success" prepend-icon="check" :loading="cobrando" :disabled="!puedeCobrar" @click="cobrar">
          Cobrar {{ soles(total) }}
        </VBtn>
      </template>
    </template>
  </ZDialog>

  <ZDialog :model-value="!!itemAAnular" title="¿Anular ítem?" size="sm" @update:model-value="v => !v && (itemAAnular = null)">
    Se quitará «{{ itemAAnular?.cantidad }} × {{ itemAAnular?.nombre }}» del pedido.
    <span v-if="itemAAnular?.es_menu">Se anulan también su entrada y su segundo.</span>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="itemAAnular = null">Cancelar</VBtn>
      <VBtn color="error" @click="confirmarAnular">Anular</VBtn>
    </template>
  </ZDialog>
</template>

<style scoped>
.seccion {
  font-size: 0.75rem; font-weight: 600; letter-spacing: 0.08em; text-transform: uppercase;
  color: rgba(var(--v-theme-on-surface), var(--v-medium-emphasis-opacity)); margin-block: 4px 8px;
}
.boleta {
  font-variant-numeric: tabular-nums; margin-block-end: 24px; padding: 4px 16px 12px;
  border-radius: 10px; background: rgba(var(--v-theme-on-surface), 0.04);
}
.boleta__fila {
  display: flex; align-items: center; gap: 12px; padding-block: 10px; font-size: 0.95rem;
  border-block-end: 1px dashed rgba(var(--v-border-color), var(--v-border-opacity));
}
.boleta__cant { min-inline-size: 28px; text-align: end; font-weight: 600; }
.boleta__nombre { flex: 1; min-inline-size: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.boleta__importe { text-align: end; white-space: nowrap; min-inline-size: 80px; }
.boleta__total {
  display: flex; justify-content: space-between; align-items: baseline; font-size: 1.35rem; font-weight: 700;
  margin-block-start: 12px; padding-block: 18px 8px;
  border-block-start: 2px solid rgba(var(--v-theme-on-surface), 0.6);
}
.pago {
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity)); border-radius: 10px;
  padding: 16px; margin-block-end: 16px;
}
</style>
