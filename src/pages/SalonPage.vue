<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { integerValidator, requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import {
  darDeBajaMesa, eliminarZona, guardarMesas, guardarZona, listarElementos, listarMesasPlano, listarZonas,
  type ElementoSalon, type Mesa, type MesaInput, type Zona,
} from '@/services/salon'
import PlanoSalon from '@/components/plano/PlanoSalon.vue'
import QrMesasDialog from '@/components/QrMesasDialog.vue'
import { obtenerNegocio } from '@/services/negocio'

/** Configuración del salón (solo admin): zonas y mesas. El estado de las mesas lo maneja el mozo. */
const { negocioActual } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const zonas = ref<Zona[]>([])
const mesas = ref<Mesa[]>([])
const elementos = ref<ElementoSalon[]>([])
const vista = ref<'mesas' | 'plano'>('mesas')
const dialogQr = ref(false)
const negocioSlug = ref('')
async function abrirQr() {
  try { negocioSlug.value = (await obtenerNegocio(negocioId.value)).slug } catch { negocioSlug.value = '' }
  dialogQr.value = true
}
const zonaSel = ref<string>('todas')
const cargando = ref(false)
const guardando = ref(false)
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }
const msg = (e: unknown, def: string): string => e instanceof Error ? e.message : def

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    ;[zonas.value, mesas.value, elementos.value] = await Promise.all([
      listarZonas(negocioId.value), listarMesasPlano(negocioId.value), listarElementos(negocioId.value),
    ])
  } catch (e) {
    avisar(msg(e, 'No se pudo cargar el salón'), 'error')
  } finally {
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })

const mesasVisibles = computed<Mesa[]>(() =>
  zonaSel.value === 'todas' ? mesas.value : mesas.value.filter(m => (m.zona_id ?? 'sin') === zonaSel.value))
const nombreZona = (id: string | null): string => zonas.value.find(z => z.id === id)?.nombre ?? 'Sin zona'
const zonaActual = computed<Zona | null>(() => zonas.value.find(z => z.id === zonaSel.value) ?? null)
const haySinZona = computed<boolean>(() => mesas.value.some(m => !m.zona_id))
/** El plano es por zona: "Todas" muestra la primera zona. */
const zonaPlano = computed<string | null>(() =>
  zonaSel.value === 'sin' ? null : zonaSel.value === 'todas' ? zonas.value[0]?.id ?? null : zonaSel.value)
watch(vista, v => { if (v === 'plano' && zonaSel.value === 'todas' && zonas.value.length) zonaSel.value = zonas.value[0]!.id })

const estadoMesa: Record<Mesa['estado'], { color: string; texto: string }> = {
  libre: { color: 'success', texto: 'Libre' },
  ocupada: { color: 'warning', texto: 'Ocupada' },
  por_cobrar: { color: 'info', texto: 'Por cobrar' },
}

// ---------- Zonas ----------
const dialogZona = ref(false)
const formZona = ref()
const zona = ref<{ id?: string; nombre: string; orden: number }>({ nombre: '', orden: 0 })
const confirmarZona = ref(false)

