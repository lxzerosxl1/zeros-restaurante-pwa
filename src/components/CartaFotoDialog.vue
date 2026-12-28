<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { stockDe, type Categoria, type Producto } from '@/services/carta'
import { obtenerNegocio } from '@/services/negocio'
import { generarCartaEnFoto, type DatosCartaFoto } from '@/utils/cartaEnFoto'
import { hoyISO } from '@/utils/formato'

/**
 * "Exportar carta en foto": imagen vertical con la carta del día para el estado de WhatsApp.
 * Entra solo lo que se puede pedir hoy: disponible, con stock y, si es plato de menú, que esté en el menú de hoy.
 * En el celular, "Compartir" abre WhatsApp directo; en la computadora se descarga el PNG.
 */
const open = defineModel<boolean>({ default: false })
const props = defineProps<{ productos: Producto[]; categorias: Categoria[]; negocioId: string }>()

const generando = ref(false)
const error = ref('')
const url = ref('')
const archivo = shallowRef<File | null>(null)

const hoy = (): string => hoyISO()
const sePuedePedir = (p: Producto): boolean => p.disponible && (stockDe(p) ?? 1) > 0
const enMenuHoy = (p: Producto): boolean => !!p.tipo_menu && p.menu_fecha === hoy()

/** Compartir archivos: celulares (Android, iPhone). En la computadora casi nunca: ahí se descarga. */
const puedeCompartir = computed<boolean>(() => !!archivo.value && !!navigator.canShare?.({ files: [archivo.value] }))

function datos(negocio: Awaited<ReturnType<typeof obtenerNegocio>>): DatosCartaFoto {
  const vivos = props.productos.filter(sePuedePedir)
  const delMenu = (tipo: 'entrada' | 'segundo') => vivos.filter(p => enMenuHoy(p) && p.tipo_menu === tipo).map(p => p.nombre)
  // A la carta: con precio y, si es plato de menú, solo si hoy está en el menú (si no, hoy no se cocina)
  const aLaCarta = vivos.filter(p => p.precio > 0 && (!p.tipo_menu || enMenuHoy(p)))
  const precio = (p: Producto) => (p.precio_promo != null && p.precio_promo < p.precio && (!p.promo_hasta || p.promo_hasta >= hoy()) ? p.precio_promo : p.precio)
  const ids = new Set(props.categorias.map(c => c.id))
  const categorias = [...props.categorias, { id: '', nombre: 'Otros' } as Categoria]
    .map(c => ({
      nombre: c.nombre,
      items: aLaCarta.filter(p => (c.id ? p.categoria_id === c.id : !p.categoria_id || !ids.has(p.categoria_id)))
        .map(p => ({ nombre: p.nombre, precio: precio(p) })),
    }))
    .filter(c => c.items.length)
  return {
    negocio: negocio.nombre,
    fecha: new Date(),
    precioMenu: negocio.precio_menu,
    entradas: delMenu('entrada'),
    segundos: delMenu('segundo'),
    categorias,
    telefono: negocio.telefono,
    horario: `${negocio.hora_apertura} a ${negocio.hora_cierre}`,
  }
}

function limpiar() {
  if (url.value) URL.revokeObjectURL(url.value)
  url.value = ''
  archivo.value = null
}

async function generar() {
  limpiar()
  error.value = ''
  generando.value = true
  try {
    const negocio = await obtenerNegocio(props.negocioId)
    const blob = await generarCartaEnFoto(datos(negocio))
    archivo.value = new File([blob], `carta-${hoy()}.png`, { type: 'image/png' })
    url.value = URL.createObjectURL(blob)
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo crear la imagen'
  } finally {
    generando.value = false
  }
}
watch(open, v => (v ? generar() : limpiar()))
onBeforeUnmount(limpiar)

function descargar() {
  if (!archivo.value) return
  const a = document.createElement('a')
  a.href = url.value
  a.download = archivo.value.name
  a.click()
}

async function compartir() {
  if (!archivo.value) return
  try {
    await navigator.share({ files: [archivo.value], title: 'Carta de hoy' })
  } catch (e) {
    if ((e as Error).name !== 'AbortError') descargar() // si el celular no deja compartir, se descarga
  }
}
</script>

<template>
  <ZDialog v-model="open" title="Carta en foto" subtitle="Para el estado de WhatsApp" size="sm" closable scrollable>
    <ZAlert v-if="error" type="error" class="mb-3">{{ error }}</ZAlert>
    <div class="vista">
      <VProgressCircular v-if="generando" indeterminate color="primary" size="48" />
      <img v-else-if="url" :src="url" alt="Vista previa de la carta del día">
    </div>
    <p class="text-body-2 text-medium-emphasis mt-3 mb-0">
      Solo aparecen los platos que se pueden pedir hoy. En el celular toca <strong>Compartir</strong> → WhatsApp → <strong>Mi estado</strong>.
    </p>

    <template #actions>
      <VBtn variant="text" prepend-icon="refresh-cw" :disabled="generando" @click="generar">Actualizar</VBtn>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" prepend-icon="download" :disabled="!url" @click="descargar">Descargar</VBtn>
      <VBtn v-if="puedeCompartir" prepend-icon="share-2" @click="compartir">Compartir</VBtn>
    </template>
  </ZDialog>
</template>

<style scoped>
.vista { display: grid; place-items: center; min-block-size: 320px; border-radius: 12px; background: rgb(var(--v-theme-surface-variant), 0.4); }
.vista img { display: block; inline-size: 100%; max-block-size: 62dvh; object-fit: contain; border-radius: 12px; }
</style>
