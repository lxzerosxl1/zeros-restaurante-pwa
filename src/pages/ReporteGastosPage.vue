<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useSession } from '@/composables/useSession'
import { listarCategoriasGasto, listarGastos, type CategoriaGasto, type Gasto } from '@/services/gastos'
import { soles } from '@/utils/formato'
import { isoFecha } from '@/utils/periodo'
import { fechaCorta } from '@/utils/resumenVentas'
import { exportarGastosExcel, exportarGastosPDF, metodoTexto, origenTexto, type DatosGastos } from '@/utils/exportarGastos'
import FiltroPeriodo from '@/components/FiltroPeriodo.vue'

/** Reporte de gastos (solo admin): análisis por categoría, proveedor, método y origen. Exporta Excel y PDF. */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const desde = ref(isoFecha(new Date()))
const hasta = ref(isoFecha(new Date()))
const categoriasSel = ref<string[] | null>([])
const metodo = ref<'todos' | 'efectivo' | 'yape'>('todos')
const origen = ref<'todos' | 'caja' | 'aparte'>('todos')
const proveedor = ref<string | null>('')

const gastos = ref<Gasto[]>([])
const categorias = ref<CategoriaGasto[]>([])
const cargando = ref(false)
const error = ref('')

const rango = computed(() => desde.value <= hasta.value ? { d: desde.value, h: hasta.value } : { d: hasta.value, h: desde.value })

async function cargar() {
  if (!negocioId.value || !desde.value || !hasta.value) return
  cargando.value = true
  error.value = ''
  try {
    ;[gastos.value, categorias.value] = await Promise.all([
      listarGastos(negocioId.value, rango.value.d, rango.value.h),
      listarCategoriasGasto(negocioId.value, true),
    ])
  } catch (e) { error.value = e instanceof Error ? e.message : 'No se pudo cargar' } finally { cargando.value = false }
}
watch([negocioId, desde, hasta], cargar, { immediate: true })

const filtrados = computed<Gasto[]>(() => {
  const q = (proveedor.value ?? '').trim().toLowerCase()
  return gastos.value.filter(g =>
    (!(categoriasSel.value ?? []).length || (g.categoria_id && (categoriasSel.value ?? []).includes(g.categoria_id)))
    && (metodo.value === 'todos' || (metodo.value === 'yape' ? g.metodo !== 'efectivo' : g.metodo === 'efectivo'))
    && (origen.value === 'todos' || (origen.value === 'caja' ? !!g.caja_id : !g.caja_id))
    && (!q || (g.proveedor ?? '').toLowerCase().includes(q) || (g.descripcion ?? '').toLowerCase().includes(q)))
})

// ---------- Resumen ----------
const total = computed<number>(() => filtrados.value.reduce((s, g) => s + g.monto, 0))
const deCaja = computed<number>(() => filtrados.value.filter(g => g.caja_id && g.metodo === 'efectivo').reduce((s, g) => s + g.monto, 0))
const aparte = computed<number>(() => total.value - deCaja.value)
const dias = computed<number>(() => Math.round((new Date(`${rango.value.h}T12:00`).getTime() - new Date(`${rango.value.d}T12:00`).getTime()) / 86_400_000) + 1)

function agrupar(clave: (g: Gasto) => string) {
  const m = new Map<string, { nombre: string; monto: number; cantidad: number }>()
  for (const g of filtrados.value) {
    const k = clave(g)
    const x = m.get(k) ?? { nombre: k, monto: 0, cantidad: 0 }
    x.monto += g.monto
    x.cantidad++
    m.set(k, x)
  }
  return [...m.values()].sort((a, b) => b.monto - a.monto)
}
const porCategoria = computed(() => agrupar(g => g.categoria).map(c => ({ ...c, porcentaje: total.value ? (c.monto / total.value) * 100 : 0 })))
const porProveedor = computed(() => agrupar(g => g.proveedor?.trim() || 'Sin proveedor'))
const iconoCat = (nombre: string): string => categorias.value.find(c => c.nombre === nombre)?.icono ?? 'receipt'

const textoFiltros = computed<string>(() => [
  (categoriasSel.value ?? []).length ? `Categorías: ${categorias.value.filter(c => (categoriasSel.value ?? []).includes(c.id)).map(c => c.nombre).join(', ')}` : 'Todas las categorías',
  metodo.value === 'todos' ? null : `Método: ${metodo.value === 'yape' ? 'Yape' : 'Efectivo'}`,
  origen.value === 'todos' ? null : origen.value === 'caja' ? 'Solo de caja' : 'Solo pagado aparte',
  (proveedor.value ?? '').trim() ? `Búsqueda: "${(proveedor.value ?? '').trim()}"` : null,
].filter(Boolean).join(' · '))

// ---------- Tabla y exportar ----------
const headers = [
  { title: 'Fecha', key: 'fecha', width: 110 },
  { title: 'Categoría', key: 'categoria' },
  { title: 'Detalle', key: 'descripcion' },
  { title: 'Proveedor', key: 'proveedor' },
  { title: 'Método', key: 'metodo' },
  { title: 'Origen', key: 'caja_id' },
  { title: 'Monto', key: 'monto', align: 'end' as const },
]

