<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { deshacerListo, listarCola, marcarListo, type PlatoCocina } from '@/services/cocina'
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
const totalPlatos = computed<number>(() => visibles.value.reduce((s, p) => s + p.cantidad, 0))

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
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Cocina</h4>
      <VChip color="primary" variant="flat" size="large" label>{{ totalPlatos }} por preparar</VChip>
      <VSpacer />
      <VBtn
        :prepend-icon="sonido ? 'volume-2' : 'volume-x'" :color="sonido ? 'primary' : 'secondary'" variant="tonal"
        @click="alternarSonido"
      >{{ sonido ? 'Sonido activado' : 'Sin sonido' }}</VBtn>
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
        <VCardText class="pa-4">
          <div class="d-flex justify-space-between align-center mb-2">
            <span v-if="p.tipo !== 'mesa'" class="text-body-2 font-weight-medium text-truncate me-2">{{ p.destino.split(': ')[1] ?? '' }}</span>
            <VSpacer />
            <VChip :color="colorEspera(espera(p))" variant="flat" size="small" prepend-icon="clock">{{ espera(p) }} min</VChip>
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

    <VSnackbar v-model="avisoDeshacer" :timeout="5000" color="success" location="bottom">
      Listo: {{ ultimo?.cantidad }}× {{ ultimo?.nombre }} ({{ ultimo?.destino }})
      <template #actions>
        <VBtn variant="text" @click="deshacer">Deshacer</VBtn>
      </template>
    </VSnackbar>
  </template>
</template>

<style scoped>
.cocina__grid { display: grid; gap: 16px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.cocina__plato { cursor: pointer; user-select: none; }
.cocina__tipo { display: flex; align-items: center; gap: 8px; padding: 8px 16px; }
.cocina__destino { font-size: 1.1rem; font-weight: 700; letter-spacing: 0.02em; text-transform: uppercase; }
.cocina__nombre { font-size: 1.4rem; font-weight: 700; line-height: 1.25; }
.cocina__cantidad { font-size: 1.6rem; margin-inline-end: 4px; }
.cocina__nota { font-size: 1rem; font-weight: 600; display: flex; align-items: center; }

.cola-enter-active, .cola-leave-active { transition: all 0.25s ease; }
.cola-enter-from { opacity: 0; transform: translateY(12px); }
.cola-leave-to { opacity: 0; transform: scale(0.92); }
.cola-move { transition: transform 0.25s ease; }
</style>
