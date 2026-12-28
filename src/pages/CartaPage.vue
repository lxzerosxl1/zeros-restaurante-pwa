<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { useCambiosEnVivo } from '@/composables/useCambiosEnVivo'
import { ability } from '@/plugins/ability'
import {
  cambiarDisponible, eliminarCategoria, guardarCategoria, listarCategorias, listarProductos, stockDe,
  type Categoria, type CategoriaInput, type Producto,
} from '@/services/carta'
import { hoyISO, soles } from '@/utils/formato'
import ProductoDialog from '@/components/ProductoDialog.vue'
import StockDialog from '@/components/StockDialog.vue'
import MenuHoyDialog from '@/components/MenuHoyDialog.vue'
import CartaFotoDialog from '@/components/CartaFotoDialog.vue'
import EsqueletoTarjetas from '@/components/EsqueletoTarjetas.vue'

/** Carta: categorías (izquierda) y productos (derecha). Admin edita; cocina y caja marcan agotados. */
const { negocioActual, rol } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const puedeEditar = computed<boolean>(() => ability.can({ action: 'manage', subject: 'Carta' }))
const puedeAgotar = computed<boolean>(() => ability.can({ action: 'update', subject: 'Disponibilidad' }))

const categorias = ref<Categoria[]>([])
const productos = ref<Producto[]>([])
const cargando = ref(false)
/** Primera carga terminada: desde aquí ya no se muestra el esqueleto. */
const listo = ref(false)
const busqueda = ref('')
const categoriaSel = ref<string | null>(null)
const aviso = ref({ show: false, text: '', color: 'success' })

function avisar(text: string, color = 'success') {
  aviso.value = { show: true, text, color }
}

async function cargar() {
  if (!negocioId.value) return
  cargando.value = true
  try {
    ;[categorias.value, productos.value] = await Promise.all([
      listarCategorias(negocioId.value),
      listarProductos(negocioId.value),
    ])
    if (categoriaSel.value && !categorias.value.some(c => c.id === categoriaSel.value)) categoriaSel.value = null
  } catch (e) {
    avisar(e instanceof Error ? e.message : 'No se pudo cargar la carta', 'error')
  } finally {
    listo.value = true
    cargando.value = false
  }
}
watch(negocioId, cargar, { immediate: true })
useCambiosEnVivo(negocioId, ['productos'], cargar) // el stock baja con cada pedido

// ---------- Filtros ----------
const conteo = computed<Record<string, number>>(() => {
  const r: Record<string, number> = {}
  for (const p of productos.value) if (p.categoria_id) r[p.categoria_id] = (r[p.categoria_id] ?? 0) + 1
  return r
})

const filtrados = computed<Producto[]>(() => {
  const q = busqueda.value?.trim().toLowerCase() ?? ''
  return productos.value.filter(p =>
    (!categoriaSel.value || p.categoria_id === categoriaSel.value)
    && (!q || p.nombre.toLowerCase().includes(q)))
})

const nombreCategoria = (id: string | null): string => categorias.value.find(c => c.id === id)?.nombre ?? 'Sin categoría'

// ---------- Categorías ----------
const dialogCat = ref(false)
const formCat = ref()
const cat = ref<CategoriaInput>({ nombre: '', orden: 0 })
const guardandoCat = ref(false)
const catAEliminar = ref<Categoria | null>(null)

function nuevaCategoria() {
  cat.value = { nombre: '', orden: categorias.value.length + 1 }
  dialogCat.value = true
}

function editarCategoria(c: Categoria) {
  cat.value = { id: c.id, nombre: c.nombre, orden: c.orden }
  dialogCat.value = true
}

async function guardarCat() {
  const { valid } = await formCat.value.validate()
  if (!valid) return
  guardandoCat.value = true
  try {
    await guardarCategoria(negocioId.value, { ...cat.value, nombre: cat.value.nombre.trim(), orden: Number(cat.value.orden) || 0 })
    dialogCat.value = false
    avisar(cat.value.id ? 'Categoría actualizada' : 'Categoría creada')
    await cargar()
  } catch (e) {
    avisar(e instanceof Error ? e.message : 'No se pudo guardar', 'error')
  } finally {
    guardandoCat.value = false
  }
}

async function confirmarEliminarCat() {
  if (!catAEliminar.value) return
  guardandoCat.value = true
  try {
    await eliminarCategoria(catAEliminar.value.id)
    catAEliminar.value = null
    avisar('Categoría eliminada')
    await cargar()
  } catch (e) {
    avisar(e instanceof Error ? e.message : 'No se pudo eliminar', 'error')
  } finally {
    guardandoCat.value = false
  }
}