const exportando = ref<'' | 'excel' | 'pdf'>('')
async function exportar(tipo: 'excel' | 'pdf') {
  const d: DatosGastos = {
    negocio: negocioActual.value?.negocio ?? '', desde: rango.value.d, hasta: rango.value.h, filtros: textoFiltros.value,
    gastos: filtrados.value, porCategoria: porCategoria.value, porProveedor: porProveedor.value,
    total: total.value, deCaja: deCaja.value, aparte: aparte.value,
  }
  exportando.value = tipo
  try { await (tipo === 'excel' ? exportarGastosExcel(d) : exportarGastosPDF(d)) }
  catch (e) { error.value = e instanceof Error ? e.message : 'No se pudo exportar' }
  finally { exportando.value = '' }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Reporte de gastos</h4>
      <VSpacer />
      <VBtn color="success" variant="tonal" prepend-icon="file-spreadsheet" :loading="exportando === 'excel'" :disabled="cargando" @click="exportar('excel')">Excel</VBtn>
      <VBtn color="error" variant="tonal" prepend-icon="file-text" :loading="exportando === 'pdf'" :disabled="cargando" @click="exportar('pdf')">PDF</VBtn>
    </div>

    <!-- Filtros -->
    <VCard class="mb-4">
      <VCardText>
        <VRow>
          <VCol cols="12" md="6"><FiltroPeriodo v-model:desde="desde" v-model:hasta="hasta" /></VCol>
          <VCol cols="12" md="6" class="align-self-end">
            <ZSelect
              v-model="categoriasSel" :items="categorias" item-title="nombre" item-value="id" label="Categorías"
              multiple chips closable-chips clearable hide-details placeholder="Todas"
            />
          </VCol>
          <VCol cols="6" md="3">
            <ZSelect v-model="metodo" label="Método" hide-details
              :items="[{ title: 'Todos', value: 'todos' }, { title: 'Efectivo', value: 'efectivo' }, { title: 'Yape', value: 'yape' }]" />
          </VCol>
          <VCol cols="6" md="3">
            <ZSelect v-model="origen" label="Origen" hide-details
              :items="[{ title: 'Todos', value: 'todos' }, { title: 'De caja', value: 'caja' }, { title: 'Pagado aparte', value: 'aparte' }]" />
          </VCol>
          <VCol cols="12" md="6">
            <ZTextField v-model="proveedor" label="Proveedor o detalle" prepend-inner-icon="search" clearable hide-details />
          </VCol>
        </VRow>
      </VCardText>
      <VProgressLinear v-if="cargando" indeterminate color="primary" />
    </VCard>

    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>

    <!-- Resumen -->
    <VRow>
      <VCol cols="12" sm="6" lg="3"><ZStatHorizontal title="Total gastado" :value="soles(total)" icon="trending-down" color="error" /></VCol>
      <VCol cols="12" sm="6" lg="3"><ZStatHorizontal title="Salió de la caja (efectivo)" :value="soles(deCaja)" icon="wallet" color="warning" /></VCol>
      <VCol cols="12" sm="6" lg="3"><ZStatHorizontal title="Pagado aparte" :value="soles(aparte)" icon="landmark" color="info" /></VCol>
      <VCol cols="12" sm="6" lg="3"><ZStatHorizontal title="Promedio por día" :value="soles(dias ? total / dias : 0)" icon="calendar" color="secondary" /></VCol>
    </VRow>

    <VRow class="mt-1">
      <VCol cols="12" md="6">
        <VCard title="Por categoría" class="h-100">
          <VCardText>
            <div v-for="c in porCategoria" :key="c.nombre" class="mb-4">
              <div class="d-flex align-center ga-2 mb-1">
                <VIcon :icon="iconoCat(c.nombre)" size="18" color="primary" />
                <span class="text-body-2 flex-grow-1">{{ c.nombre }} <span class="text-medium-emphasis">· {{ c.cantidad }}</span></span>
                <span class="text-body-2 text-medium-emphasis me-2">{{ c.porcentaje.toFixed(1) }}%</span>
                <span class="text-body-2 font-weight-medium">{{ soles(c.monto) }}</span>
              </div>
              <VProgressLinear :model-value="c.porcentaje" color="primary" rounded height="6" />
            </div>
            <p v-if="!porCategoria.length" class="text-medium-emphasis mb-0">Sin gastos con estos filtros.</p>
          </VCardText>
        </VCard>
      </VCol>
      <VCol cols="12" md="6">
        <VCard title="Por proveedor" class="h-100">
          <VList density="compact">
            <VListItem v-for="p in porProveedor.slice(0, 10)" :key="p.nombre" :title="p.nombre" :subtitle="`${p.cantidad} gastos`">
              <template #append><span class="font-weight-medium">{{ soles(p.monto) }}</span></template>
            </VListItem>
          </VList>
          <VCardText v-if="!porProveedor.length" class="text-medium-emphasis">Sin datos.</VCardText>
        </VCard>
      </VCol>
    </VRow>

    <VCard class="mt-4" :title="`Detalle (${filtrados.length})`">
      <VDataTable :headers="headers" :items="filtrados" :items-per-page="25" density="compact" :loading="cargando" no-data-text="Sin gastos con estos filtros">
        <template #[`item.fecha`]="{ item }">{{ fechaCorta(item.fecha) }}</template>
        <template #[`item.metodo`]="{ item }">{{ metodoTexto(item) }}</template>
        <template #[`item.caja_id`]="{ item }">
          <VChip size="x-small" label :color="item.caja_id ? 'warning' : undefined">{{ origenTexto(item) }}</VChip>
        </template>
        <template #[`item.monto`]="{ item }"><span class="font-weight-medium">{{ soles(item.monto) }}</span></template>
      </VDataTable>
    </VCard>
  </template>
</template>
