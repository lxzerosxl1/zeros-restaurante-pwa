<script setup lang="ts">
import { computed, ref } from 'vue'
import { precioVigente, stockDe, type Categoria, type Producto } from '@/services/carta'
import { hoyISO, soles } from '@/utils/formato'

/**
 * Catálogo del mozo, todo en cards (ver docs/NEGOCIO.md §3):
 * categorías → productos. La card "Menú" abre 2 secciones (entradas/sopas y segundos)
 * y solo deja agregar con 1 de cada una.
 */
const props = defineProps<{
  categorias: Categoria[]
  productos: Producto[]
  precioMenu: number
  cantidades: Record<string, number>
  /** Unidades en el carrito, incluidos los platos de menús. */
  pedidas: Record<string, number>
}>()
const emit = defineEmits<{
  agregarProducto: [producto: Producto]
  agregarMenu: [entrada: Producto, segundo: Producto]
}>()

const SIN_CATEGORIA = '__otros'
const MENU = '__menu'
const vista = ref<string | null>(null) // null = categorías
/** Dirección de la animación: adelante (entra desde la derecha) o atrás (vuelve desde la izquierda). */
const direccion = ref<'adelante' | 'atras'>('adelante')

const hoy = hoyISO()
const entradasHoy = computed<Producto[]>(() => props.productos.filter(p => p.tipo_menu === 'entrada' && p.menu_fecha === hoy))
const segundosHoy = computed<Producto[]>(() => props.productos.filter(p => p.tipo_menu === 'segundo' && p.menu_fecha === hoy))
const hayMenu = computed<boolean>(() => entradasHoy.value.length > 0 && segundosHoy.value.length > 0)

const tarjetas = computed(() => {
  const lista = props.categorias
    .map(c => ({ id: c.id, nombre: c.nombre, cantidad: props.productos.filter(p => p.categoria_id === c.id).length }))
    .filter(c => c.cantidad > 0)
  const otros = props.productos.filter(p => !p.categoria_id).length
  if (otros) lista.push({ id: SIN_CATEGORIA, nombre: 'Otros', cantidad: otros })
  return lista
})

const productosVista = computed<Producto[]>(() => {
  if (!vista.value || vista.value === MENU) return []
  return props.productos.filter(p => vista.value === SIN_CATEGORIA ? !p.categoria_id : p.categoria_id === vista.value)
})
const tituloVista = computed<string>(() =>
  vista.value === MENU ? 'Menú' : tarjetas.value.find(t => t.id === vista.value)?.nombre ?? '')

// ---------- Stock (solo avisa: nunca impide vender) ----------
/** Aviso si queda poco. Los platos con límite del día avisan siempre; las gaseosas, desde 5 unidades. */
function avisoStock(p: Producto): { texto: string; color: string } | null {
  const stock = stockDe(p)
  if (stock == null || !p.disponible) return null
  if (stock <= 0) return { texto: 'Sin stock', color: 'error' }
  const queda = stock - (props.pedidas[p.id] ?? 0)
  if (queda <= 0) return { texto: 'Ya no quedan más', color: 'error' }
  return p.stock_fecha || queda <= 5 ? { texto: queda === 1 ? 'Queda 1' : `Quedan ${queda}`, color: 'warning' } : null
}

// ---------- Menú ----------
const entradaSel = ref<Producto | null>(null)
const segundoSel = ref<Producto | null>(null)
const menuCompleto = computed<boolean>(() => !!entradaSel.value && !!segundoSel.value)

function elegir(p: Producto) {
  if (!p.disponible) return
  if (p.tipo_menu === 'entrada') entradaSel.value = entradaSel.value?.id === p.id ? null : p
  else segundoSel.value = segundoSel.value?.id === p.id ? null : p
}

function agregarMenu() {
  if (!entradaSel.value || !segundoSel.value) return
  emit('agregarMenu', entradaSel.value, segundoSel.value)
  entradaSel.value = null
  segundoSel.value = null
}

function abrir(id: string | null) {
  direccion.value = id ? 'adelante' : 'atras'
  vista.value = id
  entradaSel.value = null
  segundoSel.value = null
}

const seccionesMenu = computed(() => [
  { titulo: '1. Entrada o sopa', items: entradasHoy.value, sel: entradaSel.value },
  { titulo: '2. Segundo', items: segundosHoy.value, sel: segundoSel.value },
])
</script>

