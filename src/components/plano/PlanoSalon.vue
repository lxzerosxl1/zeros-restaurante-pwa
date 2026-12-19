<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { VueFlow, useVueFlow, type Node, type NodeDragEvent, type NodeMouseEvent } from '@vue-flow/core'
import { Background } from '@vue-flow/background'
import '@vue-flow/core/dist/style.css'
import { useChartColors } from '@zeros/ui'
import {
  eliminarElementos, guardarElementos, guardarPlanoMesas, tiposElemento,
  type ElementoSalon, type FormaMesa, type Mesa, type TipoElemento,
} from '@/services/salon'
import MesaNodo from './MesaNodo.vue'
import ElementoNodo from './ElementoNodo.vue'

/**
 * Plano del salón con Vue Flow (docs/NEGOCIO.md §12).
 * - Modo ver (mozo/caja): mesas con estado en vivo; tocar una abre su pedido. Zoom y desplazamiento, sin mover mesas.
 * - Modo editar (admin): arrastrar mesas y elementos (se alinean a la cuadrícula), cambiar forma/tamaño, guardar.
 */
const props = defineProps<{
  negocioId: string
  zonaId: string | null
  mesas: Mesa[]
  elementos: ElementoSalon[]
  editable?: boolean
  /** Info en vivo por mesa (solo modo ver). */
  info?: Record<string, { total: number; minutos: string; listos: number }>
  alto?: string
}>()
const emit = defineEmits<{ abrir: [mesa: Mesa]; guardado: [] }>()

const flowId = `plano-${Math.random().toString(36).slice(2, 8)}`
const { fitView, zoomIn, zoomOut } = useVueFlow(flowId)
const colores = useChartColors()

const GRID = 10
const TAMANOS: Record<'s' | 'm' | 'l', number> = { s: 90, m: 110, l: 140 }

// ---------- Copia local (en modo editar se modifica hasta "Guardar") ----------
const mesasLocal = ref<Mesa[]>([])
const elementosLocal = ref<ElementoSalon[]>([])
const eliminados = ref<string[]>([])
const sucio = ref(false)
const seleccion = ref<string | null>(null) // 'm:<id>' o 'e:<id>'

const mismaZona = (z: string | null): boolean => (z ?? null) === (props.zonaId ?? null)

/** Mesas sin posición se acomodan en cuadrícula, debajo de las ya ubicadas. */
function ubicar(mesas: Mesa[]): Mesa[] {
  const ubicadas = mesas.filter(m => m.pos_x != null && m.pos_y != null)
  const base = ubicadas.length ? Math.max(...ubicadas.map(m => (m.pos_y ?? 0) + m.alto)) + 40 : 20
  let i = 0
  return mesas.map(m => {
    if (m.pos_x != null && m.pos_y != null) return m
    const r = { ...m, pos_x: 20 + (i % 6) * 160, pos_y: base + Math.floor(i / 6) * 160 }
    i++
    return r
  })
}

function reiniciar() {
  mesasLocal.value = ubicar(props.mesas.filter(m => mismaZona(m.zona_id)).map(m => ({ ...m })))
  elementosLocal.value = props.elementos.filter(e => mismaZona(e.zona_id)).map(e => ({ ...e }))
  eliminados.value = []
  sucio.value = false
  seleccion.value = null
}

// En modo ver se actualiza con cada cambio en vivo; en editar, solo al cambiar de zona (para no perder lo movido)
watch(() => [props.mesas, props.elementos], () => { if (!props.editable || !sucio.value) reiniciar() }, { immediate: true, deep: true })
watch(() => props.zonaId, async () => { reiniciar(); await nextTick(); encuadrar() })

// ---------- Nodos de Vue Flow ----------
const nodes = computed<Node[]>(() => [
  ...elementosLocal.value.map(e => ({
    id: `e:${e.id}`, type: 'elemento', position: { x: e.pos_x, y: e.pos_y }, zIndex: 0,
    draggable: !!props.editable, selectable: !!props.editable, connectable: false,
    style: { width: `${e.ancho}px`, height: `${e.alto}px` },
    data: { tipo: e.tipo, etiqueta: e.etiqueta },
  })),
  ...mesasLocal.value.map(m => ({
    id: `m:${m.id}`, type: 'mesa', position: { x: m.pos_x ?? 0, y: m.pos_y ?? 0 }, zIndex: 1,
    draggable: !!props.editable, selectable: !!props.editable, connectable: false,
    style: { width: `${m.ancho}px`, height: `${m.alto}px` },
    data: {
      numero: m.numero, capacidad: m.capacidad, forma: m.forma, estado: m.estado,
      total: props.editable ? null : props.info?.[m.id]?.total ?? null,
      minutos: props.info?.[m.id]?.minutos ?? null,
      listos: props.editable ? 0 : props.info?.[m.id]?.listos ?? 0,
    },
  })),
])

