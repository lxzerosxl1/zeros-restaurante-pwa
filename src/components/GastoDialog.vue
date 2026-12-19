<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { metodosAbono, type MetodoPago } from '@/services/caja'
import { guardarGasto, type CategoriaGasto, type Gasto } from '@/services/gastos'
import { hoyISO } from '@/utils/formato'

/** Registrar / editar un gasto. Si "sale de la caja de hoy", se resta del efectivo esperado al cerrar. */
const props = defineProps<{
  negocioId: string
  categorias: CategoriaGasto[]
  /** Caja abierta ahora (null si no hay). */
  cajaId: string | null
  gasto?: Gasto | null
}>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ guardado: [mensaje: string] }>()
const { user } = useSession()

const form = ref()
const guardando = ref(false)
const error = ref('')
const datos = ref({
  categoria_id: '', monto: '' as number | string, descripcion: '', proveedor: '',
  metodo: 'efectivo' as MetodoPago, fecha: hoyISO(), deCaja: true,
})

const esNuevo = computed<boolean>(() => !props.gasto)
const puedeDeCaja = computed<boolean>(() => !!props.cajaId && datos.value.fecha === hoyISO())

watch(open, abierto => {
  if (!abierto) return
  error.value = ''
  const g = props.gasto
  datos.value = g
    ? { categoria_id: g.categoria_id ?? '', monto: g.monto, descripcion: g.descripcion ?? '', proveedor: g.proveedor ?? '',
        metodo: g.metodo, fecha: g.fecha, deCaja: !!g.caja_id }
    : { categoria_id: '', monto: '', descripcion: '', proveedor: '', metodo: 'efectivo', fecha: hoyISO(), deCaja: !!props.cajaId }
})

const montoValido = (v: unknown) => Number(v) > 0 || 'Ingresa un monto mayor a 0'

async function guardar() {
  if (!(await form.value.validate()).valid) return
  if (!datos.value.categoria_id) return (error.value = 'Elige una categoría')
  const cat = props.categorias.find(c => c.id === datos.value.categoria_id)
  if (!cat || !user.value) return
  guardando.value = true
  error.value = ''
  try {
    const d = datos.value
    await guardarGasto(props.negocioId, user.value.id, cat.nombre, {
      id: props.gasto?.id,
      categoria_id: cat.id,
      monto: Math.round(Number(d.monto) * 100) / 100,
      descripcion: d.descripcion.trim() || null,
      proveedor: d.proveedor.trim() || null,
      metodo: d.metodo,
      fecha: d.fecha,
      // Si ya estaba en una caja (abierta) y sigue marcado, se mantiene esa caja
      caja_id: d.deCaja && puedeDeCaja.value ? props.cajaId : (d.deCaja ? props.gasto?.caja_id ?? null : null),
    })
    emit('guardado', esNuevo.value ? 'Gasto registrado' : 'Gasto actualizado')
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo guardar'
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <ZDialog v-model="open" :title="esNuevo ? 'Registrar gasto' : 'Editar gasto'" size="sm" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
    <VForm ref="form" @submit.prevent="guardar">
      <ZTextField
        v-model="datos.monto" label="Monto" type="number" min="0" step="0.10" prefix="S/"
        :rules="[requiredValidator, montoValido]" class="mb-4" autofocus
      />

      <div class="text-body-2 mb-2">Categoría</div>
      <div class="d-flex flex-wrap ga-2 mb-5">
        <VChip
          v-for="c in categorias" :key="c.id" :prepend-icon="c.icono" label
          :color="datos.categoria_id === c.id ? 'primary' : undefined" :variant="datos.categoria_id === c.id ? 'flat' : 'outlined'"
          @click="datos.categoria_id = c.id"
        >{{ c.nombre }}</VChip>
      </div>

      <ZTextField v-model="datos.descripcion" label="Detalle" placeholder="Pollo, verduras, balón de gas…" class="mb-4" />
      <VRow>
        <VCol cols="12" sm="6"><ZTextField v-model="datos.proveedor" label="Proveedor" placeholder="Opcional" /></VCol>
        <VCol cols="12" sm="6"><ZTextField v-model="datos.fecha" label="Fecha" type="date" :max="hoyISO()" :rules="[requiredValidator]" /></VCol>
      </VRow>

      <div class="text-body-2 mt-4 mb-2">Se pagó con</div>
      <div class="d-flex flex-wrap ga-2 mb-4">
        <VChip
          v-for="m in metodosAbono" :key="m.value" :prepend-icon="m.icon" label
          :color="datos.metodo === m.value ? 'primary' : undefined" :variant="datos.metodo === m.value ? 'flat' : 'outlined'"
          @click="datos.metodo = m.value"
        >{{ m.title }}</VChip>
      </div>

      <ZSwitch
        v-model="datos.deCaja" color="warning" :disabled="!puedeDeCaja && !gasto?.caja_id"
        label="Sale de la caja de hoy"
        :hint="puedeDeCaja
          ? (datos.metodo === 'efectivo' ? 'Se restará del efectivo esperado al cerrar la caja.' : 'Queda registrado en el turno (no resta efectivo).')
          : 'No hay caja abierta hoy: se registra como pagado aparte.'"
        persistent-hint
      />
    </VForm>

    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" :disabled="guardando" @click="open = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardar">Guardar</VBtn>
    </template>
  </ZDialog>
</template>
