<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { deshacerListo, listarCola, marcarListo, type PlatoCocina } from '@/services/cocina'
import QuedanPocosDialog from '@/components/QuedanPocosDialog.vue'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/**
 * Pantalla de cocina: platos por orden de llegada, en tiempo real.
 * Única interacción: tocar el plato cuando sale → Listo (con "Deshacer" unos segundos).
 */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const platos = ref<PlatoCocina[]>([])
const cargando = ref(false)
/** Primera carga terminada: desde aquí ya no se muestra el esqueleto. */
const cargaLista = ref(false)
const error = ref('')
const ocultos = ref<Set<string>>(new Set()) // marcados listo, esperando confirmación del servidor
const ultimo = ref<PlatoCocina | null>(null)
const avisoDeshacer = ref(false)
const dialogQuedan = ref(false)

// ---------- Sonido al llegar platos nuevos ----------
const sonido = ref(localStorage.getItem('rj-cocina-sonido') !== 'no')
let audio: AudioContext | null = null
function beep() {
  if (!sonido.value) return
  try {
    audio ??= new AudioContext()
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = 880
    g.gain.setValueAtTime(0.25, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + 0.4)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + 0.4)
  } catch { /* el navegador bloquea audio hasta el primer toque */ }
}
function alternarSonido() {
  sonido.value = !sonido.value
  localStorage.setItem('rj-cocina-sonido', sonido.value ? 'si' : 'no')
  audio ??= new AudioContext()
  audio.resume()
  beep()
}

// ---------- Carga ----------
let conocidos = new Set<string>()
async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    const nuevos = await listarCola(negocioId.value)
    if (conocidos.size && nuevos.some(p => !conocidos.has(p.id))) beep()
    conocidos = new Set(nuevos.map(p => p.id))
    platos.value = nuevos
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar la cocina'
  } finally {
    cargaLista.value = true
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['pedido_items'], cargar)

const visibles = computed<PlatoCocina[]>(() => platos.value.filter(p => !ocultos.value.has(p.id)))
/** Los 6 platos más pedidos ahora (suma mesas, recojo, delivery y menú), de mayor a menor. */
const resumen = computed<{ nombre: string; cantidad: number }[]>(() => {
  const suma = new Map<string, number>()
  for (const p of visibles.value) suma.set(p.nombre, (suma.get(p.nombre) ?? 0) + p.cantidad)
  return [...suma].map(([nombre, cantidad]) => ({ nombre, cantidad })).sort((a, b) => b.cantidad - a.cantidad).slice(0, 6)
})

// ---------- Foto del plato ----------
/** Fotos que no cargaron: su tarjeta se muestra sin foto. */
const fotosRotas = ref<Set<string>>(new Set())
const foto = (p: PlatoCocina): string | null => (p.imagen_url && !fotosRotas.value.has(p.imagen_url) ? p.imagen_url : null)
function fotoRota(url: string | null) {
  if (url) fotosRotas.value = new Set(fotosRotas.value).add(url)
}

// ---------- Tiempo de espera ----------
const ahora = ref(Date.now())
const reloj = setInterval(() => { ahora.value = Date.now() }, 10_000)
onBeforeUnmount(() => clearInterval(reloj))
const espera = (p: PlatoCocina): number =>
  Math.max(0, Math.floor((ahora.value - new Date(p.enviado_en ?? p.created_at).getTime()) / 60_000))
/** Verde < 5 min · amarillo 5–9:59 min · rojo 10 min o más. */
/** Cómo se ve cada tipo de pedido en cocina: franja de color + ícono + texto. */
const tipos: Record<PlatoCocina['tipo'], { texto: string; icono: string; color: string }> = {
  mesa: { texto: 'Mesa', icono: 'armchair', color: 'primary' },
  para_llevar: { texto: 'Recojo en local', icono: 'store', color: 'secondary' },
  delivery: { texto: 'Delivery', icono: 'motorbike', color: 'info' },
}

const colorEspera = (min: number): string => (min >= 10 ? 'error' : min >= 5 ? 'warning' : 'success')

// ---------- Un toque = Listo ----------
async function listo(p: PlatoCocina) {
  ocultos.value = new Set(ocultos.value).add(p.id)
  ultimo.value = p
  avisoDeshacer.value = true
  try {
    await marcarListo(p.id)
  } catch (e) {
    ocultos.value.delete(p.id)
    ocultos.value = new Set(ocultos.value)
    error.value = e instanceof Error ? e.message : 'No se pudo marcar como listo'
  }
}

async function deshacer() {
  const p = ultimo.value
  avisoDeshacer.value = false
  if (!p) return
  try {
    await deshacerListo(p.id)
    ocultos.value.delete(p.id)
    ocultos.value = new Set(ocultos.value)
    await cargar()
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo deshacer'
  }
}

