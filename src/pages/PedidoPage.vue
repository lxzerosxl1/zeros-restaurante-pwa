<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { useCarrito } from '@/composables/useCarrito'
import { listarCategorias, listarProductos, stockDe, type Categoria, type Producto } from '@/services/carta'
import { obtenerNegocio, type Negocio } from '@/services/negocio'
import { cambiarEstadoMesa, obtenerMesa, type Mesa } from '@/services/salon'
import {
  enviarPedido, estadoItem, guardarEntrega, listarItems, marcarEntregado, nombreTipo, obtenerPedido, pedidoAbiertoDeMesa,
  type Pedido, type PedidoItem, type TipoPedido,
} from '@/services/pedidos'
import { soles } from '@/utils/formato'
import CatalogoMozo from '@/components/CatalogoMozo.vue'
import CobroDialog from '@/components/CobroDialog.vue'
import { ability } from '@/plugins/ability'
import { cajaAbierta, type PedidoCaja } from '@/services/caja'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'
import { listarClientesConocidos, type ClienteConocido } from '@/services/clientes'
import CambiarMesaDialog from '@/components/CambiarMesaDialog.vue'

/**
 * Toma de pedido del mozo. Abre con:
 *   /pedido?mesa=<id>            → pedido abierto de la mesa (o uno nuevo)
 *   /pedido?id=<id>              → un pedido existente
 *   /pedido?tipo=para_llevar     → nuevo recojo en local
 *   /pedido?tipo=delivery        → nuevo delivery (pide dirección y teléfono)
 */
const route = useRoute()
const router = useRouter()
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const categorias = ref<Categoria[]>([])
const productos = ref<Producto[]>([])
const negocio = ref<Negocio | null>(null)
const mesa = ref<Mesa | null>(null)
const pedido = ref<Pedido | null>(null)
const items = ref<PedidoItem[]>([])
const cargando = ref(false)
/** Primera carga de la carta terminada (antes: esqueleto en lugar de las categorías). */
const catalogoListo = ref(false)
const enviando = ref(false)
const hoja = ref(false)
const clienteNombre = ref('')

// ---------- Autocompletar del nombre (recojo y delivery) ----------
const conocidos = ref<ClienteConocido[]>([])
const cargandoConocidos = ref(false)
let conocidosCargados = false
const nombresConocidos = computed<string[]>(() => conocidos.value.map(c => c.nombre))
/** Se cargan una vez, la primera vez que se abre el carrito de un pedido para llevar nuevo. */
async function cargarConocidos() {
  if (conocidosCargados || !negocioId.value) return
  conocidosCargados = true
  cargandoConocidos.value = true
  try {
    conocidos.value = await listarClientesConocidos(negocioId.value)
  } catch {
    conocidosCargados = false // sin sugerencias: igual se puede escribir el nombre
  } finally {
    cargandoConocidos.value = false
  }
}
/** Al elegir un cliente conocido, llena teléfono y dirección si aún están vacíos (se pueden cambiar). */
function elegirCliente(v: string | null) {
  clienteNombre.value = v ?? '' // con la ✕ llega null
  const c = conocidos.value.find(x => x.nombre === v)
  if (!c) return
  entrega.value.telefono ||= c.telefono
  if (esDelivery.value) {
    entrega.value.direccion ||= c.direccion
    entrega.value.referencia ||= c.referencia
  }
}
const entrega = ref({ telefono: '', direccion: '', referencia: '' })
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }
const msg = (e: unknown, def: string): string => e instanceof Error ? e.message : def

const tipo = computed<TipoPedido>(() =>
  pedido.value?.tipo ?? (mesa.value ? 'mesa' : (route.query.tipo as TipoPedido) || 'para_llevar'))
const paraLlevar = computed<boolean>(() => tipo.value !== 'mesa')
const precioMenu = computed<number>(() => negocio.value?.precio_menu ?? 11)
const precioDescartable = computed<number>(() => negocio.value?.precio_descartable ?? 1)