function nuevaZona() {
  zona.value = { nombre: '', orden: zonas.value.length + 1 }
  dialogZona.value = true
}
function editarZona(z: Zona) {
  zona.value = { id: z.id, nombre: z.nombre, orden: z.orden }
  dialogZona.value = true
}
async function guardarZ() {
  if (!(await formZona.value.validate()).valid) return
  guardando.value = true
  try {
    await guardarZona(negocioId.value, { ...zona.value, nombre: zona.value.nombre.trim(), orden: Number(zona.value.orden) || 0 })
    dialogZona.value = false
    avisar(zona.value.id ? 'Zona actualizada' : 'Zona creada')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo guardar'), 'error') } finally { guardando.value = false }
}
async function eliminarZ() {
  if (!zonaActual.value) return
  guardando.value = true
  try {
    await eliminarZona(zonaActual.value.id)
    confirmarZona.value = false
    zonaSel.value = 'todas'
    avisar('Zona eliminada')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo eliminar'), 'error') } finally { guardando.value = false }
}

// ---------- Mesas ----------
const dialogMesa = ref(false)
const formMesa = ref()
const mesa = ref<MesaInput>({ zona_id: null, numero: '', capacidad: 4 })
const mesaAEliminar = ref<Mesa | null>(null)

function nuevaMesa() {
  mesa.value = { zona_id: zonaActual.value?.id ?? null, numero: String(mesas.value.length + 1), capacidad: 4 }
  dialogMesa.value = true
}
function editarMesa(m: Mesa) {
  mesa.value = { id: m.id, zona_id: m.zona_id, numero: m.numero, capacidad: m.capacidad }
  dialogMesa.value = true
}
const numeroLibre = (v: unknown): true | string =>
  !mesas.value.some(m => m.numero === String(v).trim() && m.id !== mesa.value.id) || 'Ya existe una mesa con ese número'

async function guardarM() {
  if (!(await formMesa.value.validate()).valid) return
  guardando.value = true
  try {
    await guardarMesas(negocioId.value, [{ ...mesa.value, numero: mesa.value.numero.trim(), capacidad: Number(mesa.value.capacidad) || 1 }])
    dialogMesa.value = false
    avisar(mesa.value.id ? 'Mesa actualizada' : 'Mesa creada')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo guardar'), 'error') } finally { guardando.value = false }
}
async function eliminarM() {
  if (!mesaAEliminar.value) return
  if (mesaAEliminar.value.estado !== 'libre') {
    avisar('Solo se puede eliminar una mesa libre', 'warning')
    mesaAEliminar.value = null
    return
  }
  guardando.value = true
  try {
    await darDeBajaMesa(mesaAEliminar.value.id)
    mesaAEliminar.value = null
    avisar('Mesa eliminada')
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudo eliminar'), 'error') } finally { guardando.value = false }
}

// ---------- Crear varias ----------
const dialogVarias = ref(false)
const formVarias = ref()
const rango = ref({ desde: 1, hasta: 10, capacidad: 4, zona_id: null as string | null })

function abrirVarias() {
  const max = Math.max(0, ...mesas.value.map(m => Number(m.numero) || 0))
  rango.value = { desde: max + 1, hasta: max + 10, capacidad: 4, zona_id: zonaActual.value?.id ?? null }
  dialogVarias.value = true
}
const cantidadRango = computed<number>(() => Math.max(0, Number(rango.value.hasta) - Number(rango.value.desde) + 1))

async function crearVarias() {
  if (!(await formVarias.value.validate()).valid) return
  if (cantidadRango.value < 1 || cantidadRango.value > 100) return avisar('El rango debe tener entre 1 y 100 mesas', 'warning')
  const existentes = new Set(mesas.value.map(m => m.numero))
  const nuevas: MesaInput[] = []
  for (let n = Number(rango.value.desde); n <= Number(rango.value.hasta); n++) {
    if (!existentes.has(String(n))) nuevas.push({ numero: String(n), zona_id: rango.value.zona_id, capacidad: Number(rango.value.capacidad) || 4 })
  }
  if (!nuevas.length) return avisar('Esas mesas ya existen', 'warning')
  guardando.value = true
  try {
    await guardarMesas(negocioId.value, nuevas)
    dialogVarias.value = false
    avisar(`${nuevas.length} mesas creadas`)
    await cargar()
  } catch (e) { avisar(msg(e, 'No se pudieron crear'), 'error') } finally { guardando.value = false }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <VCard v-else title="Salón" subtitle="Zonas y mesas del local">
    <template #append>
      <div class="d-flex flex-wrap ga-2">
        <VBtnToggle v-model="vista" mandatory density="comfortable" variant="outlined" divided color="primary">
          <VBtn value="mesas" prepend-icon="layout-grid">Mesas</VBtn>
          <VBtn value="plano" prepend-icon="pencil-ruler">Plano</VBtn>
        </VBtnToggle>
        <VBtn variant="tonal" color="secondary" prepend-icon="qr-code" @click="abrirQr">QR de mesas</VBtn>
        <VBtn variant="tonal" color="secondary" prepend-icon="map-pin-plus" @click="nuevaZona">Zona</VBtn>
        <VBtn variant="tonal" prepend-icon="copy-plus" @click="abrirVarias">Varias mesas</VBtn>
        <VBtn prepend-icon="plus" @click="nuevaMesa">Mesa</VBtn>
      </div>
    </template>

    <VTabs v-model="zonaSel" color="primary" show-arrows class="px-4">
      <VTab v-if="vista === 'mesas' || !zonas.length" value="todas">Todas ({{ mesas.length }})</VTab>
      <VTab v-for="z in zonas" :key="z.id" :value="z.id">{{ z.nombre }}</VTab>
      <VTab v-if="haySinZona && zonas.length" value="sin">Sin zona</VTab>
    </VTabs>
    <VDivider />
    <VProgressLinear v-if="cargando" indeterminate color="primary" />

    <VCardText v-if="vista === 'plano'">
      <PlanoSalon
        :negocio-id="negocioId" :zona-id="zonaPlano" :mesas="mesas" :elementos="elementos" editable
        @guardado="avisar('Plano guardado'); cargar()"
      />
    </VCardText>

    <VCardText v-else>
      <div v-if="zonaActual" class="d-flex justify-end ga-2 mb-3">
        <VBtn size="small" variant="text" prepend-icon="pencil" @click="editarZona(zonaActual)">Editar zona</VBtn>
        <VBtn size="small" variant="text" color="error" prepend-icon="trash" @click="confirmarZona = true">Eliminar zona</VBtn>
      </div>

      <VRow>
        <VCol v-for="m in mesasVisibles" :key="m.id" cols="6" sm="4" md="3" lg="2">
          <VCard variant="outlined" class="h-100 text-center" @click="editarMesa(m)">
            <VCardText class="pa-4">
              <VAvatar color="primary" variant="tonal" size="48" class="mb-2"><VIcon icon="armchair" /></VAvatar>
              <h5 class="text-h5">Mesa {{ m.numero }}</h5>
              <p class="text-caption text-medium-emphasis mb-2">{{ nombreZona(m.zona_id) }} · {{ m.capacidad }} pers.</p>
              <VChip :color="estadoMesa[m.estado].color" size="small" label>{{ estadoMesa[m.estado].texto }}</VChip>
            </VCardText>
            <VBtn
              icon="trash" size="x-small" variant="text" color="error" class="position-absolute"
              style="inset-block-start: 4px; inset-inline-end: 4px" @click.stop="mesaAEliminar = m"
            />
          </VCard>
        </VCol>
      </VRow>

      <div v-if="!mesasVisibles.length && !cargando" class="text-center py-10">
        <VIcon icon="armchair" size="40" class="mb-2 text-medium-emphasis" />
        <p class="text-medium-emphasis mb-0">No hay mesas aquí. Crea una o usa «Varias mesas».</p>
      </div>
    </VCardText>
  </VCard>

  <!-- Zona -->
  <ZDialog v-model="dialogZona" :title="zona.id ? 'Editar zona' : 'Nueva zona'" size="sm" closable>
    <VForm ref="formZona" @submit.prevent="guardarZ">
      <VRow>
        <VCol cols="8"><ZTextField v-model="zona.nombre" label="Nombre" placeholder="Terraza" :rules="[requiredValidator]" autofocus /></VCol>
        <VCol cols="4"><ZTextField v-model="zona.orden" label="Orden" type="number" min="0" /></VCol>
      </VRow>
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogZona = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardarZ">Guardar</VBtn>
    </template>
  </ZDialog>

  <ZDialog v-model="confirmarZona" title="¿Eliminar zona?" size="sm">
    Se eliminará «{{ zonaActual?.nombre }}». Sus mesas no se borran: quedan «Sin zona».
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="confirmarZona = false">Cancelar</VBtn>
      <VBtn color="error" :loading="guardando" @click="eliminarZ">Eliminar</VBtn>
    </template>
  </ZDialog>

  <!-- Mesa -->
  <ZDialog v-model="dialogMesa" :title="mesa.id ? `Editar mesa ${mesa.numero}` : 'Nueva mesa'" size="sm" closable>
    <VForm ref="formMesa" @submit.prevent="guardarM">
      <VRow>
        <VCol cols="6"><ZTextField v-model="mesa.numero" label="Número" :rules="[requiredValidator, numeroLibre]" autofocus /></VCol>
        <VCol cols="6"><ZTextField v-model="mesa.capacidad" label="Personas" type="number" min="1" :rules="[requiredValidator, integerValidator]" /></VCol>
        <VCol cols="12">
          <ZSelect v-model="mesa.zona_id" label="Zona" :items="zonas" item-title="nombre" item-value="id" placeholder="Sin zona" clearable />
        </VCol>
      </VRow>
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogMesa = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardarM">Guardar</VBtn>
    </template>
  </ZDialog>

  <ZDialog :model-value="!!mesaAEliminar" title="¿Eliminar mesa?" size="sm" @update:model-value="v => !v && (mesaAEliminar = null)">
    La mesa {{ mesaAEliminar?.numero }} dejará de aparecer. Los pedidos anteriores no se modifican.
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="mesaAEliminar = null">Cancelar</VBtn>
      <VBtn color="error" :loading="guardando" @click="eliminarM">Eliminar</VBtn>
    </template>
  </ZDialog>

  <!-- Varias mesas -->
  <ZDialog v-model="dialogVarias" title="Crear varias mesas" size="sm" closable>
    <VForm ref="formVarias" @submit.prevent="crearVarias">
      <VRow>
        <VCol cols="6"><ZTextField v-model="rango.desde" label="Desde la mesa" type="number" min="1" :rules="[requiredValidator, integerValidator]" /></VCol>
        <VCol cols="6"><ZTextField v-model="rango.hasta" label="Hasta la mesa" type="number" min="1" :rules="[requiredValidator, integerValidator]" /></VCol>
        <VCol cols="6"><ZTextField v-model="rango.capacidad" label="Personas c/u" type="number" min="1" :rules="[requiredValidator, integerValidator]" /></VCol>
        <VCol cols="6">
          <ZSelect v-model="rango.zona_id" label="Zona" :items="zonas" item-title="nombre" item-value="id" placeholder="Sin zona" clearable />
        </VCol>
      </VRow>
      <p class="text-body-2 text-medium-emphasis mt-2 mb-0">Se crearán {{ cantidadRango }} mesas (se omiten las que ya existen).</p>
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogVarias = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="crearVarias">Crear</VBtn>
    </template>
  </ZDialog>

  <QrMesasDialog
    v-model="dialogQr" :mesas="mesas" :zonas="zonas" :slug="negocioSlug" :negocio="negocioActual?.negocio ?? ''"
    @cambio="avisar('QR regenerado'); cargar()"
  />

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="3000">{{ aviso.text }}</VSnackbar>
</template>
