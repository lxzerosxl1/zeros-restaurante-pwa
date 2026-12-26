<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { obtenerCartaPublica, type CartaPublica, type ProductoPublico } from '@/services/cartaPublica'
import { soles } from '@/utils/formato'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/**
 * Carta digital pública (docs/NEGOCIO.md §17). Se abre con el QR de la mesa:
 *   /carta/<negocio>            → carta general
 *   /carta/<negocio>/m/<código> → carta desde una mesa (muestra "Mesa 5")
 * Sin sesión. El invitado no pide desde aquí: le pide al mozo. Disponibilidad al día (se refresca sola).
 */
const route = useRoute()
const slug = computed<string>(() => String(route.params.negocio ?? ''))
const token = computed<string | null>(() => (route.params.token ? String(route.params.token) : null))

const carta = ref<CartaPublica | null>(null)
const cargando = ref(true)
const noExiste = ref(false)
const error = ref('')
const busqueda = ref<string | null>('')
const categoriaSel = ref<string | null>(null)

async function cargar() {
  try {
    const c = await obtenerCartaPublica(slug.value, token.value)
    noExiste.value = !c
    carta.value = c
    if (c) document.title = `Carta · ${c.negocio.nombre}`
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar la carta'
  } finally {
    cargando.value = false
  }
}
watch([slug, token], cargar, { immediate: true })

// Agotados y precios al día: refresca cada 30 s y al volver a la pestaña
const intervalo = setInterval(cargar, 30_000)
const alVolver = () => { if (document.visibilityState === 'visible') cargar() }
onMounted(() => document.addEventListener('visibilitychange', alVolver))
onBeforeUnmount(() => { clearInterval(intervalo); document.removeEventListener('visibilitychange', alVolver) })

// ---------- Datos derivados ----------
const productos = computed<ProductoPublico[]>(() => carta.value?.productos ?? [])
const entradasHoy = computed(() => productos.value.filter(p => p.en_menu_hoy && p.tipo_menu === 'entrada'))
const segundosHoy = computed(() => productos.value.filter(p => p.en_menu_hoy && p.tipo_menu === 'segundo'))
const hayMenu = computed<boolean>(() => entradasHoy.value.length > 0 && segundosHoy.value.length > 0)
const destacados = computed(() => productos.value.filter(p => p.destacado || p.precio_promo != null))

const q = computed<string>(() => (busqueda.value ?? '').trim().toLowerCase())
const secciones = computed(() => {
  const coincide = (p: ProductoPublico) => !q.value || p.nombre.toLowerCase().includes(q.value) || (p.descripcion ?? '').toLowerCase().includes(q.value)
  const cats = [...(carta.value?.categorias ?? []), { id: '__otros', nombre: 'Otros' }]
  return cats
    .filter(c => !categoriaSel.value || c.id === categoriaSel.value)
    .map(c => ({ ...c, items: productos.value.filter(p => (c.id === '__otros' ? !p.categoria_id : p.categoria_id === c.id) && coincide(p)) }))
    .filter(s => s.items.length)
})