// ---------- Productos ----------
const dialogProd = ref(false)
const productoSel = ref<Producto | null>(null)

function nuevoProducto() {
  productoSel.value = null
  dialogProd.value = true
}

function editarProducto(p: Producto) {
  if (!puedeEditar.value) return
  productoSel.value = p
  dialogProd.value = true
}

async function onGuardado(mensaje: string) {
  avisar(mensaje)
  await cargar()
}

// ---------- Stock ----------
const dialogStock = ref(false)
const productoStock = ref<Producto | null>(null)
/** Admin y caja: todo. Cocina: solo los platos que prepara. */
const puedeStock = (p: Producto): boolean => puedeAgotar.value && (rol.value !== 'cocina' || p.prepara_cocina !== false)
const colorStock = (n: number | null): string | undefined => (n == null ? undefined : n <= 0 ? 'error' : n <= 5 ? 'warning' : 'success')

function abrirStock(p: Producto) {
  productoStock.value = p
  dialogStock.value = true
}

// ---------- Menú de hoy ----------
const dialogMenu = ref(false)
const dialogFoto = ref(false)
const enMenuHoy = (p: Producto): boolean => p.menu_fecha === hoyISO()
const etiquetaMenu = (p: Producto): string => p.tipo_menu === 'entrada' ? 'Entrada (menú)' : 'Segundo (menú)'