// Al recargar, lo que ya no está en la cola deja de estar "oculto"
watch(platos, ps => {
  const ids = new Set(ps.map(p => p.id))
  ocultos.value = new Set([...ocultos.value].filter(id => ids.has(id)))
})
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <div class="cocina__cabecera mb-4">
      <!-- Resumen: cuántos hay que preparar de cada plato -->
      <div class="cocina__resumen" role="list" aria-label="Platos más pedidos ahora">
        <VCard v-for="r in resumen" :key="r.nombre" variant="elevated" elevation="3" class="cocina__badge" role="listitem">
          <span class="cocina__total text-primary">{{ r.cantidad }}</span>
          <span class="cocina__producto">{{ r.nombre }}</span>
        </VCard>
      </div>
      <div class="cocina__botones">
        <VBtn color="warning" variant="tonal" prepend-icon="package" @click="dialogQuedan = true">Quedan pocos</VBtn>
        <VBtn
          :prepend-icon="sonido ? 'volume-2' : 'volume-x'" :color="sonido ? 'primary' : 'secondary'" variant="tonal"
          @click="alternarSonido"
        >{{ sonido ? 'Sonido activado' : 'Sin sonido' }}</VBtn>
      </div>
    </div>

    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
    <EsqueletoTarjetas v-if="!cargaLista" :cantidad="6" cols="12" sm="6" md="4" lg="3" :alto="170" />

    <TransitionGroup v-else name="cola" tag="div" class="cocina__grid">
      <VCard
        v-for="p in visibles" :key="p.id" class="cocina__plato" :color="colorEspera(espera(p))" variant="tonal"
        @click="listo(p)"
      >
        <!-- Franja por tipo: Mesa / Recojo / Delivery -->
        <div class="cocina__tipo" :class="`bg-${tipos[p.tipo].color}`">
          <VIcon :icon="tipos[p.tipo].icono" size="20" />
          <span class="cocina__destino">{{ p.tipo === 'mesa' ? p.destino : tipos[p.tipo].texto }}</span>
          <VSpacer />
          <span class="text-caption">#{{ p.pedidoNumero }}</span>
        </div>
        <!-- Foto del plato (si tiene), con el tiempo de espera encima -->
        <div v-if="foto(p)" class="cocina__foto">
          <VImg :src="foto(p)!" :alt="p.nombre" height="120" cover eager @error="fotoRota(p.imagen_url)" />
          <VChip :color="colorEspera(espera(p))" variant="flat" size="small" prepend-icon="clock" class="cocina__espera">{{ espera(p) }} min</VChip>
        </div>
        <VCardText class="pa-4">
          <div v-if="!foto(p) || p.tipo !== 'mesa'" class="d-flex justify-space-between align-center mb-2">
            <span v-if="p.tipo !== 'mesa'" class="text-body-2 font-weight-medium text-truncate me-2">{{ p.destino.split(': ')[1] ?? '' }}</span>
            <VSpacer />
            <VChip v-if="!foto(p)" :color="colorEspera(espera(p))" variant="flat" size="small" prepend-icon="clock">{{ espera(p) }} min</VChip>
          </div>
          <div class="cocina__nombre">
            <span v-if="p.cantidad > 1" class="cocina__cantidad">{{ p.cantidad }}×</span>
            {{ p.nombre }}
          </div>
          <VChip v-if="p.esDeMenu" size="x-small" label class="mt-1">Menú</VChip>
          <div v-if="p.nota" class="cocina__nota mt-2"><VIcon icon="message-square-exclamation-point" size="18" class="me-1" />{{ p.nota }}</div>
        </VCardText>
      </VCard>
    </TransitionGroup>

    <div v-if="!visibles.length && cargaLista" class="text-center py-16">
      <VIcon icon="chef-hat" size="64" class="mb-3 text-medium-emphasis" />
      <h5 class="text-h5 text-medium-emphasis">Sin pedidos pendientes</h5>
    </div>

    <QuedanPocosDialog v-model="dialogQuedan" :negocio-id="negocioId" />

    <VSnackbar v-model="avisoDeshacer" :timeout="5000" color="success" location="bottom">
      Listo: {{ ultimo?.cantidad }}× {{ ultimo?.nombre }} ({{ ultimo?.destino }})
      <template #actions>
        <VBtn variant="text" @click="deshacer">Deshacer</VBtn>
      </template>
    </VSnackbar>
  </template>
</template>

<style scoped>
.cocina__cabecera { display: flex; align-items: center; gap: 16px; }
.cocina__botones { display: flex; flex-direction: column; gap: 8px; }
.cocina__resumen { flex: 1; min-inline-size: 0; display: grid; gap: 12px; grid-template-columns: repeat(6, minmax(0, 1fr)); }
.cocina__badge { display: flex; align-items: center; gap: 10px; min-block-size: 60px; padding: 8px 12px; }
.cocina__total { font-size: 1.9rem; font-weight: 800; line-height: 1; }
.cocina__producto { font-size: 0.95rem; font-weight: 600; line-height: 1.2; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
@media (max-width: 1500px) { .cocina__resumen { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 700px) {
  .cocina__cabecera { flex-direction: column; align-items: stretch; }
  .cocina__resumen { flex: none; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .cocina__resumen:empty { display: none; }
  .cocina__botones { flex-direction: row; flex-wrap: wrap; justify-content: flex-end; }
}
.cocina__grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.cocina__plato { cursor: pointer; user-select: none; }
.cocina__tipo { display: flex; align-items: center; gap: 8px; padding: 8px 16px; }
.cocina__destino { font-size: 1.1rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; }
.cocina__foto { position: relative; }
.cocina__espera { position: absolute; inset-block-start: 8px; inset-inline-end: 8px; }
.cocina__nombre { font-size: 1.4rem; font-weight: 700; line-height: 1.25; }
.cocina__cantidad { font-size: 1.6rem; margin-inline-end: 4px; }
/* Nota del plato: morado fijo, distinto del verde/amarillo/rojo de la espera, para que se vea siempre */
.cocina__nota {
  display: flex; align-items: flex-start; gap: 4px; padding: 6px 10px; border-radius: 8px;
  background: #6d28d9; color: #fff; font-size: 1.05rem; font-weight: 700; line-height: 1.3;
}
.cocina__nota .v-icon { flex: none; margin-block-start: 1px; }

.cola-enter-active, .cola-leave-active { transition: all 0.25s ease; }
.cola-enter-from { opacity: 0; transform: translateY(12px); }
.cola-leave-to { opacity: 0; transform: scale(0.92); }
.cola-move { transition: transform 0.25s ease; }
</style>