const enPromo = (p: ProductoPublico): boolean => p.precio_promo != null && p.precio_promo < p.precio
const fechaCorta = (f: string | null): string => f ? new Date(`${f}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'short' }) : ''
</script>

<template>
  <div class="carta">
    <!-- Cargando -->
    <div v-if="cargando" class="carta__contenido pa-4">
      <EsqueletoTarjetas :cantidad="6" cols="12" sm="6" md="4" :alto="120" />
    </div>

    <!-- No existe -->
    <div v-else-if="noExiste" class="carta__vacio">
      <VIcon icon="utensils-crossed" size="56" class="mb-3 text-medium-emphasis" />
      <h5 class="text-h5">Carta no encontrada</h5>
      <p class="text-medium-emphasis">Revisa el código QR o pregunta al personal.</p>
    </div>

    <template v-else-if="carta">
      <!-- Encabezado -->
      <header class="carta__hero bg-primary">
        <div class="carta__contenido px-4 pt-6 pb-5">
          <div class="d-flex align-center ga-2 mb-1">
            <VIcon icon="utensils" />
            <span class="text-overline">Carta digital</span>
          </div>
          <h1 class="text-h4 font-weight-bold mb-2">{{ carta.negocio.nombre }}</h1>
          <div class="d-flex flex-wrap ga-2">
            <VChip v-if="carta.mesa" color="surface" variant="flat" prepend-icon="armchair" label>
              Mesa {{ carta.mesa.numero }}{{ carta.mesa.zona ? ` · ${carta.mesa.zona}` : '' }}
            </VChip>
            <VChip variant="outlined" prepend-icon="clock" label>{{ carta.negocio.hora_apertura }} – {{ carta.negocio.hora_cierre }}</VChip>
            <VChip v-if="carta.negocio.direccion" variant="outlined" prepend-icon="map-pin" label>{{ carta.negocio.direccion }}</VChip>
          </div>
        </div>
      </header>

      <div class="carta__contenido px-4 pb-16">
        <!-- Cómo pedir (invitado) -->
        <ZAlert type="info" class="my-4">
          <template v-if="carta.mesa">Para pedir, <strong>llama a tu mozo</strong> y dile lo que deseas. 🙌</template>
          <template v-else>Pide en el local a nuestro personal{{ carta.negocio.telefono ? ` o llámanos al ${carta.negocio.telefono}` : '' }}.</template>
        </ZAlert>
        <ZAlert v-if="error" type="warning" class="mb-4">Sin conexión: puede que la carta no esté actualizada.</ZAlert>

        <!-- Menú del día -->
        <VCard v-if="hayMenu && !q && !categoriaSel" class="mb-6 carta__menu" variant="tonal" color="primary">
          <VCardText class="pa-5">
            <div class="d-flex align-center mb-1">
              <VIcon icon="soup" size="28" class="me-2" />
              <span class="text-h5 font-weight-bold">Menú del día</span>
              <VSpacer />
              <span class="text-h5 font-weight-bold">{{ soles(carta.negocio.precio_menu) }}</span>
            </div>
            <p class="text-body-2 mb-4">Elige 1 entrada o sopa + 1 segundo. Incluye refresco.</p>
            <VRow>
              <VCol v-for="s in [{ t: 'Entradas y sopas', items: entradasHoy }, { t: 'Segundos', items: segundosHoy }]" :key="s.t" cols="12" sm="6">
                <div class="text-subtitle-2 text-uppercase mb-2">{{ s.t }}</div>
                <div v-for="p in s.items" :key="p.id" class="d-flex align-center ga-2 py-1" :class="{ 'opacity-50': !p.disponible }">
                  <VIcon icon="circle-check" size="16" />
                  <span :class="{ 'text-decoration-line-through': !p.disponible }">{{ p.nombre }}</span>
                  <VChip v-if="!p.disponible" size="x-small" color="error" label>Agotado</VChip>
                </div>
              </VCol>
            </VRow>
          </VCardText>
        </VCard>

        <!-- Destacados y promociones -->
        <template v-if="destacados.length && !q && !categoriaSel">
          <div class="d-flex align-center ga-2 mb-3">
            <VIcon icon="sparkles" color="warning" />
            <h2 class="text-h6">Destacados y promociones</h2>
          </div>
          <div class="carta__carrusel mb-6">
            <VCard v-for="p in destacados" :key="p.id" class="carta__destacado" :class="{ 'opacity-60': !p.disponible }">
              <div class="position-relative">
                <VImg v-if="p.imagen_url" :src="p.imagen_url" height="130" cover />
                <div v-else class="carta__sinfoto bg-primary"><VIcon icon="utensils" size="36" /></div>
                <VChip v-if="enPromo(p)" color="error" variant="flat" size="small" label class="carta__badge" prepend-icon="badge-percent">Promo</VChip>
                <VChip v-else-if="p.destacado" color="warning" variant="flat" size="small" label class="carta__badge" prepend-icon="star">Destacado</VChip>
              </div>
              <VCardText class="pa-3">
                <div class="text-subtitle-2 font-weight-bold text-truncate">{{ p.nombre }}</div>
                <div class="d-flex align-baseline ga-2">
                  <span class="text-subtitle-1 font-weight-bold" :class="{ 'text-error': enPromo(p) }">{{ soles(enPromo(p) ? p.precio_promo! : p.precio) }}</span>
                  <span v-if="enPromo(p)" class="text-caption text-decoration-line-through text-medium-emphasis">{{ soles(p.precio) }}</span>
                </div>
                <div v-if="enPromo(p) && p.promo_hasta" class="text-caption text-medium-emphasis">Hasta el {{ fechaCorta(p.promo_hasta) }}</div>
                <VChip v-if="!p.disponible" size="x-small" color="error" label class="mt-1">Agotado</VChip>
              </VCardText>
            </VCard>
          </div>
        </template>

        <!-- Buscador y categorías (fijos al hacer scroll) -->
        <div class="carta__filtros">
          <ZTextField v-model="busqueda" placeholder="Buscar un plato o bebida" prepend-inner-icon="search" clearable hide-details density="comfortable" class="mb-2" />
          <div class="carta__chips">
            <VChip :color="!categoriaSel ? 'primary' : undefined" :variant="!categoriaSel ? 'flat' : 'outlined'" label @click="categoriaSel = null">Todo</VChip>
            <VChip
              v-for="c in carta.categorias" :key="c.id" label
              :color="categoriaSel === c.id ? 'primary' : undefined" :variant="categoriaSel === c.id ? 'flat' : 'outlined'"
              @click="categoriaSel = categoriaSel === c.id ? null : c.id"
            >{{ c.nombre }}</VChip>
          </div>
        </div>

        <!-- Productos por categoría -->
        <section v-for="s in secciones" :key="s.id" class="mt-6">
          <h2 class="text-h6 mb-3">{{ s.nombre }}</h2>
          <VRow density="compact">
            <VCol v-for="p in s.items" :key="p.id" cols="12" sm="6" md="4">
              <VCard class="h-100 d-flex" variant="outlined" :class="{ 'opacity-60': !p.disponible }">
                <VImg v-if="p.imagen_url" :src="p.imagen_url" width="104" min-width="104" cover class="flex-grow-0" />
                <VCardText class="pa-3 d-flex flex-column">
                  <div class="d-flex align-start ga-1">
                    <span class="text-subtitle-1 font-weight-bold flex-grow-1">{{ p.nombre }}</span>
                    <VIcon v-if="p.destacado" icon="star" color="warning" size="18" />
                  </div>
                  <p v-if="p.descripcion" class="text-body-2 text-medium-emphasis mb-2 carta__desc">{{ p.descripcion }}</p>
                  <VSpacer />
                  <div class="d-flex align-center ga-2">
                    <span class="text-subtitle-1 font-weight-bold" :class="{ 'text-error': enPromo(p) }">{{ soles(enPromo(p) ? p.precio_promo! : p.precio) }}</span>
                    <span v-if="enPromo(p)" class="text-caption text-decoration-line-through text-medium-emphasis">{{ soles(p.precio) }}</span>
                    <VSpacer />
                    <VChip v-if="!p.disponible" size="small" color="error" label>Agotado</VChip>
                  </div>
                </VCardText>
              </VCard>
            </VCol>
          </VRow>
        </section>

        <p v-if="!secciones.length" class="text-center text-medium-emphasis py-10">
          {{ q ? 'No encontramos ese plato.' : 'La carta está vacía por ahora.' }}
        </p>
      </div>
    </template>
  </div>
</template>

<style scoped>
.carta { min-block-size: 100vh; background: rgb(var(--v-theme-background)); }
.carta__contenido { max-inline-size: 1100px; margin-inline: auto; }
.carta__vacio { min-block-size: 80vh; display: grid; place-content: center; text-align: center; padding: 24px; }
.carta__hero { border-end-start-radius: 24px; border-end-end-radius: 24px; }
.carta__carrusel { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(180px, 220px); gap: 12px; overflow-x: auto; padding-block-end: 6px; scroll-snap-type: x mandatory; }
.carta__destacado { scroll-snap-align: start; }
.carta__sinfoto { block-size: 130px; display: grid; place-items: center; opacity: 0.85; }
.carta__badge { position: absolute; inset-block-start: 8px; inset-inline-start: 8px; }
.carta__filtros { position: sticky; inset-block-start: 0; z-index: 3; padding-block: 10px; background: rgb(var(--v-theme-background)); }
.carta__chips { display: flex; gap: 8px; overflow-x: auto; padding-block-end: 4px; }
.carta__chips > * { flex-shrink: 0; }
.carta__desc { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
</style>
