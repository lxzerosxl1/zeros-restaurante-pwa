<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useChartColors, type EChartsOption } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { obtenerReporte, type Reporte } from '@/services/reportes'
import { nombreMetodo, type MetodoPago } from '@/services/caja'
import { nombreTipo } from '@/services/pedidos'
import { soles } from '@/utils/formato'
import { diasEntre, rangoAnterior, rangoDe, variacion, type Periodo } from '@/utils/periodo'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/** Dashboard del admin: ventas, ganancia, platos más vendidos, horas pico, métodos de pago, mozos y gastos. */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')
const colores = useChartColors()

const periodo = ref<Periodo>('hoy')
const desde = ref('')
const hasta = ref('')
const rango = computed(() => rangoDe(periodo.value, desde.value, hasta.value))
const etiquetaComparacion = computed<string>(() =>
  ({ hoy: 'vs. ayer', semana: 'vs. 7 días anteriores', mes: 'vs. periodo anterior', rango: 'vs. periodo anterior' })[periodo.value])

const r = ref<Reporte | null>(null)
const ant = ref<Reporte | null>(null)
const cargando = ref(false)
const error = ref('')

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  error.value = ''
  try {
    const previo = rangoAnterior(rango.value)
    ;[r.value, ant.value] = await Promise.all([
      obtenerReporte(negocioId.value, rango.value.desde, rango.value.hasta),
      obtenerReporte(negocioId.value, previo.desde, previo.hasta),
    ])
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar el reporte'
  } finally {
    cargando.value = false
  }
}
watch([negocioId, rango], cargar, { immediate: true })

// ---------- Indicadores ----------
const ganancia = (x: Reporte | null): number => (x ? x.ventas - x.gastos : 0)
const ticket = (x: Reporte | null): number => (x && x.pedidos ? x.ventas / x.pedidos : 0)
const stats = computed(() => {
  const a = r.value
  const b = ant.value
  return [
    { title: 'Ventas', value: soles(a?.ventas ?? 0), change: variacion(a?.ventas ?? 0, b?.ventas ?? 0), icon: 'circle-dollar-sign', color: 'primary' },
    { title: 'Ganancia (ventas − gastos)', value: soles(ganancia(a)), change: variacion(ganancia(a), ganancia(b)), icon: 'trending-up', color: ganancia(a) >= 0 ? 'success' : 'error' },
    { title: 'Pedidos cobrados', value: a?.pedidos ?? 0, change: variacion(a?.pedidos ?? 0, b?.pedidos ?? 0), icon: 'receipt', color: 'info' },
    { title: 'Ticket promedio', value: soles(ticket(a)), change: variacion(ticket(a), ticket(b)), icon: 'wallet', color: 'warning' },
  ]
})

// ---------- Gráficos ----------
const ejeTexto = computed(() => ({ color: colores.value.textMuted }))
const lineaEje = computed(() => ({ lineStyle: { color: colores.value.border } }))
const fechaCorta = (s: string): string => new Date(`${s}T12:00:00`).toLocaleDateString('es-PE', { day: '2-digit', month: 'short' })

const opcionDias = computed<EChartsOption>(() => {
  const c = colores.value
  const datos = r.value?.por_dia ?? []
  return {
    tooltip: { trigger: 'axis', valueFormatter: v => soles(Number(v)) },
    legend: { data: ['Ventas', 'Gastos'], textStyle: { color: c.text } },
    grid: { left: 8, right: 8, top: 40, bottom: 8, containLabel: true },
    xAxis: { type: 'category', data: datos.map(d => fechaCorta(d.dia)), axisLabel: ejeTexto.value, axisLine: lineaEje.value },
    yAxis: { type: 'value', axisLabel: { ...ejeTexto.value, formatter: (v: number) => `S/ ${v}` }, splitLine: lineaEje.value },
    series: [
      { name: 'Ventas', type: 'bar', data: datos.map(d => d.ventas), itemStyle: { color: c.primary, borderRadius: [6, 6, 0, 0] }, barMaxWidth: 28 },
      { name: 'Gastos', type: 'line', data: datos.map(d => d.gastos), smooth: true, itemStyle: { color: c.error }, lineStyle: { width: 3 } },
    ],
  }
})

