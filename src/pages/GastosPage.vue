<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { ability } from '@/plugins/ability'
import { cajaAbierta, nombreMetodo } from '@/services/caja'
import {
  eliminarGasto, guardarCategoriaGasto, listarCategoriasGasto, listarGastos,
  type CategoriaGasto, type Gasto,
} from '@/services/gastos'
import { hoyISO, soles } from '@/utils/formato'
import GastoDialog from '@/components/GastoDialog.vue'

/** Gastos del negocio: registro, resumen por categoría y por periodo (docs/NEGOCIO.md §10). */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')
const esAdmin = computed<boolean>(() => ability.can({ action: 'manage', subject: 'all' }))

const categorias = ref<CategoriaGasto[]>([])
const gastos = ref<Gasto[]>([])
const cajaId = ref<string | null>(null)
const cargando = ref(false)
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }
const msg = (e: unknown, def: string): string => e instanceof Error ? e.message : def

// ---------- Periodo ----------
type Periodo = 'hoy' | 'semana' | 'mes' | 'rango'
const periodo = ref<Periodo>('hoy')
const desdeRango = ref(hoyISO())
const hastaRango = ref(hoyISO())
const iso = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`

const rango = computed<{ desde: string; hasta: string }>(() => {
  const hoy = new Date()
  if (periodo.value === 'semana') {
    const lunes = new Date(hoy)
    lunes.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7))
    return { desde: iso(lunes), hasta: iso(hoy) }
  }
  if (periodo.value === 'mes') return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(hoy) }
  if (periodo.value === 'rango') return { desde: desdeRango.value, hasta: hastaRango.value }
  return { desde: iso(hoy), hasta: iso(hoy) }
})

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    const [cs, gs, caja] = await Promise.all([
      listarCategoriasGasto(negocioId.value),
      listarGastos(negocioId.value, rango.value.desde, rango.value.hasta),
      cajaAbierta(negocioId.value),
    ])
    categorias.value = cs
    gastos.value = gs
    cajaId.value = caja?.id ?? null
  } catch (e) {
    avisar(msg(e, 'No se pudo cargar los gastos'), 'error')
  } finally {
    cargando.value = false
  }
}
watch([negocioId, rango], cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['gastos'], cargar)

// ---------- Resumen ----------
const total = computed<number>(() => gastos.value.reduce((s, g) => s + g.monto, 0))
const deCaja = computed<number>(() => gastos.value.filter(g => g.caja_id && g.metodo === 'efectivo').reduce((s, g) => s + g.monto, 0))
const aparte = computed<number>(() => total.value - deCaja.value)

const iconoDe = (g: Gasto): string => categorias.value.find(c => c.id === g.categoria_id)?.icono ?? 'receipt'
const porCategoria = computed(() => {
  const r = new Map<string, { nombre: string; icono: string; monto: number }>()
  for (const g of gastos.value) {
    const k = g.categoria_id ?? g.categoria
    const actual = r.get(k) ?? { nombre: g.categoria, icono: iconoDe(g), monto: 0 }
    actual.monto += g.monto
    r.set(k, actual)
  }
  return [...r.values()].sort((a, b) => b.monto - a.monto)
})

const porDia = computed(() => {
  const r = new Map<string, Gasto[]>()
  for (const g of gastos.value) r.set(g.fecha, [...(r.get(g.fecha) ?? []), g])
  return [...r.entries()].map(([fecha, items]) => ({ fecha, items, total: items.reduce((s, g) => s + g.monto, 0) }))
})
const fechaLarga = (f: string): string => f === hoyISO()
  ? 'Hoy'
  : new Date(`${f}T12:00:00`).toLocaleDateString('es-PE', { weekday: 'long', day: 'numeric', month: 'long' })

// ---------- Registrar / editar / eliminar ----------
const dialogGasto = ref(false)
const gastoSel = ref<Gasto | null>(null)
const gastoAEliminar = ref<Gasto | null>(null)

function nuevo() {
  gastoSel.value = null
  dialogGasto.value = true
}
function editar(g: Gasto) {
  if (g.cajaCerrada) return avisar('Este gasto es de una caja ya cerrada: no se puede modificar', 'warning')
  gastoSel.value = g
  dialogGasto.value = true
}
async function onGuardado(m: string) {
  avisar(m)
  await cargar()
}
async function confirmarEliminar() {
  const g = gastoAEliminar.value
  if (!g) return
  try {
    await eliminarGasto(g.id)
    gastoAEliminar.value = null
    avisar('Gasto eliminado')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo eliminar'), 'error'); gastoAEliminar.value = null }
}

// ---------- Categorías (admin) ----------
const dialogCats = ref(false)
const todasCats = ref<CategoriaGasto[]>([])
const nuevaCat = ref('')
const iconosCat = ['shopping-basket', 'flame', 'zap', 'droplet', 'users', 'house', 'package', 'wrench', 'receipt', 'truck', 'sparkles', 'megaphone']
const iconoNueva = ref('receipt')

async function abrirCats() {
  todasCats.value = await listarCategoriasGasto(negocioId.value, true)
  nuevaCat.value = ''
  dialogCats.value = true
}
async function guardarCat(c: CategoriaGasto) {
  try {
    await guardarCategoriaGasto(negocioId.value, { ...c, nombre: c.nombre.trim() })
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo guardar'), 'error') }
}
async function agregarCat() {
  if (!nuevaCat.value.trim()) return
  try {
    await guardarCategoriaGasto(negocioId.value, { nombre: nuevaCat.value.trim(), icono: iconoNueva.value, orden: todasCats.value.length + 1, activo: true })
    todasCats.value = await listarCategoriasGasto(negocioId.value, true)
    nuevaCat.value = ''
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo crear'), 'error') }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <template v-else>
    <!-- Encabezado -->
    <div class="d-flex align-center flex-wrap ga-3 mb-4">
      <h4 class="text-h4">Gastos</h4>
      <VSpacer />
      <VBtn v-if="esAdmin" variant="tonal" color="secondary" prepend-icon="tags" @click="abrirCats">Categorías</VBtn>
      <VBtn prepend-icon="plus" @click="nuevo">Registrar gasto</VBtn>
    </div>

    <!-- Periodo -->
    <div class="d-flex flex-wrap align-center ga-2 mb-4">
      <VBtnToggle v-model="periodo" mandatory color="primary" variant="outlined" density="comfortable" divided>
        <VBtn value="hoy">Hoy</VBtn>
        <VBtn value="semana">Semana</VBtn>
        <VBtn value="mes">Mes</VBtn>
        <VBtn value="rango" prepend-icon="calendar">Fechas</VBtn>
      </VBtnToggle>
      <template v-if="periodo === 'rango'">
        <ZTextField v-model="desdeRango" type="date" label="Desde" density="compact" hide-details style="max-inline-size: 170px" />
        <ZTextField v-model="hastaRango" type="date" label="Hasta" density="compact" hide-details style="max-inline-size: 170px" />
      </template>
      <VProgressCircular v-if="cargando" indeterminate size="20" width="2" color="primary" />
    </div>

    <!-- Resumen -->
    <VRow class="mb-2">
      <VCol cols="12" sm="4">
        <VCard><VCardText>
          <div class="text-caption">Total gastado</div>
          <div class="text-h4 text-error">{{ soles(total) }}</div>
          <div class="text-caption text-medium-emphasis">{{ gastos.length }} gastos</div>
        </VCardText></VCard>
      </VCol>
      <VCol cols="6" sm="4">
        <VCard><VCardText>
          <div class="text-caption">Salió de la caja (efectivo)</div>
          <div class="text-h5">{{ soles(deCaja) }}</div>
        </VCardText></VCard>
      </VCol>
      <VCol cols="6" sm="4">
        <VCard><VCardText>
          <div class="text-caption">Pagado aparte</div>
          <div class="text-h5">{{ soles(aparte) }}</div>
        </VCardText></VCard>
      </VCol>
    </VRow>

    <VRow>
      <!-- Por categoría -->
      <VCol cols="12" md="4">
        <VCard title="Por categoría">
          <VCardText>
            <div v-for="c in porCategoria" :key="c.nombre" class="mb-4">
              <div class="d-flex align-center ga-2 mb-1">
                <VIcon :icon="c.icono" size="18" color="primary" />
                <span class="text-body-2 flex-grow-1">{{ c.nombre }}</span>
                <span class="text-body-2 font-weight-medium">{{ soles(c.monto) }}</span>
              </div>
              <VProgressLinear :model-value="total ? (c.monto / total) * 100 : 0" color="primary" rounded height="6" />
            </div>
            <p v-if="!porCategoria.length" class="text-medium-emphasis mb-0">Sin gastos en este periodo.</p>
          </VCardText>
        </VCard>
      </VCol>

      <!-- Lista por día -->
      <VCol cols="12" md="8">
        <VCard>
          <template v-for="d in porDia" :key="d.fecha">
            <div class="d-flex justify-space-between align-center px-4 pt-4 pb-1">
              <span class="text-overline">{{ fechaLarga(d.fecha) }}</span>
              <span class="text-body-2 font-weight-medium">{{ soles(d.total) }}</span>
            </div>
            <VList density="comfortable" class="py-0">
              <VListItem v-for="g in d.items" :key="g.id" @click="editar(g)">
                <template #prepend>
                  <VAvatar color="error" variant="tonal" size="38" class="me-1"><VIcon :icon="iconoDe(g)" size="20" /></VAvatar>
                </template>
                <VListItemTitle>{{ g.descripcion || g.categoria }}</VListItemTitle>
                <VListItemSubtitle>
                  {{ [g.descripcion ? g.categoria : null, g.proveedor, nombreMetodo(g.metodo)].filter(Boolean).join(' · ') }}
                </VListItemSubtitle>
                <template #append>
                  <div class="d-flex align-center ga-2">
                    <VChip v-if="g.caja_id" size="x-small" label color="warning" :prepend-icon="g.cajaCerrada ? 'lock' : undefined">Caja</VChip>
                    <span class="font-weight-medium text-no-wrap">{{ soles(g.monto) }}</span>
                    <VBtn
                      v-if="!g.cajaCerrada" icon="trash" size="x-small" variant="text" color="error"
                      @click.stop="gastoAEliminar = g"
                    />
                  </div>
                </template>
              </VListItem>
            </VList>
            <VDivider />
          </template>
          <div v-if="!gastos.length && !cargando" class="text-center py-12">
            <VIcon icon="receipt" size="40" class="mb-2 text-medium-emphasis" />
            <p class="text-medium-emphasis mb-0">No hay gastos en este periodo.</p>
          </div>
        </VCard>
      </VCol>
    </VRow>
  </template>

  <GastoDialog v-model="dialogGasto" :negocio-id="negocioId" :categorias="categorias" :caja-id="cajaId" :gasto="gastoSel" @guardado="onGuardado" />

  <ZDialog :model-value="!!gastoAEliminar" title="¿Eliminar gasto?" size="sm" @update:model-value="v => !v && (gastoAEliminar = null)">
    Se eliminará «{{ gastoAEliminar?.descripcion || gastoAEliminar?.categoria }}» por {{ soles(gastoAEliminar?.monto ?? 0) }}.
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="gastoAEliminar = null">Cancelar</VBtn>
      <VBtn color="error" @click="confirmarEliminar">Eliminar</VBtn>
    </template>
  </ZDialog>

  <!-- Categorías (admin) -->
  <ZDialog v-model="dialogCats" title="Categorías de gasto" size="sm" closable scrollable>
    <div v-for="c in todasCats" :key="c.id" class="d-flex align-center ga-2 mb-3">
      <VIcon :icon="c.icono" color="primary" />
      <ZTextField v-model="c.nombre" density="compact" hide-details :rules="[requiredValidator]" @blur="guardarCat(c)" />
      <ZSwitch v-model="c.activo" color="success" hide-details density="compact" :title="c.activo ? 'Activa' : 'Oculta'" @update:model-value="guardarCat(c)" />
    </div>
    <VDivider class="my-4" />
    <div class="text-body-2 mb-2">Nueva categoría</div>
    <div class="d-flex flex-wrap ga-1 mb-3">
      <VBtn
        v-for="i in iconosCat" :key="i" :icon="i" size="small" :variant="iconoNueva === i ? 'flat' : 'text'"
        :color="iconoNueva === i ? 'primary' : undefined" @click="iconoNueva = i"
      />
    </div>
    <div class="d-flex ga-2">
      <ZTextField v-model="nuevaCat" placeholder="Ej.: Publicidad" density="compact" hide-details @keyup.enter="agregarCat" />
      <VBtn :disabled="!nuevaCat.trim()" @click="agregarCat">Agregar</VBtn>
    </div>
    <template #actions>
      <VSpacer />
      <VBtn @click="dialogCats = false">Listo</VBtn>
    </template>
  </ZDialog>

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="2500">{{ aviso.text }}</VSnackbar>
</template>
