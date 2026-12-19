<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { guardarMenuHoy, type Producto } from '@/services/carta'
import { hoyISO } from '@/utils/formato'

/**
 * El admin elige cada mañana qué entradas/sopas y segundos forman el menú de hoy.
 * Al día siguiente el menú queda vacío solo (se guarda la fecha, no un sí/no).
 */
const props = defineProps<{ productos: Producto[]; negocioId: string }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ guardado: [mensaje: string] }>()

const seleccion = ref<string[]>([])
const guardando = ref(false)
const error = ref('')

const entradas = computed<Producto[]>(() => props.productos.filter(p => p.tipo_menu === 'entrada'))
const segundos = computed<Producto[]>(() => props.productos.filter(p => p.tipo_menu === 'segundo'))
const secciones = computed(() => [
  { titulo: 'Entradas / Sopas', icono: 'soup', items: entradas.value },
  { titulo: 'Segundos', icono: 'utensils', items: segundos.value },
])
const cuenta = (items: Producto[]): number => items.filter(p => seleccion.value.includes(p.id)).length
const fecha = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

watch(open, abierto => {
  if (!abierto) return
  error.value = ''
  const hoy = hoyISO()
  seleccion.value = props.productos.filter(p => p.tipo_menu && p.menu_fecha === hoy).map(p => p.id)
})

function alternar(id: string) {
  const i = seleccion.value.indexOf(id)
  if (i >= 0) seleccion.value.splice(i, 1)
  else seleccion.value.push(id)
}

async function guardar() {
  guardando.value = true
  error.value = ''
  try {
    await guardarMenuHoy(props.negocioId, seleccion.value, hoyISO())
    emit('guardado', 'Menú de hoy actualizado')
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo guardar'
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <ZDialog v-model="open" title="Menú de hoy" :subtitle="fecha" size="md" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
    <ZAlert v-if="!entradas.length && !segundos.length" type="info">
      Aún no hay productos marcados para el menú. Edita un producto y elige «¿Puede ir en el Menú?».
    </ZAlert>

    <template v-for="s in secciones" :key="s.titulo">
      <div v-if="s.items.length" class="mb-6">
        <div class="d-flex align-center ga-2 mb-3">
          <VIcon :icon="s.icono" color="primary" />
          <h6 class="text-h6">{{ s.titulo }}</h6>
          <VChip size="small" label color="primary">{{ cuenta(s.items) }} en el menú</VChip>
        </div>
        <VRow density="compact">
          <VCol v-for="p in s.items" :key="p.id" cols="6" sm="4">
            <VCard
              :variant="seleccion.includes(p.id) ? 'tonal' : 'outlined'" :color="seleccion.includes(p.id) ? 'primary' : undefined"
              class="h-100" @click="alternar(p.id)"
            >
              <VImg v-if="p.imagen_url" :src="p.imagen_url" height="80" cover />
              <VCardText class="d-flex align-center ga-2 pa-3">
                <VIcon :icon="seleccion.includes(p.id) ? 'circle-check' : 'circle'" size="20" />
                <span class="text-body-2 font-weight-medium">{{ p.nombre }}</span>
              </VCardText>
            </VCard>
          </VCol>
        </VRow>
      </div>
    </template>

    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" :disabled="guardando" @click="open = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardar">Guardar menú</VBtn>
    </template>
  </ZDialog>
</template>