const opcionHoras = computed<EChartsOption>(() => {
  const c = colores.value
  const datos = r.value?.por_hora ?? []
  const min = datos.length ? Math.min(...datos.map(d => d.hora)) : 8
  const max = datos.length ? Math.max(...datos.map(d => d.hora)) : 22
  const horas = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  const pico = datos.reduce((m, d) => Math.max(m, d.pedidos), 0)
  return {
    tooltip: { trigger: 'axis', formatter: (p: any) => `${p[0].name}<br/>${p[0].value} pedidos` },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    xAxis: { type: 'category', data: horas.map(h => `${h}:00`), axisLabel: ejeTexto.value, axisLine: lineaEje.value },
    yAxis: { type: 'value', minInterval: 1, axisLabel: ejeTexto.value, splitLine: lineaEje.value },
    series: [{
      type: 'bar', barMaxWidth: 24,
      data: horas.map(h => {
        const v = datos.find(d => d.hora === h)?.pedidos ?? 0
        return { value: v, itemStyle: { color: v === pico && v > 0 ? c.warning : c.alpha(c.primary, 0.75), borderRadius: [6, 6, 0, 0] } }
      }),
    }],
  }
})

const opcionTop = computed<EChartsOption>(() => {
  const c = colores.value
  const datos = [...(r.value?.top ?? [])].reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 8, right: 32, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: 'value', minInterval: 1, axisLabel: ejeTexto.value, splitLine: lineaEje.value },
    yAxis: { type: 'category', data: datos.map(d => d.nombre), axisLabel: { ...ejeTexto.value, width: 120, overflow: 'truncate' } },
    series: [{
      type: 'bar', barMaxWidth: 18, label: { show: true, position: 'right', color: c.text },
      data: datos.map(d => ({ value: d.cantidad, itemStyle: { color: d.de_menu ? c.success : c.primary, borderRadius: [0, 6, 6, 0] } })),
    }],
  }
})

const opcionMetodos = computed<EChartsOption>(() => {
  const c = colores.value
  const paleta: Record<string, string> = { efectivo: c.success, yape: c.primary, fiado: c.warning }
  const datos = r.value?.por_metodo ?? []
  return {
    tooltip: { trigger: 'item', valueFormatter: v => soles(Number(v)) },
    legend: { bottom: 0, textStyle: { color: c.text } },
    series: [{
      type: 'pie', radius: ['50%', '75%'], center: ['50%', '45%'], label: { show: false },
      itemStyle: { borderColor: c.surface, borderWidth: 3, borderRadius: 6 },
      data: datos.map(d => ({ name: nombreMetodo(d.metodo as MetodoPago), value: d.monto, itemStyle: { color: paleta[d.metodo] ?? c.info } })),
    }],
  }
})