function onDragStop(e: NodeDragEvent) {
  for (const n of e.nodes) {
    const [tipo, id] = [n.id.slice(0, 1), n.id.slice(2)]
    const x = Math.round(n.position.x / GRID) * GRID
    const y = Math.round(n.position.y / GRID) * GRID
    const obj = tipo === 'm' ? mesasLocal.value.find(m => m.id === id) : elementosLocal.value.find(x2 => x2.id === id)
    if (obj) { obj.pos_x = x; obj.pos_y = y; sucio.value = true }
  }
}

function onClick(e: NodeMouseEvent) {
  if (props.editable) { seleccion.value = e.node.id; return }
  const mesa = mesasLocal.value.find(m => `m:${m.id}` === e.node.id)
  if (mesa) emit('abrir', props.mesas.find(m => m.id === mesa.id) ?? mesa)
}

function encuadrar() {
  fitView({ padding: 0.15, maxZoom: 1.2, duration: 200 })
}

// ---------- Edición ----------
const mesaSel = computed<Mesa | null>(() => mesasLocal.value.find(m => `m:${m.id}` === seleccion.value) ?? null)
const elemSel = computed<ElementoSalon | null>(() => elementosLocal.value.find(e => `e:${e.id}` === seleccion.value) ?? null)

const tamanoDe = (m: Mesa): 's' | 'm' | 'l' => {
  const lado = m.forma === 'rectangular' ? m.alto : m.ancho
  return lado <= 95 ? 's' : lado >= 130 ? 'l' : 'm'
}

function aplicarMesa(m: Mesa, forma: FormaMesa, tam: 's' | 'm' | 'l') {
  const lado = TAMANOS[tam]
  m.forma = forma
  m.alto = lado
  m.ancho = forma === 'rectangular' ? Math.round(lado * 1.7) : lado
  sucio.value = true
}

function agregarElemento(tipo: TipoElemento) {
  const t = tiposElemento.find(x => x.value === tipo)!
  const id = `nuevo-${Math.random().toString(36).slice(2, 10)}`
  elementosLocal.value.push({ id, zona_id: props.zonaId, tipo, etiqueta: null, pos_x: 20, pos_y: 20, ancho: t.ancho, alto: t.alto })
  seleccion.value = `e:${id}`
  sucio.value = true
}

function quitarElemento(e: ElementoSalon) {
  elementosLocal.value = elementosLocal.value.filter(x => x.id !== e.id)
  if (!e.id.startsWith('nuevo-')) eliminados.value.push(e.id)
  seleccion.value = null
  sucio.value = true
}

function reordenar() {
  mesasLocal.value = ubicar(mesasLocal.value.map(m => ({ ...m, pos_x: null, pos_y: null })))
  sucio.value = true
  nextTick(encuadrar)
}

const guardando = ref(false)
const error = ref('')
async function guardar() {
  guardando.value = true
  error.value = ''
  try {
    await Promise.all([
      guardarPlanoMesas(mesasLocal.value.map(m => ({ id: m.id, pos_x: m.pos_x, pos_y: m.pos_y, ancho: m.ancho, alto: m.alto, forma: m.forma }))),
      guardarElementos(props.negocioId, elementosLocal.value),
      eliminarElementos(eliminados.value),
    ])
    sucio.value = false
    emit('guardado')
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo guardar el plano'
  } finally {
    guardando.value = false
  }
}

defineExpose({ sucio })
</script>

