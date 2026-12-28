<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { ajustarStock, stockDe, type Producto } from '@/services/carta'

/**
 * Indicar cuánto queda de un producto (docs/NEGOCIO.md §18).
 * Plato de cocina: vale solo por hoy. Lo que no pasa por cocina (gaseosas): continúa mañana.
 */
const props = defineProps<{ producto: Producto | null }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ guardado: [mensaje: string] }>()

const cantidad = ref<string | number | null>('')
const guardando = ref(false)
const error = ref('')

const actual = computed<number | null>(() => (props.producto ? stockDe(props.producto) : null))
const dePlato = computed<boolean>(() => props.producto?.prepara_cocina !== false)
const valida = computed<boolean>(() => {
  const t = String(cantidad.value ?? '').trim()
  return /^\d{1,5}$/.test(t)
})

watch(open, abierto => {
  if (!abierto) return
  error.value = ''
  cantidad.value = actual.value == null ? '' : Math.max(0, actual.value)
})

async function guardar(valor: number | null) {
  if (!props.producto) return
  guardando.value = true
  error.value = ''
  try {
    await ajustarStock(props.producto.id, valor)
    emit('guardado', valor == null ? `${props.producto.nombre}: sin límite` : `${props.producto.nombre}: quedan ${valor}`)
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo guardar el stock'
  } finally {
    guardando.value = false
  }
}
const confirmar = () => { if (valida.value) guardar(Number(cantidad.value)) }
</script>

<template>
  <ZDialog v-model="open" :title="producto?.nombre ?? 'Stock'" size="sm" closable>
    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
    <ZAlert v-if="actual != null && actual < 0" type="warning" class="mb-4">
      Se vendieron {{ -actual }} más de lo contado. Cuenta de nuevo y corrige el número.
    </ZAlert>
    <VForm @submit.prevent="confirmar">
      <ZTextField
        v-model="cantidad" :label="dePlato ? '¿Cuántas porciones quedan?' : '¿Cuántas unidades hay?'"
        type="number" inputmode="numeric" min="0" step="1" autofocus persistent-hint
        :hint="dePlato
          ? 'Para pedidos nuevos: no cuentes lo que ya está en cocina. Vale solo por hoy.'
          : 'Baja con cada pedido y continúa mañana.'"
      />
    </VForm>
    <template #actions>
      <VBtn v-if="actual != null" variant="text" color="secondary" :disabled="guardando" @click="guardar(null)">Sin límite</VBtn>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" :disabled="guardando" @click="open = false">Cancelar</VBtn>
      <VBtn :loading="guardando" :disabled="!valida" @click="confirmar">Guardar</VBtn>
    </template>
  </ZDialog>
</template>
