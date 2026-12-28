<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { obtenerNegocio, type Negocio } from '@/services/negocio'
import { listarItems } from '@/services/pedidos'
import {
  abrirCaja, cajaAbierta, cerrarCaja, listarCobrados, listarDeudores, listarPagos, listarPorCobrar,
  metodosAbono, metodosPago, registrarAbono, resumenCaja,
  type Caja, type MetodoPago, type PedidoCaja, type ResumenCaja, type SaldoFiado,
} from '@/services/caja'
import { imprimirTicket, textoTicket } from '@/utils/ticket'
import { soles } from '@/utils/formato'
import { estadoParaCaja, estiloTipo, etiquetaPedido, prioridadCaja } from '@/utils/estilosPedido'
import type { TipoPedido } from '@/services/pedidos'
import CobroDialog from '@/components/CobroDialog.vue'
import GastoDialog from '@/components/GastoDialog.vue'
import { listarCategoriasGasto, type CategoriaGasto } from '@/services/gastos'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/** Caja: abrir turno, cobrar pedidos (las mesas "por cobrar" primero), reimprimir y cerrar con arqueo. */
const { negocioActual, user } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const negocio = ref<Negocio | null>(null)
const caja = ref<Caja | null>(null)
const porCobrar = ref<PedidoCaja[]>([])
const cobrados = ref<PedidoCaja[]>([])
const resumen = ref<ResumenCaja | null>(null)
const deudores = ref<SaldoFiado[]>([])
const tab = ref<'cobrar' | 'cobrados' | 'fiados'>('cobrar')
const cargando = ref(false)
/** Primera carga terminada: desde aquí ya no se muestra el esqueleto. */
const listo = ref(false)
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }
const msg = (e: unknown, def: string): string => e instanceof Error ? e.message : def

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    const [neg, c, pc, ds] = await Promise.all([
      obtenerNegocio(negocioId.value), cajaAbierta(negocioId.value), listarPorCobrar(negocioId.value), listarDeudores(negocioId.value),
    ])
    negocio.value = neg
    deudores.value = ds
    caja.value = c
    porCobrar.value = pc
    ;[cobrados.value, resumen.value] = c ? await Promise.all([listarCobrados(c.id), resumenCaja(c)]) : [[], null]
  } catch (e) {
    avisar(msg(e, 'No se pudo cargar la caja'), 'error')
  } finally {
    listo.value = true
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['pedidos', 'pedido_items', 'mesas', 'pagos', 'abonos_fiado'], cargar)

// Mesas que pidieron la cuenta primero
// Filtro por tipo y orden: urgente (pidió cuenta / entregado sin cobrar) → listo → por antigüedad
const filtroTipo = ref<'todos' | TipoPedido>('todos')
const cuenta = (t: TipoPedido): number => porCobrar.value.filter(p => p.tipo === t).length
const filtros = computed(() => [
  { value: 'todos' as const, texto: 'Todos', icono: 'layers', color: 'primary', n: porCobrar.value.length },
  ...(['mesa', 'delivery', 'para_llevar'] as TipoPedido[]).map(t => ({ value: t, texto: estiloTipo[t].corto, icono: estiloTipo[t].icono, color: estiloTipo[t].color, n: cuenta(t) })),
])
const urgentes = computed<number>(() => porCobrar.value.filter(p => estadoParaCaja(p).urgente).length)
const ordenados = computed<PedidoCaja[]>(() => porCobrar.value
  .filter(p => filtroTipo.value === 'todos' || p.tipo === filtroTipo.value)
  .sort((a, b) => prioridadCaja(a) - prioridadCaja(b) || a.created_at.localeCompare(b.created_at)))

const ahora = ref(Date.now())
const reloj = setInterval(() => { ahora.value = Date.now() }, 30_000)
onBeforeUnmount(() => clearInterval(reloj))
const minutos = (iso: string): number => Math.max(0, Math.round((ahora.value - new Date(iso).getTime()) / 60_000))
const destino = (p: PedidoCaja): string => p.tipo === 'mesa'
  ? `Mesa ${p.mesaNumero ?? '?'}`
  : `${p.tipo === 'delivery' ? 'Delivery' : 'Recojo'}${p.cliente_nombre ? ` · ${p.cliente_nombre}` : ''}`
const hora = (iso: string): string => new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })

