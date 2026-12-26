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
// ---------- Búsqueda rápida (una por sección) ----------
const busqueda = ref<{ entrada: string | null; segundo: string | null }>({ entrada: '', segundo: '' })
const soloElegidos = ref(false)
/** "Ají de Gallina" → "aji de gallina" (sin tildes ni mayúsculas) */
const normalizar = (t: string | null | undefined): string => (t ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

const secciones = computed(() => ([
  { clave: 'entrada' as const, titulo: 'Entradas / Sopas', icono: 'soup', todos: entradas.value },
  { clave: 'segundo' as const, titulo: 'Segundos', icono: 'utensils', todos: segundos.value },
]).map(s => {
  const q = normalizar(busqueda.value[s.clave])
  const elegidos = s.todos.filter(p => seleccion.value.includes(p.id))
  const items = s.todos
    .filter(p => (!soloElegidos.value || seleccion.value.includes(p.id)) && (!q || normalizar(p.nombre).includes(q)))
    // los elegidos primero, luego por nombre
    .sort((a, b) => Number(seleccion.value.includes(b.id)) - Number(seleccion.value.includes(a.id)) || a.nombre.localeCompare(b.nombre, 'es'))
  return { ...s, elegidos, items }
}))
const fecha = new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())

watch(open, abierto => {
  if (!abierto) return
  error.value = ''
  const hoy = hoyISO()
  seleccion.value = props.productos.filter(p => p.tipo_menu && p.menu_fecha === hoy).map(p => p.id)
  busqueda.value = { entrada: '', segundo: '' }
  soloElegidos.value = false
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

    <div v-if="entradas.length || segundos.length" class="d-flex justify-end mb-2">
      <ZSwitch v-model="soloElegidos" label="Ver solo elegidos" color="primary" density="compact" hide-details />
    </div>

    <template v-for="s in secciones" :key="s.clave">
      <div v-if="s.todos.length" class="mb-6">
        <div class="d-flex align-center flex-wrap ga-2 mb-3">
          <VIcon :icon="s.icono" color="primary" />
          <h6 class="text-h6">{{ s.titulo }}</h6>
          <VChip size="small" label color="primary">{{ s.elegidos.length }} en el menú</VChip>
          <VSpacer />
          <ZTextField
            v-model="busqueda[s.clave]" :placeholder="`Buscar en ${s.titulo.toLowerCase()}`" prepend-inner-icon="search"
            density="compact" hide-details clearable class="menu-hoy__buscar"
          />
        </div>

        <!-- Elegidos: siempre visibles, se quitan con ✕ -->
        <div v-if="s.elegidos.length" class="d-flex flex-wrap ga-1 mb-3">
          <VChip
            v-for="p in s.elegidos" :key="p.id" color="primary" variant="flat" size="small" closable
            @click:close="alternar(p.id)"
          >{{ p.nombre }}</VChip>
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
        <p v-if="!s.items.length" class="text-body-2 text-medium-emphasis mb-0">
          {{ busqueda[s.clave] ? `No hay platos que coincidan con «${busqueda[s.clave]}».` : 'Nada que mostrar.' }}
        </p>
      </div>
    </template>

    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" :disabled="guardando" @click="open = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardar">Guardar menú</VBtn>
    </template>
  </ZDialog>
</template>

<style scoped>
.menu-hoy__buscar { max-inline-size: 260px; min-inline-size: 180px; }
</style>
