<script setup lang="ts">
import { ref, watch } from 'vue'
import { isoFecha } from '@/utils/periodo'

/** Periodo para reportes: accesos rápidos + fechas Desde/Hasta (v-model:desde / v-model:hasta, YYYY-MM-DD). */
const desde = defineModel<string>('desde', { required: true })
const hasta = defineModel<string>('hasta', { required: true })

type Rapido = 'hoy' | 'ayer' | 'semana' | 'mes' | 'mes_anterior' | 'rango'
const opciones: { value: Rapido; title: string }[] = [
  { value: 'hoy', title: 'Hoy' }, { value: 'ayer', title: 'Ayer' }, { value: 'semana', title: 'Esta semana' },
  { value: 'mes', title: 'Este mes' }, { value: 'mes_anterior', title: 'Mes anterior' }, { value: 'rango', title: 'Fechas' },
]
const rapido = ref<Rapido>('hoy')

function aplicar(r: Rapido) {
  const hoy = new Date()
  const f = (y: number, m: number, d: number) => isoFecha(new Date(y, m, d))
  if (r === 'hoy') { desde.value = isoFecha(hoy); hasta.value = isoFecha(hoy) }
  if (r === 'ayer') { const a = new Date(hoy); a.setDate(a.getDate() - 1); desde.value = isoFecha(a); hasta.value = isoFecha(a) }
  if (r === 'semana') { const l = new Date(hoy); l.setDate(hoy.getDate() - ((hoy.getDay() + 6) % 7)); desde.value = isoFecha(l); hasta.value = isoFecha(hoy) }
  if (r === 'mes') { desde.value = f(hoy.getFullYear(), hoy.getMonth(), 1); hasta.value = isoFecha(hoy) }
  if (r === 'mes_anterior') { desde.value = f(hoy.getFullYear(), hoy.getMonth() - 1, 1); hasta.value = f(hoy.getFullYear(), hoy.getMonth(), 0) }
}
watch(rapido, r => { if (r !== 'rango') aplicar(r) })
</script>

<template>
  <div>
    <div class="d-flex flex-wrap ga-2 mb-4">
      <VChip
        v-for="o in opciones" :key="o.value" label :color="rapido === o.value ? 'primary' : undefined"
        :variant="rapido === o.value ? 'flat' : 'outlined'" @click="rapido = o.value"
      >{{ o.title }}</VChip>
    </div>
    <VRow>
      <VCol cols="6">
        <ZTextField v-model="desde" type="date" label="Desde" hide-details @update:model-value="rapido = 'rango'" />
      </VCol>
      <VCol cols="6">
        <ZTextField v-model="hasta" type="date" label="Hasta" hide-details @update:model-value="rapido = 'rango'" />
      </VCol>
    </VRow>
  </div>
</template>