async function toggleDisponible(p: Producto, valor: boolean) {
  p.disponible = valor // se ve al instante; si falla, se revierte
  try {
    await cambiarDisponible(p.id, valor)
  } catch (e) {
    p.disponible = !valor
    avisar(e instanceof Error ? e.message : 'No se pudo actualizar', 'error')
  }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado. Pide a un administrador que te agregue.</ZAlert>

  <VRow v-else>
    <!-- Categorías -->
    <VCol cols="12" md="4">
      <VCard title="Categorías">
        <template #append>
          <VBtn v-if="puedeEditar" icon="plus" size="small" variant="tonal" @click="nuevaCategoria" />
        </template>
        <VList nav density="comfortable">
          <VListItem title="Todas" prepend-icon="layers" :active="categoriaSel === null" color="primary" @click="categoriaSel = null">
            <template #append><VChip size="small" label>{{ productos.length }}</VChip></template>
          </VListItem>
          <VListItem
            v-for="c in categorias" :key="c.id" :title="c.nombre" prepend-icon="tag"
            :active="categoriaSel === c.id" color="primary" @click="categoriaSel = c.id"
          >
            <template #append>
              <VChip size="small" label>{{ conteo[c.id] ?? 0 }}</VChip>
              <VMenu v-if="puedeEditar">
                <template #activator="{ props: p }">
                  <VBtn v-bind="p" icon="ellipsis-vertical" size="small" variant="text" class="ms-1" @click.stop />
                </template>
                <VList density="compact">
                  <VListItem prepend-icon="pencil" title="Editar" @click="editarCategoria(c)" />
                  <VListItem prepend-icon="trash" title="Eliminar" base-color="error" @click="catAEliminar = c" />
                </VList>
              </VMenu>
            </template>
          </VListItem>
        </VList>
        <VCardText v-if="!categorias.length && listo" class="text-medium-emphasis">
          Aún no hay categorías. {{ puedeEditar ? 'Crea la primera con el botón +.' : '' }}
        </VCardText>
      </VCard>
    </VCol>

    <!-- Productos -->
    <VCol cols="12" md="8">
      <VCard :title="categoriaSel ? nombreCategoria(categoriaSel) : 'Productos'">
        <template #append>
          <div class="d-flex flex-wrap justify-end ga-2">
            <VBtn v-if="puedeEditar" variant="tonal" color="secondary" prepend-icon="soup" @click="dialogMenu = true">Menú de hoy</VBtn>
            <VBtn v-if="puedeEditar" variant="tonal" color="secondary" prepend-icon="image-down" @click="dialogFoto = true">Exportar carta en foto</VBtn>
            <VBtn v-if="puedeEditar" prepend-icon="plus" @click="nuevoProducto">Nuevo</VBtn>
          </div>
        </template>
        <VCardText class="pb-2">
          <ZTextField v-model="busqueda" placeholder="Buscar producto" prepend-inner-icon="search" clearable hide-details />
        </VCardText>
        <VProgressLinear v-if="cargando && listo" indeterminate color="primary" />
        <EsqueletoTarjetas v-if="!listo" tipo="lista" :cantidad="6" class="px-2" />

        <VList lines="two">
          <VListItem
            v-for="p in filtrados" :key="p.id" :title="p.nombre"
            :subtitle="`${p.prepara_cocina === false ? 'No va a cocina · ' : ''}${p.descripcion || nombreCategoria(p.categoria_id)}`"
            :class="{ 'opacity-60': !p.disponible }" @click="editarProducto(p)"
          >
            <template #title>
              {{ p.nombre }}
              <VIcon v-if="p.destacado" icon="star" color="warning" size="16" class="ms-1" title="Destacado" />
              <VChip v-if="p.precio_promo != null" size="x-small" label color="error" class="ms-1" prepend-icon="badge-percent">Promo {{ soles(p.precio_promo) }}</VChip>
              <VChip v-if="p.tipo_menu" size="x-small" label class="ms-1" :color="enMenuHoy(p) ? 'success' : undefined">
                {{ enMenuHoy(p) ? 'Menú de hoy' : etiquetaMenu(p) }}
              </VChip>
            </template>
            <template #prepend>
              <VAvatar rounded size="48" color="primary" variant="tonal" class="me-1" :image="p.imagen_url ?? undefined">
                <VIcon v-if="!p.imagen_url" icon="utensils" />
              </VAvatar>
            </template>
            <template #append>
              <div class="d-flex align-center ga-2">
                <div class="d-flex flex-column align-end ga-1">
                  <span class="font-weight-medium text-no-wrap">{{ soles(p.precio) }}</span>
                  <VChip
                    v-if="puedeStock(p)" size="small" label :color="colorStock(stockDe(p))" prepend-icon="package"
                    title="Indicar stock" @click.stop="abrirStock(p)"
                  >{{ stockDe(p) ?? 'Stock' }}</VChip>
                  <VChip v-else-if="stockDe(p) != null" size="small" label :color="colorStock(stockDe(p))" prepend-icon="package">{{ stockDe(p) }}</VChip>
                </div>
                <ZSwitch
                  v-if="puedeAgotar" :model-value="p.disponible" color="success" density="compact" hide-details inset
                  :title="p.disponible ? 'Disponible' : 'Agotado'"
                  @click.stop @update:model-value="(v: unknown) => toggleDisponible(p, !!v)"
                />
                <VChip v-else-if="!p.disponible" color="error" size="small" label>Agotado</VChip>
              </div>
            </template>
          </VListItem>
        </VList>

        <VCardText v-if="!filtrados.length && listo" class="text-center py-10">
          <VIcon icon="utensils-crossed" size="40" class="mb-2 text-medium-emphasis" />
          <p class="text-medium-emphasis mb-0">{{ busqueda ? 'Sin resultados.' : 'Aún no hay productos aquí.' }}</p>
        </VCardText>
      </VCard>
    </VCol>
  </VRow>

  <!-- Diálogo de categoría -->
  <ZDialog v-model="dialogCat" :title="cat.id ? 'Editar categoría' : 'Nueva categoría'" size="sm" closable>
    <VForm ref="formCat" @submit.prevent="guardarCat">
      <VRow>
        <VCol cols="8"><ZTextField v-model="cat.nombre" label="Nombre" placeholder="Platos de fondo" :rules="[requiredValidator]" autofocus /></VCol>
        <VCol cols="4"><ZTextField v-model="cat.orden" label="Orden" type="number" min="0" /></VCol>
      </VRow>
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogCat = false">Cancelar</VBtn>
      <VBtn :loading="guardandoCat" @click="guardarCat">Guardar</VBtn>
    </template>
  </ZDialog>

  <ZDialog :model-value="!!catAEliminar" title="¿Eliminar categoría?" size="sm" @update:model-value="v => !v && (catAEliminar = null)">
    Se eliminará «{{ catAEliminar?.nombre }}». Sus productos no se borran: quedan como «Sin categoría».
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="catAEliminar = null">Cancelar</VBtn>
      <VBtn color="error" :loading="guardandoCat" @click="confirmarEliminarCat">Eliminar</VBtn>
    </template>
  </ZDialog>

  <ProductoDialog
    v-model="dialogProd" :producto="productoSel" :categorias="categorias" :negocio-id="negocioId"
    :categoria-inicial="categoriaSel" @guardado="onGuardado"
  />

  <StockDialog v-model="dialogStock" :producto="productoStock" @guardado="onGuardado" />

  <MenuHoyDialog v-model="dialogMenu" :productos="productos" :negocio-id="negocioId" @guardado="onGuardado" />

  <CartaFotoDialog v-model="dialogFoto" :productos="productos" :categorias="categorias" :negocio-id="negocioId" />

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="3000">{{ aviso.text }}</VSnackbar>
</template>
