<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { listarElementos, listarMesasPlano, listarZonas, type ElementoSalon, type Mesa, type Zona } from '@/services/salon'
import { cambiarEntrega } from '@/services/despacho'
import { cambiarEstadoPlatos, listarPasada, platosCocina, type PedidoPasada } from '@/services/pasada'
import type { EstadoEntrega, PedidoItem } from '@/services/pedidos'
import { soles } from '@/utils/formato'
import { activarSonido, dingDong } from '@/utils/sonido'
import PlanoSalon from '@/components/plano/PlanoSalon.vue'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/**
 * Pasada (runner, docs/NEGOCIO.md §15). Pantalla completa con 3 pestañas:
 *  - Salón: plano grande + "Para llevar ahora" (platos listos, el más antiguo primero).
 *  - Delivery: En cocina → Listo para empacar → Con el repartidor → Entregado.
 *  - Recojo: En cocina → Listo para recoger → Entregado.
 * Un toque por acción, con 5 s para deshacer. Sonido cuando cocina termina un plato.
 */
const router = useRouter()
const { negocioActual, user, logout } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const pedidos = ref<PedidoPasada[]>([])
const zonas = ref<Zona[]>([])
const mesas = ref<Mesa[]>([])
const elementos = ref<ElementoSalon[]>([])
const cargando = ref(false)
/** Primera carga terminada: desde aquí ya no se muestra el esqueleto. */
const listo = ref(false)
const error = ref('')

type Tab = 'salon' | 'delivery' | 'recojo'
const tab = ref<Tab>((localStorage.getItem('rj-pasada-tab') as Tab) || 'salon')
watch(tab, t => localStorage.setItem('rj-pasada-tab', t))
const zonaSel = ref<string | null>(null)

// ---------- Sonido ----------
const sonido = ref(localStorage.getItem('rj-pasada-sonido') !== 'no')
function alternarSonido() {
  sonido.value = !sonido.value
  localStorage.setItem('rj-pasada-sonido', sonido.value ? 'si' : 'no')
  activarSonido()
  if (sonido.value) dingDong()
}

// ---------- Carga ----------
let listosConocidos: Set<string> | null = null
async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    const [ps, zs, ms, es] = await Promise.all([
      listarPasada(negocioId.value), listarZonas(negocioId.value), listarMesasPlano(negocioId.value), listarElementos(negocioId.value),
    ])
    const listos = new Set(ps.flatMap(p => p.platos.filter(i => i.estado === 'listo').map(i => i.id)))
    if (sonido.value && listosConocidos && [...listos].some(id => !listosConocidos!.has(id))) dingDong()
    listosConocidos = listos
    pedidos.value = ps
    zonas.value = zs
    mesas.value = ms
    elementos.value = es
    if (zonaSel.value === null && zs.length) zonaSel.value = zs[0]!.id
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar'
  } finally {
    listo.value = true
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['pedidos', 'pedido_items', 'mesas'], cargar)

const ahora = ref(Date.now())
const reloj = setInterval(() => { ahora.value = Date.now() }, 15_000)
onBeforeUnmount(() => clearInterval(reloj))
const minDesde = (iso: string): number => Math.max(0, Math.floor((ahora.value - new Date(iso).getTime()) / 60_000))
/** Desde que salió de cocina: verde < 2 min, amarillo 2–5, rojo > 5 (se enfría). */
const colorListo = (min: number): string => (min >= 5 ? 'error' : min >= 2 ? 'warning' : 'success')

// ---------- Deshacer ----------
const deshacer = ref<{ texto: string; accion: () => Promise<void> } | null>(null)
const avisoDeshacer = ref(false)
function conDeshacer(texto: string, accion: () => Promise<void>) {
  deshacer.value = { texto, accion }
  avisoDeshacer.value = true
}
async function ejecutarDeshacer() {
  const d = deshacer.value
  avisoDeshacer.value = false
  if (!d) return
  try { await d.accion(); await cargar() } catch (e) { error.value = e instanceof Error ? e.message : 'No se pudo deshacer' }
}

