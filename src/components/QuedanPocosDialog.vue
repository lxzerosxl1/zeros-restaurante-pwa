<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { listarProductos, stockDe, type Producto } from '@/services/carta'
import { hoyISO } from '@/utils/formato'
import StockDialog from '@/components/StockDialog.vue'

/** Cocina: elegir un plato e indicar cuántas porciones quedan hoy (docs/NEGOCIO.md §18). */
const props = defineProps<{ negocioId: string }>()
const open = defineModel<boolean>({ default: false })

const productos = ref<Producto[]>([])
const cargando = ref(false)
const error = ref('')
const busqueda = ref<string | null>('')
const elegido = ref<Producto | null>(null)
const dialogStock = ref(false)

async function cargar() {
  cargando.value = true
  try {
    productos.value = await listarProductos(props.negocioId)
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar la carta'
  } finally {
    cargando.value = false
  }
}
watch(open, abierto => {
  if (!abierto) return
  busqueda.value = ''
  cargar()
})

/** Primero los que ya tienen límite, luego el menú de hoy y después el resto. */
const lista = computed(() => {
  const normal = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const q = normal((busqueda.value ?? '').trim())
  const orden = (p: Producto) => (stockDe(p) != null ? 0 : p.menu_fecha === hoyISO() ? 1 : 2)
  return productos.value
    .filter(p => p.prepara_cocina !== false && normal(p.nombre).includes(q))
    .sort((a, b) => orden(a) - orden(b) || a.nombre.localeCompare(b.nombre, 'es'))
    .map(p => ({ producto: p, queda: stockDe(p) }))
})

function elegir(p: Producto) {
  elegido.value = p
  dialogStock.value = true
}
</script>

<template>
  <ZDialog v-model="open" title="Quedan pocos" size="sm" closable scrollable>
    <p class="text-body-2 text-medium-emphasis mb-3">Toca un plato e indica cuántas porciones quedan hoy.</p>
    <ZTextField v-model="busqueda" placeholder="Buscar plato" prepend-inner-icon="search" clearable hide-details class="mb-2" />
    <ZAlert v-if="error" type="error" class="my-2">{{ error }}</ZAlert>
    <VProgressLinear v-if="cargando" indeterminate color="primary" />
    <VList class="py-0">
      <VListItem v-for="l in lista" :key="l.producto.id" :title="l.producto.nombre" min-height="56" class="px-2" @click="elegir(l.producto)">
        <template #append>
          <VChip v-if="l.queda != null" :color="l.queda > 0 ? 'warning' : 'error'" variant="flat" label>
            {{ l.queda > 0 ? `Quedan ${l.queda}` : 'Sin stock' }}
          </VChip>
          <span v-else class="text-body-2 text-medium-emphasis">Sin límite</span>
        </template>
      </VListItem>
    </VList>
    <p v-if="!lista.length && !cargando && !error" class="text-center text-medium-emphasis py-6">No encontramos ese plato.</p>
  </ZDialog>

  <StockDialog v-model="dialogStock" :producto="elegido" @guardado="cargar" />
</template>