const iconoTipo: Record<string, string> = { mesa: 'armchair', para_llevar: 'store', delivery: 'motorbike' }
const maxMozo = computed<number>(() => Math.max(1, ...(r.value?.por_mozo ?? []).map(m => m.ventas)))
const sinVentas = computed<boolean>(() => !!r.value && r.value.pedidos === 0)
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <!-- Encabezado y periodo -->
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Dashboard</h4>
      <VSpacer />
      <VBtnToggle v-model="periodo" mandatory color="primary" variant="outlined" density="comfortable" divided>
        <VBtn value="hoy">Hoy</VBtn>
        <VBtn value="semana">7 días</VBtn>
        <VBtn value="mes">Mes</VBtn>
        <VBtn value="rango" icon="calendar" />
      </VBtnToggle>
      <VBtn icon="refresh-cw" variant="text" :loading="cargando" @click="cargar" />
    </div>
    <div v-if="periodo === 'rango'" class="d-flex flex-wrap ga-2 mb-4">
      <ZTextField v-model="desde" type="date" label="Desde" density="compact" hide-details style="max-inline-size: 180px" />
      <ZTextField v-model="hasta" type="date" label="Hasta" density="compact" hide-details style="max-inline-size: 180px" />
    </div>

    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>

    <template v-if="!r && cargando">
      <EsqueletoTarjetas :cantidad="4" cols="12" sm="6" lg="3" :alto="90" class="mb-4" />
      <EsqueletoTarjetas tipo="grafico" :cantidad="2" cols="12" sm="12" md="6" lg="6" :alto="300" />
    </template>

    <template v-else>

    <!-- Indicadores -->
    <VRow>
      <VCol v-for="s in stats" :key="s.title" cols="12" sm="6" lg="3">
        <ZStatHorizontal :title="s.title" :value="s.value" :change="s.change" :icon="s.icon" :color="s.color" />
      </VCol>
    </VRow>
    <p class="text-caption text-medium-emphasis mt-1 mb-4">Variación {{ etiquetaComparacion }} · ventas = pedidos cobrados (incluye fiado).</p>

    <VRow>
      <VCol cols="6" md="3">
        <VCard><VCardText class="d-flex align-center ga-3">
          <VAvatar color="success" variant="tonal" rounded><VIcon icon="soup" /></VAvatar>
          <div><div class="text-caption">Menús vendidos</div><div class="text-h6">{{ r?.menus ?? 0 }}</div></div>
        </VCardText></VCard>
      </VCol>
      <VCol cols="6" md="3">
        <VCard><VCardText class="d-flex align-center ga-3">
          <VAvatar color="error" variant="tonal" rounded><VIcon icon="trending-down" /></VAvatar>
          <div><div class="text-caption">Gastos</div><div class="text-h6">{{ soles(r?.gastos ?? 0) }}</div></div>
        </VCardText></VCard>
      </VCol>
      <VCol cols="6" md="3">
        <VCard><VCardText class="d-flex align-center ga-3">
          <VAvatar color="info" variant="tonal" rounded><VIcon icon="package" /></VAvatar>
          <div><div class="text-caption">Descartables</div><div class="text-h6">{{ soles(r?.descartables ?? 0) }}</div></div>
        </VCardText></VCard>
      </VCol>
      <VCol cols="6" md="3">
        <VCard :to="'/caja'"><VCardText class="d-flex align-center ga-3">
          <VAvatar color="warning" variant="tonal" rounded><VIcon icon="notebook-pen" /></VAvatar>
          <div><div class="text-caption">Fiado pendiente (total)</div><div class="text-h6">{{ soles(r?.fiado_pendiente ?? 0) }}</div></div>
        </VCardText></VCard>
      </VCol>
    </VRow>

    <ZAlert v-if="sinVentas && !cargando" type="info" class="mt-4">No hay ventas cobradas en este periodo.</ZAlert>

    <VRow class="mt-1">
      <!-- Ventas vs gastos por día (si el periodo tiene más de un día) -->
      <VCol v-if="diasEntre(rango) > 1" cols="12" lg="8">
        <VCard title="Ventas y gastos por día">
          <VCardText><ZChart :option="opcionDias" height="300" /></VCardText>
        </VCard>
      </VCol>

      <!-- Horas pico -->
      <VCol cols="12" :lg="diasEntre(rango) > 1 ? 4 : 6">
        <VCard title="Horas pico" subtitle="Pedidos por hora · la barra resaltada es la hora más fuerte">
          <VCardText><ZChart :option="opcionHoras" height="300" /></VCardText>
        </VCard>
      </VCol>

      <!-- Métodos de pago -->
      <VCol cols="12" md="6" :lg="diasEntre(rango) > 1 ? 4 : 6">
        <VCard title="Cómo pagaron">
          <VCardText><ZChart :option="opcionMetodos" height="280" /></VCardText>
        </VCard>
      </VCol>

      <!-- Top platos -->
      <VCol cols="12" md="6" lg="8">
        <VCard title="Lo más vendido" subtitle="Unidades · en verde, los que salieron dentro de un menú">
          <VCardText><ZChart :option="opcionTop" height="320" /></VCardText>
        </VCard>
      </VCol>

      <!-- Por tipo -->
      <VCol cols="12" md="4">
        <VCard title="Por tipo de pedido" class="h-100">
          <VList>
            <VListItem v-for="t in r?.por_tipo ?? []" :key="t.tipo" :prepend-icon="iconoTipo[t.tipo]" :title="nombreTipo[t.tipo]" :subtitle="`${t.pedidos} pedidos`">
              <template #append><span class="font-weight-medium">{{ soles(t.ventas) }}</span></template>
            </VListItem>
          </VList>
        </VCard>
      </VCol>

      <!-- Por mozo -->
      <VCol cols="12" md="4">
        <VCard title="Ventas por mozo" class="h-100">
          <VCardText>
            <div v-for="m in r?.por_mozo ?? []" :key="m.nombre" class="mb-4">
              <div class="d-flex justify-space-between text-body-2 mb-1">
                <span>{{ m.nombre }} <span class="text-medium-emphasis">· {{ m.pedidos }} ped.</span></span>
                <span class="font-weight-medium">{{ soles(m.ventas) }}</span>
              </div>
              <VProgressLinear :model-value="(m.ventas / maxMozo) * 100" color="primary" rounded height="6" />
            </div>
            <p v-if="!r?.por_mozo.length" class="text-medium-emphasis mb-0">Sin datos.</p>
          </VCardText>
        </VCard>
      </VCol>

      <!-- Gastos por categoría -->
      <VCol cols="12" md="4">
        <VCard title="Gastos por categoría" class="h-100">
          <VList density="compact">
            <VListItem v-for="g in r?.gastos_categoria ?? []" :key="g.categoria" :title="g.categoria">
              <template #append><span class="font-weight-medium">{{ soles(g.monto) }}</span></template>
            </VListItem>
          </VList>
          <VCardText v-if="!r?.gastos_categoria.length" class="text-medium-emphasis">Sin gastos.</VCardText>
          <VCardActions><VBtn variant="text" size="small" to="/gastos" append-icon="arrow-right">Ver gastos</VBtn></VCardActions>
        </VCard>
      </VCol>
    </VRow>
    </template>
  </template>
</template>