<template>
  <div>
    <!-- Barra de edición -->
    <div v-if="editable" class="d-flex flex-wrap align-center ga-2 mb-3">
      <VMenu>
        <template #activator="{ props: p }">
          <VBtn v-bind="p" variant="tonal" prepend-icon="plus" append-icon="chevron-down">Elemento</VBtn>
        </template>
        <VList density="compact">
          <VListItem v-for="t in tiposElemento" :key="t.value" :prepend-icon="t.icon" :title="t.title" @click="agregarElemento(t.value)" />
        </VList>
      </VMenu>
      <VBtn variant="text" prepend-icon="layout-grid" @click="reordenar">Reordenar mesas</VBtn>
      <VSpacer />
      <VBtn v-if="sucio" variant="text" color="secondary" prepend-icon="undo-2" @click="reiniciar">Descartar</VBtn>
      <VBtn color="primary" prepend-icon="save" :disabled="!sucio" :loading="guardando" @click="guardar">Guardar plano</VBtn>
    </div>
    <ZAlert v-if="error" type="error" class="mb-3">{{ error }}</ZAlert>

    <!-- Lienzo -->
    <div class="plano" :style="{ blockSize: alto ?? 'max(420px, calc(100vh - 300px))' }">
      <VueFlow
        :id="flowId" :nodes="nodes" :nodes-draggable="!!editable" :elements-selectable="!!editable"
        :nodes-connectable="false" :snap-to-grid="!!editable" :snap-grid="[GRID, GRID]"
        :min-zoom="0.3" :max-zoom="2" :zoom-on-double-click="false" :delete-key-code="null"
        fit-view-on-init @node-drag-stop="onDragStop" @node-click="onClick" @pane-click="seleccion = null"
      >
        <Background :gap="20" :pattern-color="colores.border" />
        <template #node-mesa="{ id, data }">
          <MesaNodo v-bind="data" :seleccionada="seleccion === id" :editable="editable" />
        </template>
        <template #node-elemento="{ id, data }">
          <ElementoNodo v-bind="data" :seleccionada="seleccion === id" :editable="editable" />
        </template>
      </VueFlow>

      <!-- Controles de zoom -->
      <div class="plano__controles">
        <VBtn icon="zoom-in" size="small" variant="tonal" @click="zoomIn()" />
        <VBtn icon="zoom-out" size="small" variant="tonal" @click="zoomOut()" />
        <VBtn icon="maximize" size="small" variant="tonal" title="Ver todo" @click="encuadrar" />
      </div>
      <div v-if="!mesasLocal.length && !elementosLocal.length" class="plano__vacio text-medium-emphasis">
        No hay mesas en esta zona.
      </div>
    </div>

    <!-- Panel del elemento seleccionado (editar) -->
    <VCard v-if="editable && (mesaSel || elemSel)" variant="outlined" class="mt-3">
      <VCardText v-if="mesaSel">
        <div class="text-subtitle-1 font-weight-medium mb-3">Mesa {{ mesaSel.numero }}</div>
        <div class="d-flex flex-wrap ga-4">
          <div>
            <div class="text-caption mb-1">Forma</div>
            <VBtnToggle :model-value="mesaSel.forma" mandatory density="comfortable" variant="outlined" divided color="primary"
              @update:model-value="(f: FormaMesa) => aplicarMesa(mesaSel!, f, tamanoDe(mesaSel!))">
              <VBtn value="cuadrada" icon="square" />
              <VBtn value="redonda" icon="circle" />
              <VBtn value="rectangular" icon="rectangle-horizontal" />
            </VBtnToggle>
          </div>
          <div>
            <div class="text-caption mb-1">Tamaño</div>
            <VBtnToggle :model-value="tamanoDe(mesaSel)" mandatory density="comfortable" variant="outlined" divided color="primary"
              @update:model-value="(t: 's' | 'm' | 'l') => aplicarMesa(mesaSel!, mesaSel!.forma, t)">
              <VBtn value="s">Chica</VBtn>
              <VBtn value="m">Mediana</VBtn>
              <VBtn value="l">Grande</VBtn>
            </VBtnToggle>
          </div>
        </div>
      </VCardText>
      <VCardText v-else-if="elemSel">
        <div class="d-flex align-center mb-3">
          <span class="text-subtitle-1 font-weight-medium">{{ tiposElemento.find(t => t.value === elemSel!.tipo)?.title }}</span>
          <VSpacer />
          <VBtn size="small" variant="text" color="error" prepend-icon="trash" @click="quitarElemento(elemSel)">Quitar</VBtn>
        </div>
        <VRow>
          <VCol v-if="elemSel.tipo !== 'pared'" cols="12" sm="4">
            <ZTextField v-model="elemSel.etiqueta" label="Texto" density="compact" hide-details placeholder="Opcional" @update:model-value="sucio = true" />
          </VCol>
          <VCol cols="6" sm="4">
            <div class="text-caption">Ancho</div>
            <VSlider v-model="elemSel.ancho" :min="20" :max="600" :step="10" hide-details thumb-label @update:model-value="sucio = true" />
          </VCol>
          <VCol cols="6" sm="4">
            <div class="text-caption">Alto</div>
            <VSlider v-model="elemSel.alto" :min="10" :max="400" :step="10" hide-details thumb-label @update:model-value="sucio = true" />
          </VCol>
        </VRow>
      </VCardText>
    </VCard>
    <p v-else-if="editable" class="text-caption text-medium-emphasis mt-2 mb-0">
      Arrastra las mesas y elementos para acomodarlos. Toca uno para cambiar su forma o tamaño. Usa dos dedos para mover y hacer zoom.
    </p>
  </div>
</template>

<style scoped>
.plano {
  position: relative; border-radius: 12px; overflow: hidden;
  border: 1px solid rgba(var(--v-border-color), var(--v-border-opacity));
  background: rgb(var(--v-theme-surface));
}
.plano__controles { position: absolute; inset-inline-end: 12px; inset-block-end: 12px; display: flex; flex-direction: column; gap: 6px; z-index: 5; }
.plano__vacio { position: absolute; inset: 0; display: grid; place-items: center; pointer-events: none; }
/* Vue Flow: nodos sin estilos propios (los pinta MesaNodo/ElementoNodo) */
.plano :deep(.vue-flow__node) { padding: 0; border: 0; background: transparent; box-shadow: none; }
</style>