// =====================================================================
// SALÓN
// =====================================================================
const pedidosMesa = computed<PedidoPasada[]>(() => pedidos.value.filter(p => p.tipo === 'mesa'))

/** Platos listos para llevar a la mesa, agrupados por mesa (la mesa con el plato más antiguo primero). */
const porLlevar = computed(() => pedidosMesa.value
  .map(p => ({ pedido: p, listos: platosCocina(p).filter(i => i.estado === 'listo').sort((a, b) => a.updated_at.localeCompare(b.updated_at)) }))
  .filter(g => g.listos.length)
  .sort((a, b) => a.listos[0]!.updated_at.localeCompare(b.listos[0]!.updated_at)))
const totalPorLlevar = computed<number>(() => porLlevar.value.reduce((s, g) => s + g.listos.length, 0))

const infoPlano = computed(() => {
  const r: Record<string, { total: number; minutos: string; listos: number }> = {}
  for (const p of pedidosMesa.value) {
    if (!p.mesa_id) continue
    r[p.mesa_id] = { total: p.total, minutos: `${minDesde(p.created_at)} min`, listos: platosCocina(p).filter(i => i.estado === 'listo').length }
  }
  return r
})

async function llevar(items: PedidoItem[], mesa: string | null) {
  const ids = items.map(i => i.id)
  for (const i of items) i.estado = 'entregado' // se ve al instante
  try {
    await cambiarEstadoPlatos(ids, 'entregado')
    conDeshacer(`${ids.length === 1 ? items[0]!.nombre : `${ids.length} platos`} → Mesa ${mesa ?? '?'}`, () => cambiarEstadoPlatos(ids, 'listo'))
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo marcar'
    await cargar()
  }
}

// Detalle de una mesa (al tocarla en el plano)
const mesaAbierta = ref<Mesa | null>(null)
const pedidoMesaAbierta = computed<PedidoPasada | null>(() =>
  pedidosMesa.value.find(p => p.mesa_id === mesaAbierta.value?.id) ?? null)
const gruposMesa = computed(() => {
  const ps = pedidoMesaAbierta.value ? platosCocina(pedidoMesaAbierta.value) : []
  return [
    { titulo: 'Listos para llevar', color: 'success', items: ps.filter(i => i.estado === 'listo') },
    { titulo: 'En cocina', color: 'warning', items: ps.filter(i => ['pendiente', 'enviado', 'preparando'].includes(i.estado)) },
    { titulo: 'Entregados', color: 'secondary', items: ps.filter(i => i.estado === 'entregado') },
  ]
})

// =====================================================================
// DELIVERY y RECOJO
// =====================================================================
const columnas: Record<'delivery' | 'para_llevar', { estado: EstadoEntrega; titulo: string; icono: string; color: string }[]> = {
  delivery: [
    { estado: 'preparando', titulo: 'En cocina', icono: 'chef-hat', color: 'warning' },
    { estado: 'listo', titulo: 'Listo para empacar', icono: 'package', color: 'success' },
    { estado: 'en_camino', titulo: 'Con el repartidor', icono: 'motorbike', color: 'info' },
    { estado: 'entregado', titulo: 'Entregados hoy', icono: 'circle-check', color: 'secondary' },
  ],
  para_llevar: [
    { estado: 'preparando', titulo: 'En cocina', icono: 'chef-hat', color: 'warning' },
    { estado: 'listo', titulo: 'Listo para recoger', icono: 'bell-ring', color: 'success' },
    { estado: 'entregado', titulo: 'Entregados hoy', icono: 'circle-check', color: 'secondary' },
  ],
}
const deTipo = (t: 'delivery' | 'para_llevar', e: EstadoEntrega): PedidoPasada[] => {
  const xs = pedidos.value.filter(p => p.tipo === t && p.entrega_estado === e)
  return e === 'entregado' ? [...xs].reverse() : xs
}
const avance = (p: PedidoPasada): { listos: number; total: number } => {
  const ps = platosCocina(p)
  return { listos: ps.filter(i => i.estado === 'listo' || i.estado === 'entregado').length, total: ps.length }
}
const pendientesDelivery = computed<number>(() => deTipo('delivery', 'listo').length + deTipo('delivery', 'en_camino').length)
const pendientesRecojo = computed<number>(() => deTipo('para_llevar', 'listo').length)

