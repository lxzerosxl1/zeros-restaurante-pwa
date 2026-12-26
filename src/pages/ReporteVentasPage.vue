<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSession } from '@/composables/useSession'
import { obtenerReporteVentas, type ReporteVentas, type VentaFila } from '@/services/reportes'
import { soles } from '@/utils/formato'
import { isoFecha } from '@/utils/periodo'
import { nombresTipo, partirFecha, resumir } from '@/utils/resumenVentas'
import { exportarExcel, exportarPDF, type DatosReporte } from '@/utils/exportarReporte'
import FiltroPeriodo from '@/components/FiltroPeriodo.vue'

/**
 * Reportes (solo admin): ventas por fechas, tipo de pedido y método de pago (efectivo, Yape, fiado),
 * dinero realmente recibido y detalle por pedido. Exporta a Excel y PDF. (docs/NEGOCIO.md §13)
 */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

// ---------- Filtros ----------
const desde = ref(isoFecha(new Date()))
const hasta = ref(isoFecha(new Date()))
const tipos = ref<VentaFila['tipo'][] | null>([])          // vacío = todos
const metodo = ref<'todos' | 'efectivo' | 'yape' | 'fiado'>('todos')

// ---------- Datos ----------
const datos = ref<ReporteVentas>({ pedidos: [], abonos: [] })
const cargando = ref(false)
const error = ref('')

async function cargar() {
  if (!negocioId.value || !desde.value || !hasta.value) return
  const [a, b] = desde.value <= hasta.value ? [desde.value, hasta.value] : [hasta.value, desde.value]
  cargando.value = true
  error.value = ''
  try { datos.value = await obtenerReporteVentas(negocioId.value, a, b) }
  catch (e) { error.value = e instanceof Error ? e.message : 'No se pudo cargar el reporte' }
  finally { cargando.value = false }
}
watch([negocioId, desde, hasta], cargar, { immediate: true })

const filas = computed<VentaFila[]>(() => datos.value.pedidos.filter(f =>
  (!(tipos.value ?? []).length || (tipos.value ?? []).includes(f.tipo))
  && (metodo.value === 'todos' || f[metodo.value] > 0)))

// Los cobros de fiado no tienen tipo de pedido: se incluyen salvo que se filtre solo por "fiado"
const abonos = computed(() => (metodo.value === 'fiado' ? [] : datos.value.abonos
  .filter(a => metodo.value === 'todos' || a.metodo === metodo.value)))

const r = computed(() => resumir(filas.value, abonos.value))

const textoFiltros = computed<string>(() => [
  (tipos.value ?? []).length ? `Tipo: ${(tipos.value ?? []).map(t => nombresTipo[t]).join(', ')}` : 'Todos los tipos',
  metodo.value === 'todos' ? 'Todos los métodos' : `Método: ${metodo.value === 'yape' ? 'Yape' : metodo.value === 'fiado' ? 'Fiado' : 'Efectivo'}`,
].join(' · '))

// ---------- Tabla ----------
const headers = [
  { title: 'Fecha', key: 'fecha', width: 110 },
  { title: 'N°', key: 'numero', width: 70 },
  { title: 'Tipo', key: 'tipo' },
  { title: 'Mesa / Cliente', key: 'destino' },
  { title: 'Mozo', key: 'mozo' },
  { title: 'Total', key: 'total', align: 'end' as const },
  { title: 'Efectivo', key: 'efectivo', align: 'end' as const },
  { title: 'Yape', key: 'yape', align: 'end' as const },
  { title: 'Fiado', key: 'fiado', align: 'end' as const },
]
const iconoTipo: Record<VentaFila['tipo'], string> = { mesa: 'armchair', para_llevar: 'store', delivery: 'motorbike' }

