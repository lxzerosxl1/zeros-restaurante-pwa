<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listarMesas, listarZonas, type Mesa, type Zona } from '@/services/salon'
import { cambiarMesa } from '@/services/pedidos'

/**
 * Cambiar el pedido a otra mesa (el cliente se cambió de sitio). Solo muestra mesas libres, agrupadas por zona.
 * Todo el pedido pasa a la mesa nueva (platos, cocina, lo listo); la anterior queda libre. Ver 0020_cambiar_mesa.sql.
 */
const open = defineModel<boolean>({ default: false })
const props = defineProps<{ negocioId: string; pedidoId: string; mesaActual: Mesa | null }>()
const emit = defineEmits<{ cambiada: [mesa: Mesa] }>()

const mesas = ref<Mesa[]>([])
const zonas = ref<Zona[]>([])
const cargando = ref(false)
const guardando = ref<string | null>(null)
const error = ref('')

async function cargar() {
  cargando.value = true
  error.value = ''
  try {
    ;[mesas.value, zonas.value] = await Promise.all([listarMesas(props.negocioId), listarZonas(props.negocioId)])
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudieron cargar las mesas'
  } finally {
    cargando.value = false
  }
}
watch(open, v => { if (v) cargar() })

/** Mesas libres por zona (las sin zona al final). */
const grupos = computed(() => {
  const libres = mesas.value.filter(m => m.estado === 'libre' && m.id !== props.mesaActual?.id)
  return [...zonas.value.map(z => ({ id: z.id, nombre: z.nombre })), { id: null, nombre: zonas.value.length ? 'Sin zona' : '' }]
    .map(z => ({ ...z, mesas: libres.filter(m => (z.id ? m.zona_id === z.id : !m.zona_id || !zonas.value.some(x => x.id === m.zona_id))) }))
    .filter(z => z.mesas.length)
})

async function elegir(m: Mesa) {
  guardando.value = m.id
  error.value = ''
  try {
    await cambiarMesa(props.pedidoId, m.id)
    emit('cambiada', m)
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cambiar de mesa'
    await cargar() // la mesa pudo ocuparse recién: se actualiza la lista
  } finally {
    guardando.value = null
  }
}
</script>

<template>
  <ZDialog v-model="open" title="Cambiar de mesa" :subtitle="mesaActual ? `Ahora en la Mesa ${mesaActual.numero}` : ''" size="sm" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-3">{{ error }}</ZAlert>
    <p class="text-body-2 text-medium-emphasis mb-4">Elige la mesa libre a la que se pasó el cliente. Todo el pedido se va con él.</p>

    <div v-if="cargando" class="d-flex justify-center py-8"><VProgressCircular indeterminate color="primary" /></div>
    <template v-else>
      <div v-for="z in grupos" :key="z.id ?? 'sin-zona'" class="mb-4">
        <div v-if="z.nombre" class="text-subtitle-2 mb-2">{{ z.nombre }}</div>
        <div class="d-flex flex-wrap ga-2">
          <VBtn
            v-for="m in z.mesas" :key="m.id" variant="tonal" color="primary" size="large" class="mesa-libre"
            :loading="guardando === m.id" :disabled="!!guardando" @click="elegir(m)"
          >{{ m.numero }}</VBtn>
        </div>
      </div>
      <p v-if="!grupos.length" class="text-body-2 text-medium-emphasis text-center py-6 mb-0">No hay mesas libres en este momento.</p>
    </template>
  </ZDialog>
</template>

<style scoped>
.mesa-libre { min-inline-size: 72px; font-size: 1.1rem; font-weight: 700; }
</style>