const guardando = ref<string | null>(null)
async function mover(p: PedidoPasada, estado: EstadoEntrega) {
  const antes = p.entrega_estado ?? 'listo'
  guardando.value = p.id
  p.entrega_estado = estado
  try {
    await cambiarEntrega(p.id, estado)
    const textos: Partial<Record<EstadoEntrega, string>> = { en_camino: 'salió con el repartidor', entregado: 'entregado' }
    conDeshacer(`#${p.numero} ${textos[estado] ?? ''}`, () => cambiarEntrega(p.id, antes))
  } catch (e) {
    p.entrega_estado = antes
    error.value = e instanceof Error ? e.message : 'No se pudo actualizar'
  } finally {
    guardando.value = null
  }
}

const tel = (t: string | null): string => (t ?? '').replace(/\D/g, '')
const wa = (t: string | null, texto?: string): string => {
  const n = tel(t)
  return `https://wa.me/${n.length === 9 ? `51${n}` : n}${texto ? `?text=${encodeURIComponent(texto)}` : ''}`
}
/** Lo que pidió el cliente, una línea por producto: "2× Lomo saltado", "1× Menú: Sopa de casa + Arroz con pollo". */
function lineasPedido(p: PedidoPasada): string[] {
  const vivos = p.platos.filter(i => !i.es_descartable && i.estado !== 'anulado')
  return vivos.filter(i => !i.item_padre_id).map(i => {
    const nombre = i.es_menu
      ? `Menú: ${vivos.filter(h => h.item_padre_id === i.id).map(h => h.nombre).join(' + ') || i.nombre}`
      : i.nombre
    return `${i.cantidad}× ${nombre}`
  })
}
/** Mensaje de WhatsApp para avisar que el pedido de recojo está listo, con la lista de lo que pidió. */
const avisoListo = (p: PedidoPasada): string => {
  const lista = lineasPedido(p)
  const local = negocioActual.value?.negocio ?? 'el restaurante'
  return [
    `Hola${p.cliente_nombre ? ` ${p.cliente_nombre}` : ''}, en ${local} ya está listo tu pedido para recoger:`,
    ...lista.map(l => `• ${l}`),
    '',
    '¡Te esperamos!',
  ].join('\n')
}
const mapa = (d: string | null): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d ?? '')}`

async function salir() {
  await logout()
  router.push('/login')
}
</script>

<template>
  <div class="pasada">
    <!-- Encabezado -->
    <header class="pasada__header">
      <div class="d-flex align-center ga-2 me-4">
        <VIcon icon="hand-platter" color="primary" size="28" />
        <div>
          <div class="text-h6 font-weight-bold lh-1">Pasada</div>
          <div class="text-caption text-medium-emphasis">{{ negocioActual?.negocio }} · {{ user?.name }}</div>
        </div>
      </div>
      <VTabs v-model="tab" color="primary" class="flex-grow-1" height="60" show-arrows>
        <VTab value="salon" class="text-none text-subtitle-1">
          <VIcon icon="armchair" class="me-2" /> Salón
          <VBadge v-if="totalPorLlevar" :content="totalPorLlevar" color="success" inline />
        </VTab>
        <VTab value="delivery" class="text-none text-subtitle-1">
          <VIcon icon="motorbike" class="me-2" /> Delivery
          <VBadge v-if="pendientesDelivery" :content="pendientesDelivery" color="info" inline />
        </VTab>
        <VTab value="recojo" class="text-none text-subtitle-1">
          <VIcon icon="store" class="me-2" /> Recojo
          <VBadge v-if="pendientesRecojo" :content="pendientesRecojo" color="success" inline />
        </VTab>
      </VTabs>
      <VBtn :icon="sonido ? 'volume-2' : 'volume-x'" :color="sonido ? 'primary' : 'secondary'" variant="tonal" class="ms-2" :title="sonido ? 'Sonido activado' : 'Sin sonido'" @click="alternarSonido" />
      <VBtn icon="log-out" variant="text" class="ms-1" title="Salir" @click="salir" />
    </header>

    <ZAlert v-if="error" type="error" class="ma-3" closable @click:close="error = ''">{{ error }}</ZAlert>

    <div v-if="!listo" class="pa-3">
      <VRow>
        <VCol cols="12" md="8"><EsqueletoTarjetas tipo="grafico" :cantidad="1" cols="12" sm="12" md="12" lg="12" :alto="480" /></VCol>
        <VCol cols="12" md="4"><EsqueletoTarjetas tipo="lista" :cantidad="5" /></VCol>
      </VRow>
    </div>

    <VWindow v-else v-model="tab" class="pasada__cuerpo">
      <!-- ================= SALÓN ================= -->
      <VWindowItem value="salon">
        <VRow no-gutters>
          <VCol cols="12" md="8" class="pa-3">
            <VTabs v-if="zonas.length > 1" v-model="zonaSel" density="compact" color="primary" class="mb-2">
              <VTab v-for="z in zonas" :key="z.id" :value="z.id">{{ z.nombre }}</VTab>
            </VTabs>
            <PlanoSalon
              :negocio-id="negocioId" :zona-id="zonaSel" :mesas="mesas" :elementos="elementos" :info="infoPlano"
              alto="calc(100vh - 160px)" @abrir="m => (mesaAbierta = m)"
            />
          </VCol>

          <VCol cols="12" md="4" class="pa-3">
            <div class="d-flex align-center ga-2 mb-3">
              <VIcon icon="bell-ring" color="success" />
              <h5 class="text-h5">Para llevar ahora</h5>
              <VChip color="success" variant="flat" label>{{ totalPorLlevar }}</VChip>
            </div>
            <div class="pasada__lista">
              <VCard v-for="g in porLlevar" :key="g.pedido.id" class="mb-3" variant="outlined">
                <div class="d-flex align-center px-4 pt-3">
                  <span class="text-h5 font-weight-bold">Mesa {{ g.pedido.mesaNumero }}</span>
                  <VSpacer />
                  <VBtn v-if="g.listos.length > 1" color="success" variant="tonal" prepend-icon="check-check" @click="llevar(g.listos, g.pedido.mesaNumero)">
                    Llevé todo ({{ g.listos.length }})
                  </VBtn>
                </div>
                <VList class="py-1">
                  <VListItem v-for="i in g.listos" :key="i.id" class="py-2">
                    <VListItemTitle class="text-subtitle-1 font-weight-medium">
                      {{ i.cantidad > 1 ? `${i.cantidad}× ` : '' }}{{ i.nombre }}
                      <VChip v-if="i.item_padre_id" size="x-small" label class="ms-1">Menú</VChip>
                    </VListItemTitle>
                    <VListItemSubtitle v-if="i.nota" class="text-warning font-weight-medium">{{ i.nota }}</VListItemSubtitle>
                    <template #append>
                      <VChip :color="colorListo(minDesde(i.updated_at))" variant="flat" size="small" prepend-icon="clock" class="me-2">
                        {{ minDesde(i.updated_at) }} min
                      </VChip>
                      <VBtn color="success" size="large" icon="check" title="Llevado" @click="llevar([i], g.pedido.mesaNumero)" />
                    </template>
                  </VListItem>
                </VList>
              </VCard>
              <div v-if="!porLlevar.length" class="text-center text-medium-emphasis py-12">
                <VIcon icon="circle-check" size="48" class="mb-2" />
                <p class="text-h6 mb-0">Nada por llevar</p>
              </div>
            </div>
          </VCol>
        </VRow>
      </VWindowItem>

      <!-- ============ DELIVERY y RECOJO (mismo diseño) ============ -->
      <VWindowItem v-for="t in (['delivery', 'recojo'] as const)" :key="t" :value="t">
        <VRow class="pa-3">
          <VCol
            v-for="c in columnas[t === 'recojo' ? 'para_llevar' : 'delivery']" :key="c.estado"
            cols="12" :md="t === 'recojo' ? 4 : 3"
          >
            <div class="d-flex align-center ga-2 mb-3">
              <VIcon :icon="c.icono" :color="c.color" />
              <h6 class="text-h6">{{ c.titulo }}</h6>
              <VChip size="small" :color="c.color" label>{{ deTipo(t === 'recojo' ? 'para_llevar' : 'delivery', c.estado).length }}</VChip>
            </div>

            <VCard
              v-for="p in deTipo(t === 'recojo' ? 'para_llevar' : 'delivery', c.estado)" :key="p.id" class="mb-3"
              :variant="c.estado === 'listo' ? 'tonal' : 'outlined'" :color="c.estado === 'listo' ? 'success' : undefined"
            >
              <VCardText class="pa-4">
                <div class="d-flex align-center mb-1">
                  <span class="text-h5 font-weight-bold">#{{ p.numero }}</span>
                  <VSpacer />
                  <VChip v-if="p.estado === 'pagado'" color="success" size="small" variant="flat" label prepend-icon="check">Pagado</VChip>
                  <VChip v-else color="warning" size="small" variant="flat" label prepend-icon="banknote">
                    Cobrar {{ t === 'delivery' ? 'al entregar' : 'al recoger' }} {{ soles(p.total) }}
                  </VChip>
                </div>
                <div class="text-subtitle-1 font-weight-medium">{{ p.cliente_nombre || 'Sin nombre' }}</div>
                <template v-if="t === 'delivery'">
                  <div v-if="p.direccion_entrega" class="text-body-2 mt-1"><VIcon icon="map-pin" size="16" class="me-1" />{{ p.direccion_entrega }}</div>
                  <div v-if="p.referencia_entrega" class="text-caption text-medium-emphasis ms-5">{{ p.referencia_entrega }}</div>
                </template>

                <!-- Avance de cocina / checklist para empacar -->
                <div v-if="c.estado === 'preparando'" class="mt-3">
                  <div class="d-flex justify-space-between text-caption mb-1">
                    <span>Platos listos</span><span>{{ avance(p).listos }} de {{ avance(p).total }}</span>
                  </div>
                  <VProgressLinear :model-value="avance(p).total ? (avance(p).listos / avance(p).total) * 100 : 0" color="warning" rounded height="8" />
                </div>
                <div v-else-if="c.estado === 'listo'" class="mt-3">
                  <div v-for="i in platosCocina(p)" :key="i.id" class="d-flex align-center ga-2 text-body-2 py-1">
                    <VIcon icon="circle-check" size="16" color="success" />
                    <span>{{ i.cantidad > 1 ? `${i.cantidad}× ` : '' }}{{ i.nombre }}</span>
                    <span v-if="i.nota" class="text-caption text-warning">· {{ i.nota }}</span>
                  </div>
                </div>
                <div class="text-caption text-medium-emphasis mt-2">
                  {{ c.estado === 'entregado' ? 'Entregado' : `Pedido hace ${minDesde(p.created_at)} min` }}
                </div>
              </VCardText>

              <VCardActions v-if="c.estado !== 'entregado'" class="px-4 pb-4 pt-0 flex-wrap ga-2">
                <template v-if="tel(p.telefono_contacto)">
                  <VBtn :href="`tel:${tel(p.telefono_contacto)}`" icon="phone" variant="tonal" />
                  <VBtn
                    :href="wa(p.telefono_contacto, t === 'recojo' && c.estado === 'listo' ? avisoListo(p) : undefined)" target="_blank"
                    :prepend-icon="t === 'recojo' && c.estado === 'listo' ? 'message-circle' : undefined"
                    :icon="t === 'recojo' && c.estado === 'listo' ? undefined : 'message-circle'" variant="tonal"
                  >{{ t === 'recojo' && c.estado === 'listo' ? 'Avisar' : '' }}</VBtn>
                </template>
                <VBtn v-if="t === 'delivery' && p.direccion_entrega" :href="mapa(p.direccion_entrega)" target="_blank" icon="map" variant="tonal" />
                <VSpacer />
                <VBtn
                  v-if="t === 'delivery' && c.estado === 'listo'" color="info" size="large" prepend-icon="motorbike"
                  :loading="guardando === p.id" @click="mover(p, 'en_camino')"
                >Salió</VBtn>
                <VBtn
                  v-if="(t === 'recojo' && c.estado === 'listo') || c.estado === 'en_camino'" color="success" size="large" prepend-icon="check"
                  :loading="guardando === p.id" @click="mover(p, 'entregado')"
                >Entregado</VBtn>
              </VCardActions>
            </VCard>

            <p v-if="!deTipo(t === 'recojo' ? 'para_llevar' : 'delivery', c.estado).length" class="text-center text-medium-emphasis py-6">Nada aquí</p>
          </VCol>
        </VRow>
      </VWindowItem>
    </VWindow>

    <!-- Detalle de una mesa -->
    <ZDialog :model-value="!!mesaAbierta" :title="`Mesa ${mesaAbierta?.numero ?? ''}`" size="sm" closable @update:model-value="v => !v && (mesaAbierta = null)">
      <p v-if="!pedidoMesaAbierta" class="text-medium-emphasis">Mesa libre: sin pedido.</p>
      <template v-else>
        <div v-for="g in gruposMesa" :key="g.titulo" class="mb-4">
          <template v-if="g.items.length">
            <div class="d-flex align-center ga-2 mb-1">
              <span class="text-subtitle-2" :class="`text-${g.color}`">{{ g.titulo }}</span>
              <VChip size="x-small" :color="g.color" label>{{ g.items.length }}</VChip>
              <VSpacer />
              <VBtn v-if="g.color === 'success' && g.items.length > 1" size="small" color="success" variant="tonal" @click="llevar(g.items, mesaAbierta?.numero ?? null)">Llevé todo</VBtn>
            </div>
            <div v-for="i in g.items" :key="i.id" class="d-flex align-center ga-2 py-1">
              <span class="flex-grow-1">{{ i.cantidad > 1 ? `${i.cantidad}× ` : '' }}{{ i.nombre }} <span v-if="i.nota" class="text-caption text-warning">· {{ i.nota }}</span></span>
              <span v-if="g.color === 'warning'" class="text-caption">{{ minDesde(i.created_at) }} min</span>
              <VBtn v-if="g.color === 'success'" size="small" color="success" icon="check" @click="llevar([i], mesaAbierta?.numero ?? null)" />
            </div>
          </template>
        </div>
      </template>
    </ZDialog>

    <VSnackbar v-model="avisoDeshacer" :timeout="5000" color="success" location="bottom">
      {{ deshacer?.texto }}
      <template #actions><VBtn variant="text" @click="ejecutarDeshacer">Deshacer</VBtn></template>
    </VSnackbar>
  </div>
</template>

<style scoped>
.pasada { min-block-size: 100vh; background: rgb(var(--v-theme-background)); }
.pasada__header {
  position: sticky; inset-block-start: 0; z-index: 10; display: flex; align-items: center; padding: 4px 12px;
  background: rgb(var(--v-theme-surface)); border-block-end: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
}
.pasada__lista { max-block-size: calc(100vh - 150px); overflow-y: auto; padding-inline-end: 4px; }
.lh-1 { line-height: 1.1; }
</style>