// ---------- Abrir caja ----------
const formAbrir = ref()
const montoInicial = ref<number | string>(0)
const abriendo = ref(false)
async function abrir() {
  if (!(await formAbrir.value.validate()).valid || !user.value) return
  abriendo.value = true
  try {
    await abrirCaja(negocioId.value, user.value.id, Number(montoInicial.value) || 0)
    avisar('Caja abierta')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo abrir la caja'), 'error') } finally { abriendo.value = false }
}

// ---------- Cobrar ----------
const dialogCobro = ref(false)
const pedidoSel = ref<PedidoCaja | null>(null)
function abrirCobro(p: PedidoCaja) {
  pedidoSel.value = p
  dialogCobro.value = true
}

async function reimprimir(p: PedidoCaja) {
  if (!negocio.value) return
  try {
    const [items, pagos] = await Promise.all([listarItems(p.id), listarPagos(p.id)])
    imprimirTicket(textoTicket(negocio.value, p, items, pagos))
  } catch (e) { avisar(msg(e, 'No se pudo imprimir'), 'error') }
}

// ---------- Gasto rápido desde caja ----------
const dialogGasto = ref(false)
const categoriasGasto = ref<CategoriaGasto[]>([])
async function nuevoGasto() {
  try { categoriasGasto.value = await listarCategoriasGasto(negocioId.value) } catch { /* se muestra vacío */ }
  dialogGasto.value = true
}

// ---------- Fiados ----------
const totalPendiente = computed<number>(() => deudores.value.reduce((s, d) => s + d.saldo, 0))
const fecha = (iso: string | null): string => iso ? new Date(iso).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' }) : ''
const deudorSel = ref<SaldoFiado | null>(null)
const abono = ref<{ monto: number | string; metodo: MetodoPago }>({ monto: 0, metodo: 'efectivo' })
const abonando = ref(false)

function cobrarDeuda(d: SaldoFiado) {
  deudorSel.value = d
  abono.value = { monto: d.saldo, metodo: 'efectivo' }
}

async function guardarAbono() {
  const d = deudorSel.value
  const monto = Math.round((Number(abono.value.monto) || 0) * 100) / 100
  if (!d || !caja.value || !user.value) return
  if (monto <= 0 || monto > d.saldo + 0.005) return avisar(`El monto debe estar entre S/ 0.10 y ${soles(d.saldo)}`, 'warning')
  abonando.value = true
  try {
    await registrarAbono({ negocioId: negocioId.value, clienteId: d.cliente_id, cajaId: caja.value.id, metodo: abono.value.metodo, monto, usuarioId: user.value.id })
    deudorSel.value = null
    avisar(`${d.nombre} pagó ${soles(monto)}`)
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo registrar el pago'), 'error') } finally { abonando.value = false }
}

// ---------- Cerrar caja ----------
const dialogCierre = ref(false)
const contado = ref<number | string>('')
const observacion = ref('')
const cerrando = ref(false)
const diferencia = computed<number>(() => (Number(contado.value) || 0) - (resumen.value?.efectivoEsperado ?? 0))

async function abrirCierre() {
  if (caja.value) resumen.value = await resumenCaja(caja.value)
  contado.value = ''
  observacion.value = ''
  dialogCierre.value = true
}

async function cerrar() {
  if (!caja.value || !user.value || contado.value === '') return
  cerrando.value = true
  try {
    await cerrarCaja(caja.value.id, user.value.id, Number(contado.value) || 0, observacion.value.trim() || null)
    dialogCierre.value = false
    avisar('Caja cerrada')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo cerrar la caja'), 'error') } finally { cerrando.value = false }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <!-- Caja cerrada: abrir -->
    <template v-if="!listo">
      <EsqueletoTarjetas :cantidad="4" cols="6" md="3" :alto="90" class="mb-4" />
      <EsqueletoTarjetas :cantidad="8" cols="12" sm="6" md="4" lg="3" :alto="120" />
    </template>

    <VRow v-else-if="!caja">
      <VCol cols="12" md="6">
        <VCard title="Abrir caja" subtitle="Cuenta el efectivo con el que empiezas el turno">
          <VCardText>
            <VForm ref="formAbrir" @submit.prevent="abrir">
              <ZTextField v-model="montoInicial" label="Efectivo inicial" type="number" min="0" step="0.10" prefix="S/" :rules="[requiredValidator]" autofocus />
              <VBtn type="submit" block size="large" class="mt-4" prepend-icon="lock-open" :loading="abriendo">Abrir caja</VBtn>
            </VForm>
          </VCardText>
        </VCard>
      </VCol>
      <VCol v-if="porCobrar.length" cols="12" md="6">
        <ZAlert type="info">Hay {{ porCobrar.length }} pedidos pendientes de cobro. Abre la caja para cobrarlos.</ZAlert>
      </VCol>
    </VRow>

    <!-- Caja abierta -->
    <template v-else-if="caja">
      <VRow class="mb-1">
        <VCol cols="6" md="3">
          <VCard><VCardText>
            <div class="text-caption">Ventas del turno</div>
            <div class="text-h5">{{ soles(resumen?.ventas ?? 0) }}</div>
          </VCardText></VCard>
        </VCol>
        <VCol cols="6" md="3">
          <VCard><VCardText>
            <div class="text-caption">Efectivo en caja</div>
            <div class="text-h5">{{ soles(resumen?.efectivoEsperado ?? 0) }}</div>
          </VCardText></VCard>
        </VCol>
        <VCol cols="6" md="3">
          <VCard><VCardText>
            <div class="text-caption">Pedidos cobrados</div>
            <div class="text-h5">{{ resumen?.pedidos ?? 0 }}</div>
          </VCardText></VCard>
        </VCol>
        <VCol cols="6" md="3">
          <VCard><VCardText>
            <div class="text-caption">Abierta desde {{ hora(caja.abierta_en) }}</div>
            <div class="d-flex flex-wrap ga-2 mt-1">
              <VBtn size="small" variant="tonal" prepend-icon="trending-down" @click="nuevoGasto">Gasto</VBtn>
              <VBtn size="small" color="error" variant="tonal" prepend-icon="lock" @click="abrirCierre">Cerrar caja</VBtn>
            </div>
          </VCardText></VCard>
        </VCol>
      </VRow>

      <VCard>
        <VTabs v-model="tab" color="primary">
          <VTab value="cobrar" prepend-icon="hand-coins">Por cobrar ({{ porCobrar.length }})</VTab>
          <VTab value="cobrados" prepend-icon="circle-check">Cobrados ({{ cobrados.length }})</VTab>
          <VTab value="fiados" prepend-icon="notebook-pen">Fiados ({{ deudores.length }})</VTab>
        </VTabs>
        <VDivider />
        <VProgressLinear v-if="cargando" indeterminate color="primary" />

        <VWindow v-model="tab">
          <VWindowItem value="cobrar">
            <VCardText>
              <!-- Filtro por tipo (con contador) -->
              <div class="d-flex flex-wrap align-center ga-2 mb-4">
                <VChip
                  v-for="f in filtros" :key="f.value" :prepend-icon="f.icono" label size="large"
                  :color="filtroTipo === f.value ? f.color : undefined" :variant="filtroTipo === f.value ? 'flat' : 'outlined'"
                  @click="filtroTipo = f.value"
                >{{ f.texto }} <strong class="ms-2">{{ f.n }}</strong></VChip>
                <VSpacer />
                <VChip v-if="urgentes" color="warning" variant="tonal" label prepend-icon="bell-ring">{{ urgentes }} por atender ya</VChip>
              </div>

              <VRow density="compact">
                <VCol v-for="p in ordenados" :key="p.id" cols="12" sm="6" md="4" lg="3">
                  <VCard
                    variant="outlined" class="h-100 cobro-card" :class="{ 'cobro-card--urgente': estadoParaCaja(p).urgente }"
                    @click="abrirCobro(p)"
                  >
                    <!-- Franja por tipo: mismo color que en Cocina -->
                    <div class="cobro-card__franja" :class="`bg-${estiloTipo[p.tipo].color}`">
                      <VIcon :icon="estiloTipo[p.tipo].icono" size="18" />
                      <span class="cobro-card__tipo">{{ etiquetaPedido(p) }}</span>
                      <VSpacer />
                      <span class="text-caption">#{{ p.numero }}</span>
                    </div>
                    <VCardText class="pa-4">
                      <div v-if="p.tipo !== 'mesa'" class="text-subtitle-1 font-weight-medium text-truncate mb-1">
                        {{ p.cliente_nombre || 'Sin nombre' }}
                      </div>
                      <VChip
                        :color="estadoParaCaja(p).color" variant="flat" size="small" label
                        :prepend-icon="estadoParaCaja(p).icono" class="mb-3"
                      >{{ estadoParaCaja(p).texto }}</VChip>
                      <div class="d-flex align-end justify-space-between">
                        <span class="text-h5 font-weight-bold">{{ soles(p.total) }}</span>
                        <span class="text-caption text-medium-emphasis d-flex align-center ga-1">
                          <VIcon icon="clock" size="14" />{{ hora(p.created_at) }} · {{ minutos(p.created_at) }} min
                        </span>
                      </div>
                    </VCardText>
                  </VCard>
                </VCol>
              </VRow>
              <p v-if="!ordenados.length" class="text-center text-medium-emphasis py-8 mb-0">
                {{ porCobrar.length ? 'No hay pedidos de este tipo por cobrar.' : 'No hay pedidos por cobrar.' }}
              </p>
            </VCardText>
          </VWindowItem>

          <VWindowItem value="cobrados">
            <VList lines="two">
              <VListItem v-for="p in cobrados" :key="p.id" :title="`${destino(p)} · #${p.numero}`" :subtitle="`${estiloTipo[p.tipo].texto} · ${hora(p.created_at)}`">
                <template #prepend>
                  <VAvatar :color="estiloTipo[p.tipo].color" variant="tonal" class="me-1"><VIcon :icon="estiloTipo[p.tipo].icono" /></VAvatar>
                </template>
                <template #append>
                  <VChip color="success" size="x-small" label prepend-icon="circle-check" class="me-2">Pagado</VChip>
                  <span class="me-2 font-weight-medium">{{ soles(p.total) }}</span>
                  <VBtn icon="printer" size="small" variant="text" title="Reimprimir ticket" @click="reimprimir(p)" />
                </template>
              </VListItem>
            </VList>
            <p v-if="!cobrados.length" class="text-center text-medium-emphasis py-8 mb-0">Aún no hay cobros en este turno.</p>
          </VWindowItem>

          <VWindowItem value="fiados">
            <VCardText v-if="deudores.length" class="d-flex justify-space-between align-center pb-0">
              <span class="text-body-1">Pendiente de cobro</span>
              <span class="text-h5 text-warning">{{ soles(totalPendiente) }}</span>
            </VCardText>
            <VList lines="two">
              <VListItem
                v-for="d in deudores" :key="d.cliente_id" :title="d.nombre"
                :subtitle="[d.telefono, d.ultimo ? `último fiado ${fecha(d.ultimo)}` : ''].filter(Boolean).join(' · ')"
              >
                <template #prepend>
                  <VAvatar color="warning" variant="tonal" class="me-1"><VIcon icon="notebook-pen" /></VAvatar>
                </template>
                <template #append>
                  <span class="me-3 font-weight-bold text-warning">{{ soles(d.saldo) }}</span>
                  <VBtn size="small" variant="tonal" color="success" @click="cobrarDeuda(d)">Cobrar</VBtn>
                </template>
              </VListItem>
            </VList>
            <p v-if="!deudores.length" class="text-center text-medium-emphasis py-8 mb-0">Nadie debe. 🎉</p>
          </VWindowItem>
        </VWindow>
      </VCard>
    </template>
  </template>

  <GastoDialog
    v-model="dialogGasto" :negocio-id="negocioId" :categorias="categoriasGasto" :caja-id="caja?.id ?? null"
    @guardado="m => { avisar(m); cargar() }"
  />

  <CobroDialog v-model="dialogCobro" :pedido="pedidoSel" :negocio="negocio" :caja-abierta="!!caja" @cambio="cargar" @cobrado="m => avisar(`${soles(m)} cobrado`)" />

  <!-- Cierre de caja -->
  <ZDialog v-model="dialogCierre" title="Cerrar caja" subtitle="Cuenta el efectivo y compáralo con lo esperado" size="sm" closable>
    <VList density="compact" class="py-0">
      <VListItem v-if="caja" title="Efectivo inicial" class="px-0"><template #append>{{ soles(caja.monto_inicial) }}</template></VListItem>
      <VListItem v-for="m in metodosPago" :key="m.value" :title="m.title" :prepend-icon="m.icon" class="px-0">
        <template #append>{{ soles(resumen?.porMetodo[m.value] ?? 0) }}</template>
      </VListItem>
      <VListItem title="Cobro de fiados (efectivo)" prepend-icon="hand-coins" class="px-0">
        <template #append>+ {{ soles(resumen?.abonosEfectivo ?? 0) }}</template>
      </VListItem>
      <VListItem title="Gastos pagados en efectivo de la caja" prepend-icon="minus" class="px-0">
        <template #append>− {{ soles(resumen?.gastosEfectivo ?? 0) }}</template>
      </VListItem>
    </VList>
    <VDivider class="my-2" />
    <div class="d-flex justify-space-between text-h6 mb-4"><span>Efectivo esperado</span><span>{{ soles(resumen?.efectivoEsperado ?? 0) }}</span></div>
    <ZTextField v-model="contado" label="Efectivo contado" type="number" min="0" step="0.10" prefix="S/" autofocus />
    <p v-if="contado !== ''" class="mt-2 font-weight-medium" :class="Math.abs(diferencia) < 0.005 ? 'text-success' : diferencia > 0 ? 'text-info' : 'text-error'">
      {{ Math.abs(diferencia) < 0.005 ? 'Cuadra exacto' : diferencia > 0 ? `Sobra ${soles(diferencia)}` : `Falta ${soles(-diferencia)}` }}
    </p>
    <ZTextarea v-model="observacion" label="Observación" rows="2" placeholder="Opcional" class="mt-2" />
    <ZAlert v-if="porCobrar.length" type="warning" class="mt-2">Quedan {{ porCobrar.length }} pedidos sin cobrar.</ZAlert>
    <div v-if="deudores.length" class="mt-3">
      <div class="d-flex justify-space-between font-weight-medium mb-1">
        <span><VIcon icon="notebook-pen" size="18" class="me-1" />Fiados pendientes</span>
        <span class="text-warning">{{ soles(totalPendiente) }}</span>
      </div>
      <div v-for="d in deudores" :key="d.cliente_id" class="d-flex justify-space-between text-body-2 ps-6">
        <span>{{ d.nombre }}</span><span>{{ soles(d.saldo) }}</span>
      </div>
    </div>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogCierre = false">Cancelar</VBtn>
      <VBtn color="error" :loading="cerrando" :disabled="contado === ''" @click="cerrar">Cerrar caja</VBtn>
    </template>
  </ZDialog>

  <!-- Cobrar deuda (fiado) -->
  <ZDialog :model-value="!!deudorSel" :title="`Cobrar deuda · ${deudorSel?.nombre ?? ''}`" size="sm" closable @update:model-value="v => !v && (deudorSel = null)">
    <ZAlert v-if="!caja" type="warning" class="mb-3">Abre la caja para registrar el pago.</ZAlert>
    <p class="mb-3">Debe <strong class="text-warning">{{ soles(deudorSel?.saldo ?? 0) }}</strong>. Puede pagar todo o una parte.</p>
    <div class="d-flex flex-wrap ga-1 mb-3">
      <VChip
        v-for="m in metodosAbono" :key="m.value" :prepend-icon="m.icon" label size="small"
        :color="abono.metodo === m.value ? 'primary' : undefined" :variant="abono.metodo === m.value ? 'flat' : 'outlined'"
        @click="abono.metodo = m.value"
      >{{ m.title }}</VChip>
    </div>
    <ZTextField v-model="abono.monto" label="Monto que paga" type="number" min="0" step="0.10" prefix="S/" autofocus />
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="deudorSel = null">Cancelar</VBtn>
      <VBtn color="success" :loading="abonando" :disabled="!caja" @click="guardarAbono">Registrar pago</VBtn>
    </template>
  </ZDialog>

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="3000">{{ aviso.text }}</VSnackbar>
</template>

<style scoped>
.cobro-card { overflow: hidden; transition: transform 0.12s, box-shadow 0.12s; }
.cobro-card:hover { transform: translateY(-2px); }
.cobro-card--urgente { border: 2px solid rgb(var(--v-theme-warning)) !important; background: rgba(var(--v-theme-warning), 0.07); }
.cobro-card__franja { display: flex; align-items: center; gap: 8px; padding: 8px 16px; }
.cobro-card__tipo { font-weight: 700; letter-spacing: 0.03em; text-transform: uppercase; }
</style>
