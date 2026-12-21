<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useDisplay } from 'vuetify'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { cambiarEntrega, listarDespacho } from '@/services/despacho'
import type { EstadoEntrega, Pedido } from '@/services/pedidos'
import { soles } from '@/utils/formato'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/**
 * Despacho de Recojo en local y Delivery (docs/NEGOCIO.md §9).
 * Columnas: En cocina → Listo para entregar → En camino → Entregados hoy.
 */
const router = useRouter()
const { mdAndUp } = useDisplay()
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const pedidos = ref<Pedido[]>([])
const cargando = ref(false)
const listo = ref(false)
const tab = ref<EstadoEntrega>('listo')
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try { pedidos.value = await listarDespacho(negocioId.value) }
  catch (e) { avisar(e instanceof Error ? e.message : 'No se pudo cargar', 'error') }
  finally { cargando.value = false; listo.value = true }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['pedidos', 'pedido_items'], cargar)

const ahora = ref(Date.now())
const reloj = setInterval(() => { ahora.value = Date.now() }, 30_000)
onBeforeUnmount(() => clearInterval(reloj))
const minutos = (iso: string): number => Math.max(0, Math.round((ahora.value - new Date(iso).getTime()) / 60_000))
const hora = (iso: string | null): string => iso ? new Date(iso).toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' }) : ''

const columnas: { estado: EstadoEntrega; titulo: string; icono: string; color: string }[] = [
  { estado: 'preparando', titulo: 'En cocina', icono: 'chef-hat', color: 'warning' },
  { estado: 'listo', titulo: 'Listo para entregar', icono: 'bell-ring', color: 'success' },
  { estado: 'en_camino', titulo: 'En camino', icono: 'motorbike', color: 'info' },
  { estado: 'entregado', titulo: 'Entregados hoy', icono: 'circle-check', color: 'secondary' },
]
const de = (estado: EstadoEntrega): Pedido[] => {
  const lista = pedidos.value.filter(p => p.entrega_estado === estado)
  return estado === 'entregado' ? lista.reverse() : lista
}

const guardando = ref<string | null>(null)
async function mover(p: Pedido, estado: EstadoEntrega) {
  guardando.value = p.id
  const antes = p.entrega_estado
  p.entrega_estado = estado
  try {
    await cambiarEntrega(p.id, estado)
    avisar(estado === 'en_camino' ? `#${p.numero} salió a entregar` : `#${p.numero} entregado`)
  } catch (e) {
    p.entrega_estado = antes
    avisar(e instanceof Error ? e.message : 'No se pudo actualizar', 'error')
  } finally {
    guardando.value = null
  }
}

const telefono = (t: string | null): string => (t ?? '').replace(/\D/g, '')
const whatsapp = (t: string | null): string => {
  const n = telefono(t)
  return `https://wa.me/${n.length === 9 ? `51${n}` : n}`
}
const mapa = (d: string | null): string => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d ?? '')}`
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Despacho</h4>
      <span class="text-body-2 text-medium-emphasis">Recojo en local y delivery</span>
      <VProgressCircular v-if="cargando" indeterminate size="20" width="2" color="primary" />
    </div>

    <!-- En celular: pestañas -->
    <VTabs v-if="!mdAndUp" v-model="tab" color="primary" grow show-arrows class="mb-3">
      <VTab v-for="c in columnas" :key="c.estado" :value="c.estado">
        <VIcon :icon="c.icono" class="me-1" />
        <VBadge :content="de(c.estado).length" :color="c.color" inline />
      </VTab>
    </VTabs>

    <EsqueletoTarjetas v-if="!listo" :cantidad="4" cols="12" sm="6" md="3" :alto="200" />

    <VRow v-else>
      <VCol
        v-for="c in columnas" v-show="mdAndUp || tab === c.estado" :key="c.estado" cols="12" md="3"
      >
        <div class="d-flex align-center ga-2 mb-3">
          <VIcon :icon="c.icono" :color="c.color" />
          <h6 class="text-h6">{{ c.titulo }}</h6>
          <VChip size="small" :color="c.color" label>{{ de(c.estado).length }}</VChip>
        </div>

        <VCard v-for="p in de(c.estado)" :key="p.id" class="mb-3" :variant="c.estado === 'listo' ? 'tonal' : 'outlined'" :color="c.estado === 'listo' ? 'success' : undefined">
          <VCardText class="pa-4">
            <div class="d-flex justify-space-between align-center mb-1">
              <span class="text-h6">
                <VIcon :icon="p.tipo === 'delivery' ? 'motorbike' : 'store'" size="20" class="me-1" />#{{ p.numero }}
              </span>
              <VChip v-if="p.estado === 'pagado'" color="success" size="x-small" label>Pagado</VChip>
              <VChip v-else color="warning" size="x-small" label>Por cobrar · {{ soles(p.total) }}</VChip>
            </div>
            <div class="text-body-1 font-weight-medium">{{ p.cliente_nombre || 'Sin nombre' }}</div>
            <template v-if="p.tipo === 'delivery'">
              <div v-if="p.direccion_entrega" class="text-body-2 mt-1">
                <VIcon icon="map-pin" size="16" class="me-1" />{{ p.direccion_entrega }}
              </div>
              <div v-if="p.referencia_entrega" class="text-caption text-medium-emphasis ms-5">{{ p.referencia_entrega }}</div>
            </template>
            <div class="text-caption text-medium-emphasis mt-2">
              {{ c.estado === 'entregado' ? `Entregado ${hora(p.entregado_en)}` : `Hace ${minutos(p.created_at)} min` }}
            </div>
          </VCardText>

          <VCardActions v-if="c.estado !== 'entregado'" class="px-4 pb-4 pt-0 flex-wrap ga-2">
            <template v-if="p.tipo === 'delivery'">
              <VBtn v-if="telefono(p.telefono_contacto)" :href="`tel:${telefono(p.telefono_contacto)}`" icon="phone" size="small" variant="tonal" />
              <VBtn v-if="telefono(p.telefono_contacto)" :href="whatsapp(p.telefono_contacto)" target="_blank" icon="message-circle" size="small" variant="tonal" />
              <VBtn v-if="p.direccion_entrega" :href="mapa(p.direccion_entrega)" target="_blank" icon="map" size="small" variant="tonal" />
            </template>
            <VBtn v-if="c.estado === 'preparando'" size="small" variant="text" prepend-icon="pencil" @click="router.push({ path: '/pedido', query: { id: p.id } })">
              Ver
            </VBtn>
            <VSpacer />
            <VBtn
              v-if="c.estado === 'listo' && p.tipo === 'delivery'" color="info" prepend-icon="motorbike"
              :loading="guardando === p.id" @click="mover(p, 'en_camino')"
            >Salió</VBtn>
            <VBtn
              v-if="(c.estado === 'listo' && p.tipo !== 'delivery') || c.estado === 'en_camino'" color="success" prepend-icon="check"
              :loading="guardando === p.id" @click="mover(p, 'entregado')"
            >Entregado</VBtn>
          </VCardActions>
        </VCard>

        <p v-if="!de(c.estado).length" class="text-center text-medium-emphasis text-body-2 py-6">Nada aquí</p>
      </VCol>
    </VRow>
  </template>

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="2500">{{ aviso.text }}</VSnackbar>
</template>
