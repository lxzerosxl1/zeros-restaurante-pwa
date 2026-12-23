<script setup lang="ts">
import { ref, watch } from 'vue'
import type { Mesa, Zona } from '@/services/salon'
import { supabase } from '@/services/supabase'
import { qrDataUrl, urlCarta } from '@/utils/enlaces'

/**
 * QR de cada mesa para la carta digital (docs/NEGOCIO.md §17): ver, imprimir todos y regenerar
 * (si alguien copió el código, el QR viejo deja de mostrar la mesa).
 */
const props = defineProps<{ mesas: Mesa[]; zonas: Zona[]; slug: string; negocio: string }>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ cambio: [] }>()

const imagenes = ref<Record<string, string>>({})
const generando = ref(false)
const error = ref('')
const confirmar = ref<Mesa | null>(null)

const tokenDe = (m: Mesa): string => m.qr_token
const zonaDe = (m: Mesa): string => props.zonas.find(z => z.id === m.zona_id)?.nombre ?? ''

async function generar() {
  generando.value = true
  try {
    const r: Record<string, string> = {}
    for (const m of props.mesas) r[m.id] = await qrDataUrl(urlCarta(props.slug, tokenDe(m)), 360)
    imagenes.value = r
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudieron generar los QR'
  } finally {
    generando.value = false
  }
}
watch(open, a => { if (a) { error.value = ''; generar() } })
watch(() => props.mesas, () => { if (open.value) generar() })

async function regenerar() {
  const m = confirmar.value
  confirmar.value = null
  if (!m) return
  const nuevo = crypto.randomUUID().replace(/-/g, '').slice(0, 16)
  const { error: e } = await supabase.from('mesas').update({ qr_token: nuevo }).eq('id', m.id)
  if (e) { error.value = e.message; return }
  emit('cambio')
}

/** Hoja para imprimir: 6 QR por página A4, con número de mesa. */
function imprimir() {
  const tarjetas = props.mesas.map(m => `
    <div class="t">
      <div class="n">${props.negocio}</div>
      <img src="${imagenes.value[m.id] ?? ''}">
      <div class="m">MESA ${m.numero}</div>
      <div class="z">${zonaDe(m)}</div>
      <div class="c">Escanea para ver la carta</div>
    </div>`).join('')
  const w = window.open('', '_blank')
  if (!w) return
  w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>QR de mesas</title><style>
    @page { size: A4; margin: 10mm; }
    body { font-family: system-ui, sans-serif; margin: 0; }
    .g { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8mm; }
    .t { border: 1px dashed #999; border-radius: 4mm; padding: 6mm; text-align: center; break-inside: avoid; }
    .t img { inline-size: 55mm; block-size: 55mm; }
    .n { font-size: 11pt; color: #555; } .m { font-size: 22pt; font-weight: 800; } .z { font-size: 10pt; color: #777; }
    .c { font-size: 11pt; margin-block-start: 2mm; }
  </style></head><body><div class="g">${tarjetas}</div></body></html>`)
  w.document.close()
  setTimeout(() => w.print(), 400)
}
</script>

<template>
  <ZDialog v-model="open" title="QR de mesas" subtitle="Cada mesa tiene su QR: abre la carta digital mostrando el número de mesa" size="lg" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
    <ZAlert v-if="!slug" type="warning" class="mb-4">Configura el link de la carta en Negocio y usuarios.</ZAlert>
    <VProgressLinear v-if="generando" indeterminate color="primary" class="mb-3" />
    <VRow density="compact">
      <VCol v-for="m in mesas" :key="m.id" cols="6" sm="4" md="3">
        <VCard variant="outlined" class="text-center pa-3 h-100">
          <VImg v-if="imagenes[m.id]" :src="imagenes[m.id]" aspect-ratio="1" class="mb-2" />
          <div class="text-h6">Mesa {{ m.numero }}</div>
          <div class="text-caption text-medium-emphasis mb-2">{{ zonaDe(m) }}</div>
          <div class="d-flex justify-center ga-1">
            <VBtn icon="external-link" size="small" variant="text" :href="urlCarta(slug, tokenDe(m))" target="_blank" title="Abrir" />
            <VBtn icon="file-down" size="small" variant="text" :href="imagenes[m.id]" :download="`QR mesa ${m.numero}.png`" title="Descargar" />
            <VBtn icon="refresh-cw" size="small" variant="text" color="warning" title="Regenerar QR" @click="confirmar = m" />
          </div>
        </VCard>
      </VCol>
    </VRow>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="open = false">Cerrar</VBtn>
      <VBtn prepend-icon="printer" :disabled="generando || !mesas.length" @click="imprimir">Imprimir todos</VBtn>
    </template>
  </ZDialog>

  <ZDialog :model-value="!!confirmar" title="¿Regenerar QR?" size="sm" @update:model-value="v => !v && (confirmar = null)">
    El QR impreso de la mesa {{ confirmar?.numero }} dejará de indicar la mesa (seguirá abriendo la carta general). Tendrás que imprimir el nuevo.
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="confirmar = null">Cancelar</VBtn>
      <VBtn color="warning" @click="regenerar">Regenerar</VBtn>
    </template>
  </ZDialog>
</template>
