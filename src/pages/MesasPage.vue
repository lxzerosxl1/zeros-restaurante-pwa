<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { listarMesas, listarZonas, type Mesa, type Zona } from '@/services/salon'
import { contarListos, listarPedidosAbiertos, type Pedido } from '@/services/pedidos'
import { soles } from '@/utils/formato'

/** Pantalla principal del mozo: mesas con su estado en tiempo real + pedidos para llevar. */
const router = useRouter()
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const zonas = ref<Zona[]>([])
const mesas = ref<Mesa[]>([])
const pedidos = ref<Pedido[]>([])
const listos = ref<Record<string, number>>({})
const zonaSel = ref<string>('todas')
const cargando = ref(false)
const error = ref('')

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    ;[zonas.value, mesas.value, pedidos.value, listos.value] = await Promise.all([
      listarZonas(negocioId.value), listarMesas(negocioId.value),
      listarPedidosAbiertos(negocioId.value), contarListos(negocioId.value),
    ])
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar'
  } finally {
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['mesas', 'pedidos', 'pedido_items'], cargar)

// Reloj para "hace X min"
const ahora = ref(Date.now())
const reloj = setInterval(() => { ahora.value = Date.now() }, 30_000)
onBeforeUnmount(() => clearInterval(reloj))
const minutos = (iso: string): string => {
  const m = Math.max(0, Math.round((ahora.value - new Date(iso).getTime()) / 60_000))
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

const pedidoDeMesa = computed<Record<string, Pedido>>(() => {
  const r: Record<string, Pedido> = {}
  for (const p of pedidos.value) if (p.mesa_id) r[p.mesa_id] = p
  return r
})
const paraLlevar = computed<Pedido[]>(() => pedidos.value.filter(p => p.tipo !== 'mesa'))

const mesasVisibles = computed<Mesa[]>(() =>
  zonaSel.value === 'todas' ? mesas.value : mesas.value.filter(m => m.zona_id === zonaSel.value))

const estilo: Record<Mesa['estado'], { color: string; texto: string; variante: 'outlined' | 'tonal' }> = {
  libre: { color: 'success', texto: 'Libre', variante: 'outlined' },
  ocupada: { color: 'warning', texto: 'Ocupada', variante: 'tonal' },
  por_cobrar: { color: 'info', texto: 'Por cobrar', variante: 'tonal' },
}

const abrirMesa = (m: Mesa) => router.push({ path: '/pedido', query: { mesa: m.id } })
const abrirPedido = (p: Pedido) => router.push({ path: '/pedido', query: { id: p.id } })
const nuevoParaLlevar = (tipo: 'para_llevar' | 'delivery') => router.push({ path: '/pedido', query: { tipo } })
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>

    <VCard class="mb-4">
      <VCardItem title="Mesas">
        <template #append>
          <VMenu location="bottom end">
            <template #activator="{ props: p }">
              <VBtn v-bind="p" prepend-icon="shopping-bag" append-icon="chevron-down">Para llevar</VBtn>
            </template>
            <VList>
              <VListItem prepend-icon="store" title="Recojo en local" subtitle="El cliente pasa a recoger" @click="nuevoParaLlevar('para_llevar')" />
              <VListItem prepend-icon="motorbike" title="Delivery" subtitle="Se lleva a una dirección" @click="nuevoParaLlevar('delivery')" />
            </VList>
          </VMenu>
        </template>
      </VCardItem>
      <VTabs v-if="zonas.length" v-model="zonaSel" color="primary" show-arrows class="px-4">
        <VTab value="todas">Todas</VTab>
        <VTab v-for="z in zonas" :key="z.id" :value="z.id">{{ z.nombre }}</VTab>
      </VTabs>
      <VProgressLinear v-if="cargando && !mesas.length" indeterminate color="primary" />

      <VCardText>
        <VRow density="compact">
          <VCol v-for="m in mesasVisibles" :key="m.id" cols="6" sm="4" md="3" lg="2">
            <VCard
              :variant="estilo[m.estado].variante" :color="estilo[m.estado].color"
              class="h-100 text-center" @click="abrirMesa(m)"
            >
              <VCardText class="pa-3">
                <h4 class="text-h4">{{ m.numero }}</h4>
                <p class="text-caption mb-1">{{ estilo[m.estado].texto }}</p>
                <template v-if="pedidoDeMesa[m.id]">
                  <div class="text-body-2 font-weight-medium">{{ soles(pedidoDeMesa[m.id]!.total) }}</div>
                  <div class="text-caption">{{ minutos(pedidoDeMesa[m.id]!.created_at) }}</div>
                  <VChip v-if="listos[pedidoDeMesa[m.id]!.id]" color="success" variant="flat" size="small" prepend-icon="bell-ring" class="mt-1">
                    {{ listos[pedidoDeMesa[m.id]!.id] }} listo
                  </VChip>
                </template>
                <div v-else class="text-caption text-medium-emphasis">{{ m.capacidad }} pers.</div>
              </VCardText>
            </VCard>
          </VCol>
        </VRow>
        <p v-if="!mesas.length && !cargando" class="text-center text-medium-emphasis py-6 mb-0">
          No hay mesas. El administrador las crea en «Salón y mesas».
        </p>
      </VCardText>
    </VCard>

    <VCard v-if="paraLlevar.length" title="Para llevar">
      <template #append>
        <VBtn variant="text" size="small" append-icon="arrow-right" @click="router.push('/despacho')">Despacho</VBtn>
      </template>
      <VList lines="two">
        <VListItem
          v-for="p in paraLlevar" :key="p.id" :prepend-icon="p.tipo === 'delivery' ? 'motorbike' : 'store'"
          :title="`#${p.numero} · ${p.cliente_nombre || 'Sin nombre'}`"
          :subtitle="[p.tipo === 'delivery' ? (p.direccion_entrega || 'Delivery') : 'Recojo en local', soles(p.total), `hace ${minutos(p.created_at)}`].join(' · ')"
          @click="abrirPedido(p)"
        >
          <template #append>
            <VChip v-if="listos[p.id]" color="success" variant="flat" size="small" prepend-icon="bell-ring">{{ listos[p.id] }} listo</VChip>
          </template>
        </VListItem>
      </VList>
    </VCard>
  </template>
</template>