<template>
  <div class="catalogo">
  <Transition :name="`catalogo-${direccion}`" mode="out-in">
  <!-- Categorías -->
  <div v-if="!vista" key="categorias">
    <VRow density="compact">
      <VCol v-if="hayMenu" cols="6" sm="4" md="3">
        <VCard variant="outlined" class="h-100 catalogo__card" @click="abrir(MENU)">
          <VCardText class="text-center pa-4">
            <VAvatar color="primary" variant="tonal" size="44" class="mb-2"><VIcon icon="soup" /></VAvatar>
            <h6 class="text-h6">Menú</h6>
            <p class="text-body-2 text-medium-emphasis mb-0">{{ soles(precioMenu) }}</p>
          </VCardText>
        </VCard>
      </VCol>
      <VCol v-for="t in tarjetas" :key="t.id" cols="6" sm="4" md="3">
        <VCard variant="outlined" class="h-100 catalogo__card" @click="abrir(t.id)">
          <VCardText class="text-center pa-4">
            <VAvatar color="primary" variant="tonal" size="44" class="mb-2">
              <span class="text-h6">{{ t.nombre.charAt(0).toUpperCase() }}</span>
            </VAvatar>
            <h6 class="text-h6">{{ t.nombre }}</h6>
            <p class="text-body-2 text-medium-emphasis mb-0">{{ t.cantidad }} productos</p>
          </VCardText>
        </VCard>
      </VCol>
    </VRow>
    <p v-if="!tarjetas.length && !hayMenu" class="text-center text-medium-emphasis py-8">La carta está vacía.</p>
  </div>

  <!-- Dentro de una categoría o del menú -->
  <div v-else :key="vista">
    <div class="d-flex align-center ga-2 mb-3">
      <VBtn icon="arrow-left" variant="tonal" size="small" @click="abrir(null)" />
      <h5 class="text-h5">{{ tituloVista }}</h5>
    </div>

    <!-- Menú: 2 secciones -->
    <template v-if="vista === MENU">
      <div v-for="s in seccionesMenu" :key="s.titulo" class="mb-5">
        <div class="d-flex align-center ga-2 mb-2">
          <h6 class="text-h6">{{ s.titulo }}</h6>
          <VIcon v-if="s.sel" icon="circle-check" color="success" size="20" />
        </div>
        <VRow density="compact">
          <VCol v-for="p in s.items" :key="p.id" cols="6" sm="4" md="3">
            <VCard
              class="h-100 catalogo__card" :disabled="!p.disponible"
              :variant="s.sel?.id === p.id ? 'flat' : 'outlined'" :color="s.sel?.id === p.id ? 'primary' : undefined"
              @click="elegir(p)"
            >
              <VImg v-if="p.imagen_url" :src="p.imagen_url" height="90" cover />
              <VCardText class="pa-3">
                <div class="d-flex align-center ga-2">
                  <VIcon :icon="s.sel?.id === p.id ? 'circle-check' : 'circle'" size="18" />
                  <span class="text-body-1 font-weight-medium">{{ p.nombre }}</span>
                </div>
                <VChip v-if="!p.disponible" color="error" size="x-small" label class="mt-1">Agotado</VChip>
                <VChip v-if="avisoStock(p)" :color="avisoStock(p)!.color" size="small" variant="flat" label class="mt-1">{{ avisoStock(p)!.texto }}</VChip>
              </VCardText>
            </VCard>
          </VCol>
        </VRow>
      </div>

      <div class="catalogo__accion">
        <VBtn block size="x-large" rounded="0" prepend-icon="plus" :disabled="!menuCompleto" class="text-none" @click="agregarMenu">
          {{ menuCompleto ? `Agregar menú · ${soles(precioMenu)}` : 'Elige 1 entrada y 1 segundo' }}
        </VBtn>
      </div>
    </template>

    <!-- Productos de la categoría -->
    <VRow v-else density="compact">
      <VCol v-for="p in productosVista" :key="p.id" cols="6" sm="4" md="3">
        <VCard
          class="h-100 catalogo__card" :disabled="!p.disponible" variant="outlined"
          :color="cantidades[p.id] ? 'primary' : undefined" @click="emit('agregarProducto', p)"
        >
          <VImg v-if="p.imagen_url" :src="p.imagen_url" height="90" cover />
          <VCardText class="pa-3">
            <div class="d-flex justify-space-between align-start ga-2">
              <span class="text-body-1 font-weight-medium">{{ p.nombre }}</span>
              <VChip v-if="cantidades[p.id]" color="primary" size="small" variant="flat">{{ cantidades[p.id] }}</VChip>
            </div>
            <div class="text-body-2 mt-1">
              <span :class="{ 'text-error font-weight-bold': precioVigente(p) < p.precio }">{{ soles(precioVigente(p)) }}</span>
              <span v-if="precioVigente(p) < p.precio" class="text-caption text-decoration-line-through text-medium-emphasis ms-1">{{ soles(p.precio) }}</span>
            </div>
            <VChip v-if="!p.disponible" color="error" size="x-small" label class="mt-1">Agotado</VChip>
            <VChip v-if="avisoStock(p)" :color="avisoStock(p)!.color" size="small" variant="flat" label class="mt-1">{{ avisoStock(p)!.texto }}</VChip>
          </VCardText>
        </VCard>
      </VCol>
    </VRow>
  </div>
  </Transition>
  </div>
</template>

<style scoped>
/* clip (no hidden) para que el botón sticky del menú siga funcionando */
.catalogo { overflow-x: clip; }
.catalogo__card { user-select: none; }

/* Entrar a una categoría: la vista sale a la izquierda y la nueva llega desde la derecha */
.catalogo-adelante-enter-active, .catalogo-adelante-leave-active,
.catalogo-atras-enter-active, .catalogo-atras-leave-active {
  transition: transform 0.22s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.22s ease;
}
.catalogo-adelante-enter-from { transform: translateX(48px); opacity: 0; }
.catalogo-adelante-leave-to   { transform: translateX(-48px); opacity: 0; }
/* Volver: al revés */
.catalogo-atras-enter-from { transform: translateX(-48px); opacity: 0; }
.catalogo-atras-leave-to   { transform: translateX(48px); opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .catalogo-adelante-enter-active, .catalogo-adelante-leave-active,
  .catalogo-atras-enter-active, .catalogo-atras-leave-active { transition: none; }
}
/* Pegado al borde inferior, justo encima de la barra del carrito (--alto-barra lo pone PedidoPage) */
.catalogo__accion {
  position: fixed; z-index: 5;
  inset-block-end: var(--alto-barra, 0px);
  padding-block-end: var(--relleno-menu, env(safe-area-inset-bottom)); /* sin carrito: zona de gestos del iPhone */
  inset-inline-start: var(--v-layout-left, 0px);
  inset-inline-end: var(--v-layout-right, 0px);
  background: rgb(var(--v-theme-surface));
  box-shadow: 0 -2px 8px rgb(0 0 0 / 12%);
}
</style>
