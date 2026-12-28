<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { requiredValidator } from '@zeros/ui'
import {
  darDeBajaProducto, guardarProducto, subirImagenProducto, tiposMenu,
  type Categoria, type Producto, type ProductoInput,
} from '@/services/carta'

/** Crear / editar un producto de la carta (con foto opcional). */
const props = defineProps<{
  producto: Producto | null
  categorias: Categoria[]
  negocioId: string
  categoriaInicial?: string | null
}>()
const open = defineModel<boolean>({ default: false })
const emit = defineEmits<{ guardado: [mensaje: string] }>()

const form = ref()
const guardando = ref(false)
const error = ref('')
const archivos = ref<File[]>([])
const confirmarBaja = ref(false)
const datos = ref<ProductoInput>(vacio())

function vacio(): ProductoInput {
  return { categoria_id: props.categoriaInicial ?? null, nombre: '', descripcion: '', precio: 0, imagen_url: null, disponible: true, tipo_menu: null, lleva_descartable: true, prepara_cocina: true, destacado: false, precio_promo: null, promo_hasta: null }
}

const esNuevo = computed(() => !props.producto)

watch(open, abierto => {
  if (!abierto) return
  error.value = ''
  archivos.value = []
  datos.value = props.producto
    ? { id: props.producto.id, categoria_id: props.producto.categoria_id, nombre: props.producto.nombre,
        descripcion: props.producto.descripcion, precio: props.producto.precio,
        imagen_url: props.producto.imagen_url, disponible: props.producto.disponible,
        tipo_menu: props.producto.tipo_menu, lleva_descartable: props.producto.lleva_descartable, prepara_cocina: props.producto.prepara_cocina ?? true,
        destacado: props.producto.destacado, precio_promo: props.producto.precio_promo, promo_hasta: props.producto.promo_hasta }
    : vacio()
})

const precioValidator = (v: unknown) => (v !== '' && Number(v) >= 0) || 'Ingresa un precio válido'

async function guardar() {
  const { valid } = await form.value.validate()
  if (!valid) return
  guardando.value = true
  error.value = ''
  try {
    const imagen = archivos.value[0]
    if (imagen) datos.value.imagen_url = await subirImagenProducto(props.negocioId, imagen)
    await guardarProducto(props.negocioId, {
      ...datos.value,
      nombre: datos.value.nombre.trim(),
      descripcion: datos.value.descripcion?.trim() || null,
      precio: Number(datos.value.precio),
      precio_promo: datos.value.precio_promo === null || (datos.value.precio_promo as unknown) === '' ? null : Number(datos.value.precio_promo),
      promo_hasta: datos.value.promo_hasta || null,
    })
    emit('guardado', esNuevo.value ? 'Producto creado' : 'Producto actualizado')
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo guardar'
  } finally {
    guardando.value = false
  }
}

async function darDeBaja() {
  if (!props.producto) return
  guardando.value = true
  try {
    await darDeBajaProducto(props.producto.id)
    confirmarBaja.value = false
    emit('guardado', 'Producto eliminado de la carta')
    open.value = false
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo eliminar'
  } finally {
    guardando.value = false
  }
}
</script>

<template>
  <ZDialog v-model="open" :title="esNuevo ? 'Nuevo producto' : 'Editar producto'" size="sm" closable scrollable>
    <VForm ref="form" @submit.prevent="guardar">
      <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>
      <VRow>
        <VCol cols="12">
          <ZTextField v-model="datos.nombre" label="Nombre" placeholder="Lomo saltado" :rules="[requiredValidator]" autofocus />
        </VCol>
        <VCol cols="12" sm="6">
          <ZSelect
            v-model="datos.categoria_id" label="Categoría" :items="categorias" item-title="nombre" item-value="id"
            placeholder="Sin categoría" clearable
          />
        </VCol>
        <VCol cols="12" sm="6">
          <ZTextField v-model="datos.precio" label="Precio" type="number" min="0" step="0.10" prefix="S/" :rules="[precioValidator]" />
        </VCol>
        <VCol cols="12">
          <ZSelect
            v-model="datos.tipo_menu" label="¿Puede ir en el Menú?" :items="tiposMenu" clearable
            placeholder="No forma parte del menú" hint="Si lo marcas, podrás ponerlo en el «Menú de hoy»." persistent-hint
          />
        </VCol>
        <VCol cols="6">
          <ZTextField v-model="datos.precio_promo" label="Precio de promoción" type="number" min="0" step="0.10" prefix="S/" placeholder="Sin promo" clearable />
        </VCol>
        <VCol cols="6">
          <ZTextField v-model="datos.promo_hasta" label="Promo hasta" type="date" :disabled="datos.precio_promo == null || (datos.precio_promo as unknown) === ''" clearable />
        </VCol>
        <VCol cols="12">
          <ZTextarea v-model="datos.descripcion" label="Descripción" placeholder="Opcional" rows="2" auto-grow />
        </VCol>
        <VCol cols="12">
          <div v-if="datos.imagen_url && !archivos.length" class="d-flex align-center ga-3 mb-3">
            <VAvatar rounded size="64" :image="datos.imagen_url" />
            <VBtn variant="tonal" color="error" size="small" prepend-icon="trash" @click="datos.imagen_url = null">Quitar foto</VBtn>
          </div>
          <ZDropzone v-model="archivos" accept="image/jpeg,image/png,image/webp" :max-size="10">
            <template #hint>Foto del plato (JPG, PNG o WEBP). Se optimiza sola al guardar.</template>
          </ZDropzone>
        </VCol>
        <VCol cols="12">
          <ZSwitch v-model="datos.disponible" label="Disponible hoy" color="success" hide-details />
          <ZSwitch
            v-model="datos.prepara_cocina" label="Se prepara en cocina" color="primary"
            hint="Desactívalo en gaseosas y otros productos que el mozo lleva directo." persistent-hint class="mb-2"
          />
          <ZSwitch v-model="datos.destacado" label="Destacado en la carta digital" color="warning" hide-details />
          <ZSwitch
            v-model="datos.lleva_descartable" label="Cobra descartable para llevar (S/ 1)" color="primary"
            hint="Desactívalo en bebidas." persistent-hint
          />
        </VCol>
      </VRow>
    </VForm>

    <template #actions>
      <VBtn v-if="!esNuevo" color="error" variant="text" prepend-icon="trash" :disabled="guardando" @click="confirmarBaja = true">Eliminar</VBtn>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" :disabled="guardando" @click="open = false">Cancelar</VBtn>
      <VBtn :loading="guardando" @click="guardar">Guardar</VBtn>
    </template>
  </ZDialog>

  <ZDialog v-model="confirmarBaja" title="¿Eliminar producto?" size="sm">
    «{{ producto?.nombre }}» dejará de aparecer en la carta. Los pedidos anteriores no se modifican.
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="confirmarBaja = false">Cancelar</VBtn>
      <VBtn color="error" :loading="guardando" @click="darDeBaja">Eliminar</VBtn>
    </template>
  </ZDialog>
</template>