// ---------- Exportar ----------
const exportando = ref<'' | 'excel' | 'pdf'>('')
const datosExport = (): DatosReporte => ({
  negocio: negocioActual.value?.negocio ?? '', desde: desde.value <= hasta.value ? desde.value : hasta.value,
  hasta: desde.value <= hasta.value ? hasta.value : desde.value, filtros: textoFiltros.value,
  resumen: r.value, filas: filas.value, abonos: abonos.value,
})
async function exportar(tipo: 'excel' | 'pdf') {
  exportando.value = tipo
  try { await (tipo === 'excel' ? exportarExcel(datosExport()) : exportarPDF(datosExport())) }
  catch (e) { error.value = e instanceof Error ? e.message : 'No se pudo exportar' }
  finally { exportando.value = '' }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <!-- Encabezado -->
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Reporte de ventas</h4>
      <VSpacer />
      <VBtn color="success" variant="tonal" prepend-icon="file-spreadsheet" :loading="exportando === 'excel'" :disabled="cargando" @click="exportar('excel')">Excel</VBtn>
      <VBtn color="error" variant="tonal" prepend-icon="file-text" :loading="exportando === 'pdf'" :disabled="cargando" @click="exportar('pdf')">PDF</VBtn>
    </div>

    <!-- Filtros -->
    <VCard class="mb-4">
      <VCardText>
        <VRow>
          <VCol cols="12" md="6">
            <FiltroPeriodo v-model:desde="desde" v-model:hasta="hasta" />
          </VCol>
          <VCol cols="12" md="3" class="align-self-end">
            <ZSelect
              v-model="tipos" label="Tipo de pedido" multiple chips closable-chips clearable hide-details placeholder="Todos"
              :items="[{ title: 'Mesa', value: 'mesa' }, { title: 'Recojo en local', value: 'para_llevar' }, { title: 'Delivery', value: 'delivery' }]"
            />
          </VCol>
          <VCol cols="12" md="3" class="align-self-end">
            <ZSelect
              v-model="metodo" label="Método de pago" hide-details
              :items="[{ title: 'Todos', value: 'todos' }, { title: 'Efectivo', value: 'efectivo' }, { title: 'Yape', value: 'yape' }, { title: 'Fiado', value: 'fiado' }]"
            />
          </VCol>
        </VRow>
      </VCardText>
      <VProgressLinear v-if="cargando" indeterminate color="primary" />
    </VCard>

    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>

    <!-- Resumen por método -->
    <VRow>
      <VCol cols="12" sm="6" lg="3">
        <ZStatHorizontal title="Total vendido" :value="soles(r.total)" icon="circle-dollar-sign" color="primary" />
      </VCol>
      <VCol cols="12" sm="6" lg="3">
        <ZStatHorizontal title="En efectivo" :value="soles(r.efectivo)" icon="banknote" color="success" />
      </VCol>
      <VCol cols="12" sm="6" lg="3">
        <ZStatHorizontal title="En Yape" :value="soles(r.yape)" icon="smartphone" color="info" />
      </VCol>
      <VCol cols="12" sm="6" lg="3">
        <ZStatHorizontal title="Quedó fiado" :value="soles(r.fiado)" icon="notebook-pen" color="warning" />
      </VCol>
    </VRow>

    <VRow class="mt-1">
      <!-- Por tipo × método -->
      <VCol cols="12" lg="7">
        <VCard title="Ventas por tipo de pedido" class="h-100">
          <VTable density="comfortable">
            <thead>
              <tr><th>Tipo</th><th class="text-end">Pedidos</th><th class="text-end">Total</th><th class="text-end">Efectivo</th><th class="text-end">Yape</th><th class="text-end">Fiado</th></tr>
            </thead>
            <tbody>
              <tr v-for="t in r.porTipo" :key="t.tipo">
                <td><VIcon :icon="iconoTipo[t.tipo]" size="18" class="me-2" />{{ t.nombre }}</td>
                <td class="text-end">{{ t.pedidos }}</td>
                <td class="text-end font-weight-medium">{{ soles(t.total) }}</td>
                <td class="text-end">{{ soles(t.efectivo) }}</td>
                <td class="text-end">{{ soles(t.yape) }}</td>
                <td class="text-end">{{ soles(t.fiado) }}</td>
              </tr>
            </tbody>
            <tfoot>
              <tr class="font-weight-bold">
                <td>Total</td><td class="text-end">{{ r.pedidos }}</td><td class="text-end">{{ soles(r.total) }}</td>
                <td class="text-end">{{ soles(r.efectivo) }}</td><td class="text-end">{{ soles(r.yape) }}</td><td class="text-end">{{ soles(r.fiado) }}</td>
              </tr>
            </tfoot>
          </VTable>
        </VCard>
      </VCol>

      <!-- Dinero recibido -->
      <VCol cols="12" lg="5">
        <VCard title="Dinero recibido" subtitle="Ventas cobradas + deudas de fiado cobradas en el periodo" class="h-100">
          <VTable density="comfortable">
            <thead><tr><th></th><th class="text-end">Efectivo</th><th class="text-end">Yape</th></tr></thead>
            <tbody>
              <tr><td>Ventas cobradas</td><td class="text-end">{{ soles(r.efectivo) }}</td><td class="text-end">{{ soles(r.yape) }}</td></tr>
              <tr><td>Cobro de fiados</td><td class="text-end">{{ soles(r.abonosEfectivo) }}</td><td class="text-end">{{ soles(r.abonosYape) }}</td></tr>
            </tbody>
            <tfoot>
              <tr class="font-weight-bold"><td>Total recibido</td><td class="text-end">{{ soles(r.recibidoEfectivo) }}</td><td class="text-end">{{ soles(r.recibidoYape) }}</td></tr>
            </tfoot>
          </VTable>
          <VCardText class="d-flex justify-space-between text-h6 pt-2">
            <span>Total</span><span class="text-success">{{ soles(r.recibidoTotal) }}</span>
          </VCardText>
          <VCardText class="pt-0 text-caption text-medium-emphasis">Ticket promedio: {{ soles(r.ticketPromedio) }}</VCardText>
        </VCard>
      </VCol>
    </VRow>

    <!-- Detalle -->
    <VCard class="mt-4" :title="`Detalle de ventas (${filas.length})`">
      <VDataTable :headers="headers" :items="filas" :items-per-page="25" density="compact" :loading="cargando" no-data-text="Sin ventas con estos filtros">
        <template #[`item.fecha`]="{ item }">
          {{ partirFecha(item.fecha).fecha }} <span class="text-medium-emphasis">{{ partirFecha(item.fecha).hora }}</span>
        </template>
        <template #[`item.tipo`]="{ item }">
          <VIcon :icon="iconoTipo[item.tipo]" size="16" class="me-1" />{{ nombresTipo[item.tipo] }}
        </template>
        <template #[`item.total`]="{ item }"><span class="font-weight-medium">{{ soles(item.total) }}</span></template>
        <template #[`item.efectivo`]="{ item }">{{ item.efectivo ? soles(item.efectivo) : '' }}</template>
        <template #[`item.yape`]="{ item }">{{ item.yape ? soles(item.yape) : '' }}</template>
        <template #[`item.fiado`]="{ item }">
          <span v-if="item.fiado" class="text-warning" :title="item.cliente_fiado">{{ soles(item.fiado) }}</span>
        </template>
      </VDataTable>
    </VCard>
  </template>
</template>
