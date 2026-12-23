<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { emailValidator, minLengthValidator, requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { roleLabel, type Rol } from '@/plugins/ability'
import { actualizarNegocio, crearNegocio, obtenerNegocio, type NegocioInput } from '@/services/negocio'
import { qrDataUrl, urlCarta } from '@/utils/enlaces'
import {
  cambiarActivo, cambiarNombre, cambiarPassword, cambiarRol, crearUsuario, listarMiembros, type Miembro,
} from '@/services/usuarios'

/** Solo admin: datos del negocio (ticket y precios) y usuarios con su rol. */
const { negocioActual, user, refrescar, setNegocio } = useSession()
const negocioId = computed<string>(() => negocioActual.value?.negocioId ?? '')

const tab = ref<'datos' | 'usuarios'>('usuarios')
const aviso = ref({ show: false, text: '', color: 'success' })
const avisar = (text: string, color = 'success') => { aviso.value = { show: true, text, color } }
const msg = (e: unknown, def: string): string => e instanceof Error ? e.message : def

const roles: { value: Rol; title: string; icon: string; desc: string }[] = [
  { value: 'admin', title: roleLabel.admin, icon: 'shield-check', desc: 'Todo el sistema' },
  { value: 'mozo', title: roleLabel.mozo, icon: 'hand-platter', desc: 'Mesas y pedidos' },
  { value: 'cocina', title: roleLabel.cocina, icon: 'chef-hat', desc: 'Pantalla de cocina' },
  { value: 'caja', title: roleLabel.caja, icon: 'wallet', desc: 'Pedidos, cobros, fiados y cierre' },
  { value: 'despacho', title: roleLabel.despacho, icon: 'hand-platter', desc: 'Lleva platos y maneja entregas' },
  { value: 'cliente', title: roleLabel.cliente, icon: 'user', desc: 'Solo ve la carta' },
]
const rolInfo = (r: Rol) => roles.find(x => x.value === r)!

// ---------- Datos ----------
const formDatos = ref()
const datos = ref<NegocioInput>({ nombre: '', ruc: '', direccion: '', telefono: '', precio_menu: 11, precio_descartable: 1, slug: '', hora_apertura: '08:00', hora_cierre: '17:00' })
const qrGeneral = ref('')
const guardandoDatos = ref(false)

async function cargarDatos() {
  if (!negocioId.value) return
  try {
    const n = await obtenerNegocio(negocioId.value)
    datos.value = { nombre: n.nombre, ruc: n.ruc ?? '', direccion: n.direccion ?? '', telefono: n.telefono ?? '', precio_menu: n.precio_menu, precio_descartable: n.precio_descartable, slug: n.slug, hora_apertura: n.hora_apertura, hora_cierre: n.hora_cierre }
    qrGeneral.value = await qrDataUrl(urlCarta(n.slug), 320)
  } catch (e) { avisar(msg(e, 'No se pudo cargar el negocio'), 'error') }
}

const precioValido = (v: unknown) => (v !== '' && Number(v) >= 0) || 'Precio no válido'
const slugValido = (v: unknown) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(String(v ?? '').trim().toLowerCase()) || 'Solo minúsculas, números y guiones (ej.: restaurante-jose)'
const linkCarta = computed<string>(() => datos.value.slug ? urlCarta(datos.value.slug.trim().toLowerCase()) : '')
async function copiarLink() {
  try { await navigator.clipboard.writeText(linkCarta.value); avisar('Link copiado') } catch { avisar('No se pudo copiar', 'warning') }
}

async function guardarDatos() {
  if (!(await formDatos.value.validate()).valid) return
  guardandoDatos.value = true
  try {
    const d = datos.value
    await actualizarNegocio(negocioId.value, {
      nombre: d.nombre.trim(), ruc: d.ruc?.trim() || null, direccion: d.direccion?.trim() || null, telefono: d.telefono?.trim() || null,
      precio_menu: Number(d.precio_menu), precio_descartable: Number(d.precio_descartable),
      slug: d.slug.trim().toLowerCase(), hora_apertura: d.hora_apertura, hora_cierre: d.hora_cierre,
    })
    qrGeneral.value = await qrDataUrl(urlCarta(d.slug.trim().toLowerCase()), 320)
    await refrescar()
    avisar('Datos del negocio guardados')
  } catch (e) { avisar(msg(e, 'No se pudo guardar'), 'error') } finally { guardandoDatos.value = false }
}

// ---------- Usuarios ----------
const miembros = ref<Miembro[]>([])
const cargando = ref(false)

async function cargarMiembros() {
  if (!negocioId.value) return
  cargando.value = true
  try { miembros.value = await listarMiembros(negocioId.value) }
  catch (e) { avisar(msg(e, 'No se pudo cargar los usuarios'), 'error') }
  finally { cargando.value = false }
}

watch(negocioId, () => { cargarDatos(); cargarMiembros() }, { immediate: true })

const soyYo = (m: Miembro): boolean => m.usuario_id === user.value?.id

async function onRol(m: Miembro, rol: Rol) {
  const antes = m.rol
  m.rol = rol
  try { await cambiarRol(m.id, rol); avisar(`${m.nombre} ahora es ${roleLabel[rol]}`) }
  catch (e) { m.rol = antes; avisar(msg(e, 'No se pudo cambiar el rol'), 'error') }
}

async function onActivo(m: Miembro, activo: boolean) {
  m.activo = activo
  try { await cambiarActivo(m.id, activo); avisar(activo ? `${m.nombre} reactivado` : `${m.nombre} ya no puede entrar a este negocio`) }
  catch (e) { m.activo = !activo; avisar(msg(e, 'No se pudo actualizar'), 'error') }
}

// Nuevo usuario
const dialogNuevo = ref(false)
const formNuevo = ref()
const nuevo = ref({ nombre: '', email: '', password: '', rol: 'mozo' as Rol })
const verPass = ref(false)
const creando = ref(false)

function abrirNuevo() {
  nuevo.value = { nombre: '', email: '', password: '', rol: 'mozo' }
  dialogNuevo.value = true
}

async function guardarNuevo() {
  if (!(await formNuevo.value.validate()).valid) return
  creando.value = true
  try {
    const r = await crearUsuario(negocioId.value, nuevo.value)
    dialogNuevo.value = false
    avisar(r.existente ? `${nuevo.value.email} ya tenía cuenta: se agregó a este negocio` : `Usuario creado: ${nuevo.value.email}`)
    await cargarMiembros()
  } catch (e) { avisar(msg(e, 'No se pudo crear el usuario'), 'error') } finally { creando.value = false }
}

// Editar nombre / contraseña
const editando = ref<Miembro | null>(null)
const formEditar = ref()
const editNombre = ref('')
const editPass = ref('')
const guardandoEdit = ref(false)

function abrirEditar(m: Miembro) {
  editando.value = m
  editNombre.value = m.nombre
  editPass.value = ''
}

async function guardarEditar() {
  const m = editando.value
  if (!m || !(await formEditar.value.validate()).valid) return
  guardandoEdit.value = true
  try {
    if (editNombre.value.trim() !== m.nombre) await cambiarNombre(m.usuario_id, editNombre.value)
    if (editPass.value) await cambiarPassword(negocioId.value, m.usuario_id, editPass.value)
    editando.value = null
    avisar(editPass.value ? 'Datos y contraseña actualizados' : 'Datos actualizados')
    await cargarMiembros()
    if (soyYo(m)) await refrescar()
  } catch (e) { avisar(msg(e, 'No se pudo guardar'), 'error') } finally { guardandoEdit.value = false }
}

const passOpcional = (v: unknown) => !v || String(v).length >= 6 || 'Mínimo 6 caracteres'

// Nuevo negocio
const dialogNegocio = ref(false)
const nombreNegocio = ref('')
const creandoNegocio = ref(false)

async function guardarNegocio() {
  if (!nombreNegocio.value.trim()) return
  creandoNegocio.value = true
  try {
    const id = await crearNegocio(nombreNegocio.value)
    await refrescar()
    setNegocio(id)
    dialogNegocio.value = false
    avisar(`Negocio «${nombreNegocio.value.trim()}» creado. Ahora estás trabajando en él.`)
    nombreNegocio.value = ''
  } catch (e) { avisar(msg(e, 'No se pudo crear el negocio'), 'error') } finally { creandoNegocio.value = false }
}
</script>

<template>
  <ZAlert v-if="!negocioId" type="warning">No tienes un negocio asignado.</ZAlert>

  <VCard v-else :title="negocioActual?.negocio" subtitle="Negocio y usuarios">
    <template #append>
      <VBtn variant="tonal" color="secondary" prepend-icon="store" @click="dialogNegocio = true">Nuevo negocio</VBtn>
    </template>

    <VTabs v-model="tab" color="primary" class="px-4">
      <VTab value="usuarios" prepend-icon="users">Usuarios ({{ miembros.filter(m => m.activo).length }})</VTab>
      <VTab value="datos" prepend-icon="receipt-text">Datos y precios</VTab>
    </VTabs>
    <VDivider />

    <VWindow v-model="tab">
      <!-- Usuarios -->
      <VWindowItem value="usuarios">
        <VCardText class="d-flex justify-end pb-0">
          <VBtn prepend-icon="user-plus" @click="abrirNuevo">Nuevo usuario</VBtn>
        </VCardText>
        <VProgressLinear v-if="cargando" indeterminate color="primary" class="mt-2" />
        <VList lines="two">
          <VListItem v-for="m in miembros" :key="m.id" :class="{ 'opacity-50': !m.activo }">
            <template #prepend>
              <VAvatar :color="m.activo ? 'primary' : 'secondary'" variant="tonal" class="me-1">
                <VIcon :icon="rolInfo(m.rol).icon" />
              </VAvatar>
            </template>
            <VListItemTitle>
              {{ m.nombre || '(sin nombre)' }}
              <VChip v-if="soyYo(m)" size="x-small" label class="ms-1">Tú</VChip>
              <VChip v-if="!m.activo" size="x-small" label color="error" class="ms-1">Inactivo</VChip>
            </VListItemTitle>
            <VListItemSubtitle>{{ m.email }}</VListItemSubtitle>
            <template #append>
              <div class="d-flex align-center ga-1">
                <VMenu :disabled="soyYo(m)">
                  <template #activator="{ props: p }">
                    <VBtn v-bind="p" variant="tonal" size="small" class="text-none" :append-icon="soyYo(m) ? undefined : 'chevron-down'">
                      {{ roleLabel[m.rol] }}
                    </VBtn>
                  </template>
                  <VList density="compact">
                    <VListItem
                      v-for="r in roles" :key="r.value" :prepend-icon="r.icon" :title="r.title" :subtitle="r.desc"
                      :active="m.rol === r.value" @click="onRol(m, r.value)"
                    />
                  </VList>
                </VMenu>
                <VMenu>
                  <template #activator="{ props: p }">
                    <VBtn v-bind="p" icon="ellipsis-vertical" size="small" variant="text" />
                  </template>
                  <VList density="compact">
                    <VListItem prepend-icon="pencil" title="Editar / cambiar contraseña" @click="abrirEditar(m)" />
                    <VListItem
                      v-if="!soyYo(m)" :prepend-icon="m.activo ? 'user-x' : 'user-check'"
                      :title="m.activo ? 'Desactivar' : 'Reactivar'" :base-color="m.activo ? 'error' : 'success'"
                      @click="onActivo(m, !m.activo)"
                    />
                  </VList>
                </VMenu>
              </div>
            </template>
          </VListItem>
        </VList>
      </VWindowItem>

      <!-- Datos y precios -->
      <VWindowItem value="datos">
        <VCardText>
          <VForm ref="formDatos" @submit.prevent="guardarDatos">
            <VRow>
              <VCol cols="12" md="6"><ZTextField v-model="datos.nombre" label="Nombre del negocio" :rules="[requiredValidator]" /></VCol>
              <VCol cols="12" md="6"><ZTextField v-model="datos.ruc" label="RUC" placeholder="Opcional" /></VCol>
              <VCol cols="12" md="8"><ZTextField v-model="datos.direccion" label="Dirección" placeholder="Sale en el ticket" /></VCol>
              <VCol cols="12" md="4"><ZTextField v-model="datos.telefono" label="Teléfono" type="tel" /></VCol>
              <VCol cols="6" md="3">
                <ZTextField v-model="datos.precio_menu" label="Precio del menú" type="number" min="0" step="0.50" prefix="S/" :rules="[precioValido]" />
              </VCol>
              <VCol cols="6" md="3">
                <ZTextField v-model="datos.precio_descartable" label="Descartable" type="number" min="0" step="0.10" prefix="S/" :rules="[precioValido]" />
              </VCol>
            </VRow>
            <p class="text-caption text-medium-emphasis mt-2">Los precios nuevos se aplican a los pedidos que se envíen desde ahora.</p>

            <VDivider class="my-6" />
            <div class="text-subtitle-1 font-weight-medium mb-3"><VIcon icon="qr-code" class="me-2" />Carta digital</div>
            <VRow>
              <VCol cols="12" md="8">
                <ZTextField v-model="datos.slug" label="Link de la carta" prefix="/carta/" :rules="[requiredValidator, slugValido]" class="mb-4" />
                <div class="d-flex flex-wrap align-center ga-2 mb-4">
                  <code class="text-body-2">{{ linkCarta }}</code>
                  <VBtn size="small" variant="text" prepend-icon="copy" @click="copiarLink">Copiar</VBtn>
                  <VBtn size="small" variant="text" prepend-icon="external-link" :href="linkCarta" target="_blank">Abrir</VBtn>
                </div>
                <VRow>
                  <VCol cols="6"><ZTextField v-model="datos.hora_apertura" label="Pedidos online desde" type="time" /></VCol>
                  <VCol cols="6"><ZTextField v-model="datos.hora_cierre" label="Hasta" type="time" /></VCol>
                </VRow>
                <p class="text-caption text-medium-emphasis">Los QR de cada mesa se imprimen en Salón y mesas → QR de mesas. Este QR general sirve para redes sociales o la puerta.</p>
              </VCol>
              <VCol cols="12" md="4" class="text-center">
                <VImg v-if="qrGeneral" :src="qrGeneral" width="180" class="mx-auto rounded" />
                <VBtn v-if="qrGeneral" size="small" variant="tonal" prepend-icon="file-down" class="mt-2" :href="qrGeneral" :download="`QR carta ${datos.slug}.png`">Descargar QR</VBtn>
              </VCol>
            </VRow>
            <VBtn type="submit" class="mt-2" prepend-icon="save" :loading="guardandoDatos">Guardar</VBtn>
          </VForm>
        </VCardText>
      </VWindowItem>
    </VWindow>
  </VCard>

  <!-- Nuevo usuario -->
  <ZDialog v-model="dialogNuevo" title="Nuevo usuario" subtitle="Podrá entrar con este correo y contraseña" size="sm" closable>
    <VForm ref="formNuevo" @submit.prevent="guardarNuevo">
      <ZTextField v-model="nuevo.nombre" label="Nombre" placeholder="Juan Pérez" :rules="[requiredValidator]" class="mb-4" autofocus />
      <ZTextField v-model="nuevo.email" label="Correo" type="email" autocomplete="off" :rules="[requiredValidator, emailValidator]" class="mb-4" />
      <ZTextField
        v-model="nuevo.password" label="Contraseña" :type="verPass ? 'text' : 'password'" autocomplete="new-password"
        :append-inner-icon="verPass ? 'eye-off' : 'eye'" :rules="[requiredValidator, minLengthValidator(6)]"
        hint="Mínimo 6 caracteres. Si el correo ya tiene cuenta, se mantiene su contraseña." persistent-hint
        class="mb-4" @click:append-inner="verPass = !verPass"
      />
      <div class="text-body-2 mb-2">Rol</div>
      <div class="d-flex flex-wrap ga-2">
        <VChip
          v-for="r in roles" :key="r.value" :prepend-icon="r.icon" label
          :color="nuevo.rol === r.value ? 'primary' : undefined" :variant="nuevo.rol === r.value ? 'flat' : 'outlined'"
          @click="nuevo.rol = r.value"
        >{{ r.title }}</VChip>
      </div>
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogNuevo = false">Cancelar</VBtn>
      <VBtn :loading="creando" @click="guardarNuevo">Crear usuario</VBtn>
    </template>
  </ZDialog>

  <!-- Editar usuario -->
  <ZDialog :model-value="!!editando" :title="`Editar · ${editando?.email ?? ''}`" size="sm" closable @update:model-value="v => !v && (editando = null)">
    <VForm ref="formEditar" @submit.prevent="guardarEditar">
      <ZTextField v-model="editNombre" label="Nombre" :rules="[requiredValidator]" class="mb-4" />
      <ZTextField
        v-model="editPass" label="Nueva contraseña" type="text" autocomplete="new-password" placeholder="Déjalo vacío para no cambiarla"
        :rules="[passOpcional]"
      />
    </VForm>
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="editando = null">Cancelar</VBtn>
      <VBtn :loading="guardandoEdit" @click="guardarEditar">Guardar</VBtn>
    </template>
  </ZDialog>

  <!-- Nuevo negocio -->
  <ZDialog v-model="dialogNegocio" title="Nuevo negocio" subtitle="Serás su administrador. Luego cambias de negocio desde la barra superior." size="sm" closable>
    <ZTextField v-model="nombreNegocio" label="Nombre del negocio" placeholder="Pollería Don José" autofocus @keyup.enter="guardarNegocio" />
    <template #actions>
      <VSpacer />
      <VBtn variant="tonal" color="secondary" @click="dialogNegocio = false">Cancelar</VBtn>
      <VBtn :loading="creandoNegocio" :disabled="!nombreNegocio.trim()" @click="guardarNegocio">Crear</VBtn>
    </template>
  </ZDialog>

  <VSnackbar v-model="aviso.show" :color="aviso.color" location="bottom end" :timeout="3500">{{ aviso.text }}</VSnackbar>
</template>