const {
  lineas, agregarProducto, agregarMenu, cambiarCantidad, quitar, vaciar,
  precioLinea, cantidades, pedidas, unidades, descartables, total, paraEnvio,
} = useCarrito(precioMenu, precioDescartable, paraLlevar)
/** Barra del carrito (64 px + zona de gestos del iPhone) y botón del menú, ambos pegados abajo: CatalogoMozo los lee. */
const estiloBarras = computed(() => (lineas.value.length
  ? { '--alto-barra': 'calc(64px + env(safe-area-inset-bottom))', '--relleno-menu': '0px' }
  : { '--alto-barra': '0px', '--relleno-menu': 'env(safe-area-inset-bottom)' }))

// ---------- Carga ----------
async function cargarCatalogo() {
  if (!negocioId.value) return
  try {
    ;[categorias.value, productos.value, negocio.value] = await Promise.all([
      listarCategorias(negocioId.value), listarProductos(negocioId.value), obtenerNegocio(negocioId.value),
    ])
    catalogoListo.value = true
  } catch (e) { avisar(msg(e, 'No se pudo cargar la carta'), 'error') }
}

async function cargarPedido() {
  const q = route.query
  cargando.value = true
  try {
    if (q.id) {
      pedido.value = await obtenerPedido(String(q.id))
      mesa.value = pedido.value?.mesa_id ? await obtenerMesa(pedido.value.mesa_id) : null
    } else if (q.mesa) {
      mesa.value = await obtenerMesa(String(q.mesa))
      pedido.value = await pedidoAbiertoDeMesa(String(q.mesa))
    } else {
      mesa.value = null
      pedido.value = null
    }
    items.value = pedido.value ? await listarItems(pedido.value.id) : []
  } catch (e) {
    avisar(msg(e, 'No se pudo cargar el pedido'), 'error')
  } finally {
    cargando.value = false
  }
}

watch(negocioId, cargarCatalogo, { immediate: true })
watch(() => route.fullPath, () => { if (route.path === '/pedido') cargarPedido() }, { immediate: true })
useCambiosEnVivo(negocioId, ['pedidos', 'pedido_items', 'productos'], () => { cargarPedido(); cargarCatalogo() })

// ---------- Encabezado ----------
const esDelivery = computed<boolean>(() => tipo.value === 'delivery')
const titulo = computed<string>(() => mesa.value
  ? `Mesa ${mesa.value.numero}`
  : `${nombreTipo[tipo.value]}${pedido.value ? ` #${pedido.value.numero}` : ''}`)
const subtitulo = computed<string>(() => {
  const p = pedido.value
  if (!p) return 'Pedido nuevo'
  const partes = [p.cliente_nombre, p.tipo === 'delivery' ? p.direccion_entrega : null, p.tipo === 'delivery' ? p.telefono_contacto : null]
  return partes.filter(Boolean).join(' · ') || `Pedido #${p.numero}`
})

// ---------- Ya enviado ----------
const enviados = computed(() => items.value
  .filter(i => !i.item_padre_id && !i.es_descartable && i.estado !== 'anulado')
  .map(i => ({ item: i, hijos: i.es_menu ? items.value.filter(h => h.item_padre_id === i.id) : [] })))
const descartableEnviado = computed<PedidoItem | undefined>(() =>
  items.value.find(i => i.es_descartable && i.estado !== 'anulado'))
const listosPorEntregar = computed<number>(() => items.value.filter(i => i.estado === 'listo' && !i.es_menu).length)
const panel = ref<number[]>([])

async function entregar(i: PedidoItem) {
  try {
    await marcarEntregado(i.id)
    i.estado = 'entregado'
  } catch (e) { avisar(msg(e, 'No se pudo actualizar'), 'error') }
}

// ---------- Cambiar de mesa (admin y mozo; solo a mesas libres) ----------
const puedeCambiarMesa = computed<boolean>(() => ability.can({ action: 'manage', subject: 'Mesas' }))
const dialogMesa = ref(false)
async function mesaCambiada(nueva: Mesa) {
  avisar(`Pedido pasado a la Mesa ${nueva.numero}`)
  // La dirección pasa a ser la del pedido (ya no la de la mesa anterior); al cambiarla, la página se recarga sola
  if (pedido.value && route.query.id !== pedido.value.id) await router.replace({ path: '/pedido', query: { id: pedido.value.id } })
  else await cargarPedido()
}

async function pedirCuenta() {
  if (!mesa.value) return
  try {
    await cambiarEstadoMesa(mesa.value.id, 'por_cobrar')
    mesa.value.estado = 'por_cobrar'
    avisar('Mesa enviada a caja para cobrar')
  } catch (e) { avisar(msg(e, 'No se pudo actualizar'), 'error') }
}

// ---------- Cobrar aquí mismo (mozo-cajero, docs/NEGOCIO.md §15) ----------
const puedeCobrar = computed<boolean>(() => ability.can({ action: 'manage', subject: 'Caja' }))
const dialogCobro = ref(false)
const hayCaja = ref(false)
const pedidoCaja = computed<PedidoCaja | null>(() => pedido.value
  ? { ...pedido.value, mesaNumero: mesa.value?.numero ?? null, mesaEstado: mesa.value?.estado ?? null }
  : null)

async function abrirCobro() {
  if (lineas.value.length) return avisar('Primero envía lo que está en el carrito', 'warning')
  try { hayCaja.value = !!(await cajaAbierta(negocioId.value)) } catch { hayCaja.value = false }
  dialogCobro.value = true
}

// Al cerrar el cobro: si quedó pagado y era de mesa, volver a Mesas (la mesa ya está libre)
watch(dialogCobro, async abierto => {
  if (abierto || !pedido.value) return
  await cargarPedido()
  if (pedido.value?.estado === 'pagado' && pedido.value.tipo === 'mesa') router.push('/mesas')
})

watch(hoja, abierta => { if (abierta && paraLlevar.value && !pedido.value) cargarConocidos() })

// ---------- Enviar ----------
/** ¿El plato lo prepara cocina? (las gaseosas, por ejemplo, no). */
const vaACocina = (p: Producto): boolean => p.prepara_cocina !== false
/** Productos de la línea que piden más de lo que queda. Solo avisa: igual se puede enviar. */
function faltaStock(l: { tipo: 'menu'; entrada: Producto; segundo: Producto } | { tipo: 'producto'; producto: Producto }): string[] {
  return (l.tipo === 'menu' ? [l.entrada, l.segundo] : [l.producto]).flatMap(p => {
    const stock = stockDe(productos.value.find(x => x.id === p.id) ?? p) // el stock al día, no el de cuando se agregó
    if (stock == null || (pedidas.value[p.id] ?? 0) <= stock) return []
    const texto = stock <= 0 ? 'Sin stock' : stock === 1 ? 'Solo queda 1' : `Solo quedan ${stock}`
    return [l.tipo === 'menu' ? `${p.nombre}: ${texto.toLowerCase()}` : texto]
  })
}
const algoACocina = computed<boolean>(() =>
  lineas.value.some(l => (l.tipo === 'menu' ? vaACocina(l.entrada) || vaACocina(l.segundo) : vaACocina(l.producto))))

const faltaNombre = computed<boolean>(() => paraLlevar.value && !pedido.value && !clienteNombre.value.trim())

async function enviar() {
  if (!lineas.value.length) return
  if (faltaNombre.value) return avisar('Escribe el nombre del cliente', 'warning')
  const esNuevo = !pedido.value
  const conCocina = algoACocina.value
  enviando.value = true
  try {
    const id = await enviarPedido({
      negocioId: negocioId.value,
      pedidoId: pedido.value?.id ?? null,
      tipo: tipo.value,
      mesaId: mesa.value?.id ?? null,
      clienteNombre: clienteNombre.value.trim() || null,
      items: paraEnvio(),
    })
    if (esNuevo && paraLlevar.value && (entrega.value.telefono.trim() || entrega.value.direccion.trim())) await guardarEntrega(id, entrega.value)
    vaciar()
    hoja.value = false
    clienteNombre.value = ''
    entrega.value = { telefono: '', direccion: '', referencia: '' }
    avisar(conCocina ? 'Pedido enviado a cocina' : 'Pedido registrado')
    if (route.query.id !== id) await router.replace({ path: '/pedido', query: { id } })
    else await cargarPedido()
  } catch (e) {
    avisar(msg(e, 'No se pudo enviar el pedido'), 'error')
  } finally {
    enviando.value = false
  }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <div v-else class="pedido" :style="estiloBarras">
    <!-- Encabezado -->
    <VCard class="mb-4">
      <VCardItem>
        <template #prepend>
          <VBtn icon="arrow-left" variant="tonal" size="small" class="me-2" @click="router.push('/mesas')" />
        </template>
        <VCardTitle>{{ titulo }}</VCardTitle>
        <VCardSubtitle>{{ subtitulo }}</VCardSubtitle>
        <template #append>
          <div class="text-end">
            <div class="text-h6">{{ soles(pedido?.total ?? 0) }}</div>
            <VBtn
              v-if="puedeCobrar && pedido && pedido.estado !== 'pagado' && pedido.total > 0" size="small" color="success"
              prepend-icon="banknote" @click="abrirCobro"
            >Cobrar</VBtn>
            <VBtn
              v-else-if="mesa && pedido && mesa.estado !== 'por_cobrar'" size="small" variant="text" color="info"
              prepend-icon="receipt" @click="pedirCuenta"
            >Pedir cuenta</VBtn>
            <VChip v-else-if="mesa?.estado === 'por_cobrar'" color="info" size="small" label>Por cobrar</VChip>
            <VChip v-else-if="pedido?.estado === 'pagado'" color="success" size="small" label>Pagado</VChip>
            <div v-if="puedeCambiarMesa && mesa && pedido && !['pagado', 'anulado'].includes(pedido.estado)">
              <VBtn size="small" variant="text" prepend-icon="arrow-right-left" @click="dialogMesa = true">Cambiar de mesa</VBtn>
            </div>
          </div>
        </template>
      </VCardItem>
      <VProgressLinear v-if="cargando" indeterminate color="primary" />

      <!-- Lo que ya se envió a cocina -->
      <VExpansionPanels v-if="enviados.length" v-model="panel" variant="accordion" flat multiple>
        <VExpansionPanel :value="0">
          <VExpansionPanelTitle>
            <VIcon icon="list-checks" class="me-2" /> Ya enviado ({{ enviados.length }})
            <VChip v-if="listosPorEntregar" color="success" size="small" variant="flat" prepend-icon="bell-ring" class="ms-2">
              {{ listosPorEntregar }} listo
            </VChip>
          </VExpansionPanelTitle>
          <VExpansionPanelText>
            <VList density="compact" class="py-0">
              <template v-for="e in enviados" :key="e.item.id">
                <VListItem :title="`${e.item.cantidad} × ${e.item.nombre}`" :subtitle="e.item.nota ?? undefined" class="px-0">
                  <template #append>
                    <span class="me-2 text-body-2">{{ soles(e.item.precio_unitario * e.item.cantidad) }}</span>
                    <template v-if="!e.item.es_menu">
                      <VBtn v-if="e.item.estado === 'listo'" size="small" color="success" @click="entregar(e.item)">Entregar</VBtn>
                      <VChip v-else :color="estadoItem[e.item.estado].color" size="small" label>{{ estadoItem[e.item.estado].texto }}</VChip>
                    </template>
                  </template>
                </VListItem>
                <VListItem v-for="h in e.hijos" :key="h.id" :title="`↳ ${h.nombre}`" :subtitle="h.nota ?? undefined" class="ps-6 pe-0">
                  <template #append>
                    <VBtn v-if="h.estado === 'listo'" size="small" color="success" @click="entregar(h)">Entregar</VBtn>
                    <VChip v-else :color="estadoItem[h.estado].color" size="small" label>{{ estadoItem[h.estado].texto }}</VChip>
                  </template>
                </VListItem>
              </template>
              <VListItem
                v-if="descartableEnviado" class="px-0" prepend-icon="package"
                :title="`${descartableEnviado.cantidad} × ${descartableEnviado.nombre}`"
              >
                <template #append>
                  <span class="text-body-2">{{ soles(descartableEnviado.precio_unitario * descartableEnviado.cantidad) }}</span>
                </template>
              </VListItem>
            </VList>
          </VExpansionPanelText>
        </VExpansionPanel>
      </VExpansionPanels>
    </VCard>

    <!-- Catálogo en cards -->
    <EsqueletoTarjetas v-if="!catalogoListo" :cantidad="8" :alto="130" />
    <CatalogoMozo
      v-else
      :categorias="categorias" :productos="productos" :precio-menu="precioMenu" :cantidades="cantidades" :pedidas="pedidas"
      @agregar-producto="p => { agregarProducto(p); avisar(`+1 ${p.nombre}`) }"
      @agregar-menu="(e, s) => { agregarMenu(e, s); avisar('Menú agregado') }"
    />

    <!-- Barra del carrito -->
    <div v-if="lineas.length" class="pedido__barra">
      <VBtn block size="x-large" color="primary" rounded="0" class="text-none" @click="hoja = true">
        <VIcon icon="shopping-cart" class="me-2" />
        {{ unidades }} por enviar · {{ soles(total) }}
        <VIcon icon="chevron-up" class="ms-2" />
      </VBtn>
    </div>
  </div>

  <!-- Carrito -->
  <VBottomSheet v-model="hoja" inset>
    <VCard :title="algoACocina ? 'Por enviar a cocina' : 'Por registrar'">
      <template #append>
        <VBtn variant="text" color="error" size="small" prepend-icon="trash" @click="vaciar(); hoja = false">Vaciar</VBtn>
      </template>
      <VCardText class="pt-5" style="max-block-size: 60vh; overflow-y: auto">
        <template v-if="paraLlevar && !pedido">
          <!-- Autocompletar: clientes que ya pidieron para llevar o tienen fiado; al elegir, llena teléfono y dirección -->
          <ZCombobox
            :model-value="clienteNombre" :items="nombresConocidos" label="Nombre del cliente" placeholder="Busca o escribe un nombre"
            prepend-inner-icon="user" class="mb-3" :error="faltaNombre" :loading="cargandoConocidos" hide-details clearable
            auto-select-first @update:model-value="elegirCliente"
          />
          <ZTextField
            v-model="entrega.telefono" label="Teléfono (opcional)"
            type="tel" prepend-inner-icon="phone" class="mb-3" hide-details
          />
          <template v-if="esDelivery">
            <ZTextField v-model="entrega.direccion" label="Dirección de entrega (opcional)" prepend-inner-icon="map-pin" class="mb-3" hide-details />
            <ZTextField v-model="entrega.referencia" label="Referencia" placeholder="Frente al parque, puerta azul…" prepend-inner-icon="milestone" class="mb-3" hide-details />
          </template>
        </template>
        <div v-for="l in lineas" :key="l.key" class="mb-4">
          <div class="d-flex align-center ga-2">
            <div class="flex-grow-1">
              <div class="text-body-1 font-weight-medium">{{ l.tipo === 'menu' ? 'Menú' : l.producto.nombre }}</div>
              <div v-if="l.tipo === 'menu'" class="text-caption">{{ l.entrada.nombre }} + {{ l.segundo.nombre }}</div>
              <VChip v-else-if="!vaACocina(l.producto)" size="x-small" label color="info">
                {{ paraLlevar ? 'No va a cocina' : 'Llévalo tú' }}
              </VChip>
              <div v-for="t in faltaStock(l)" :key="t" class="text-caption font-weight-bold text-error">{{ t }}</div>
            </div>
            <VBtn icon="minus" size="x-small" variant="tonal" @click="cambiarCantidad(l.key, -1)" />
            <span class="text-body-1 font-weight-bold" style="min-inline-size: 20px; text-align: center">{{ l.cantidad }}</span>
            <VBtn icon="plus" size="x-small" variant="tonal" @click="cambiarCantidad(l.key, 1)" />
            <span class="text-body-2 text-no-wrap" style="min-inline-size: 72px; text-align: end">{{ soles(precioLinea(l)) }}</span>
            <VBtn icon="x" size="x-small" variant="text" color="error" @click="quitar(l.key)" />
          </div>
          <template v-if="l.tipo === 'menu'">
            <ZTextField
              v-model="l.notaEntrada" :placeholder="`Nota para ${l.entrada.nombre}`" prepend-inner-icon="soup"
              density="compact" hide-details class="mt-1"
            />
            <ZTextField
              v-model="l.notaSegundo" :placeholder="`Nota para ${l.segundo.nombre}`" prepend-inner-icon="utensils"
              density="compact" hide-details class="mt-1"
            />
          </template>
          <ZTextField v-else v-model="l.nota" :placeholder="vaACocina(l.producto) ? 'Nota para cocina (sin cebolla…)' : 'Nota (helada, sin helar…)'" density="compact" hide-details class="mt-1" />
        </div>
        <div v-if="descartables" class="d-flex justify-space-between text-body-2 mb-2">
          <span><VIcon icon="package" size="16" class="me-1" />{{ descartables }} × Descartable para llevar</span>
          <span>{{ soles(descartables * precioDescartable) }}</span>
        </div>
        <VDivider class="my-2" />
        <div class="d-flex justify-space-between text-h6">
          <span>Total a enviar</span><span>{{ soles(total) }}</span>
        </div>
      </VCardText>
      <VCardActions class="pa-4">
        <VBtn block size="large" variant="flat" color="primary" prepend-icon="send" :loading="enviando" @click="enviar">
          {{ algoACocina ? 'Enviar a cocina' : 'Registrar pedido' }}
        </VBtn>
      </VCardActions>
    </VCard>
  </VBottomSheet>

  <CambiarMesaDialog
    v-if="pedido && mesa" v-model="dialogMesa" :negocio-id="negocioId" :pedido-id="pedido.id" :mesa-actual="mesa"
    @cambiada="mesaCambiada"
  />

  <CobroDialog v-model="dialogCobro" :pedido="pedidoCaja" :negocio="negocio" :caja-abierta="hayCaja" @cambio="cargarPedido" @cobrado="m => avisar(`${soles(m)} cobrado`)" />

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="top" :timeout="1500">{{ aviso.text }}</VSnackbar>
</template>

<style scoped>
/* Espacio para que la barra del carrito y el botón del menú (CatalogoMozo) no tapen las últimas cards */
.pedido { padding-block-end: calc(var(--alto-barra) + 72px + var(--relleno-menu)); }
/* Pegada al borde inferior de la pantalla, de lado a lado; --v-layout-left/right = ancho del menú lateral (Vuetify).
   --alto-barra (alto del carrito, 0 sin él) lo usa CatalogoMozo para poner el botón del menú justo encima. */
.pedido__barra {
  position: fixed; z-index: 5;
  inset-block-end: 0;
  inset-inline-start: var(--v-layout-left, 0px);
  inset-inline-end: var(--v-layout-right, 0px);
  padding-block-end: env(safe-area-inset-bottom);
  background: rgb(var(--v-theme-primary));
}
</style>
