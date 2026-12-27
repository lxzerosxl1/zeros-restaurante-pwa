<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { obtenerCartaPublica, type CartaPublica, type ProductoPublico } from '@/services/cartaPublica'
import { soles } from '@/utils/formato'

/**
 * Carta digital pública (docs/NEGOCIO.md §17). Se abre con el QR de la mesa:
 *   /carta/<negocio>            → carta general
 *   /carta/<negocio>/m/<código> → carta desde una mesa (muestra "Mesa 5")
 * Sin sesión. El invitado no pide desde aquí: le pide al mozo. Disponibilidad al día (se refresca sola).
 *
 * Diseño propio, pensado para el celular del cliente. Es la única página que no usa los colores del tema:
 * su paleta está al inicio de los estilos (.carta, .ficha).
 */
const route = useRoute()
const slug = computed<string>(() => String(route.params.negocio ?? ''))
const token = computed<string | null>(() => (route.params.token ? String(route.params.token) : null))

const carta = ref<CartaPublica | null>(null)
const cargando = ref(true)
const noExiste = ref(false)
const error = ref('')
const busqueda = ref('')

async function cargar() {
  try {
    const c = await obtenerCartaPublica(slug.value, token.value)
    noExiste.value = !c
    carta.value = c
    if (c) document.title = `Carta · ${c.negocio.nombre}`
    error.value = ''
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo cargar la carta'
  } finally {
    cargando.value = false
  }
}
watch([slug, token], cargar, { immediate: true })

function reintentar() {
  cargando.value = true
  cargar()
}

// Agotados y precios al día: refresca cada 30 s y al volver a la pestaña
const intervalo = setInterval(cargar, 30_000)
const alVolver = () => { if (document.visibilityState === 'visible') cargar() }

// ---------- Datos derivados ----------
const productos = computed<ProductoPublico[]>(() => carta.value?.productos ?? [])
/** Los agotados van al final de cada lista. */
const disponiblesPrimero = (lista: ProductoPublico[]) => [...lista].sort((a, b) => Number(b.disponible) - Number(a.disponible))

const menuHoy = computed(() => [
  { titulo: 'Entrada o sopa', items: disponiblesPrimero(productos.value.filter(p => p.en_menu_hoy && p.tipo_menu === 'entrada')) },
  { titulo: 'Segundo', items: disponiblesPrimero(productos.value.filter(p => p.en_menu_hoy && p.tipo_menu === 'segundo')) },
])
const hayMenu = computed<boolean>(() => menuHoy.value.every(g => g.items.length > 0))
const enPromo = (p: ProductoPublico): boolean => p.precio_promo != null && p.precio_promo < p.precio
const recomendados = computed(() => disponiblesPrimero(productos.value.filter(p => p.destacado || enPromo(p))))

/** Busca sin importar mayúsculas ni tildes: "aji" encuentra "Ají". */
const normal = (t: string): string => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const q = computed<string>(() => normal(busqueda.value.trim()))

const secciones = computed(() => {
  const coincide = (p: ProductoPublico) => !q.value || normal(`${p.nombre} ${p.descripcion ?? ''}`).includes(q.value)
  const categorias = carta.value?.categorias ?? []
  const ids = new Set(categorias.map(c => c.id))
  return [...categorias, { id: 'otros', nombre: 'Otros' }]
    .map(c => {
      const items = productos.value.filter(p => (c.id === 'otros' ? !p.categoria_id || !ids.has(p.categoria_id) : p.categoria_id === c.id) && coincide(p))
      return { ...c, icono: iconoDe(c.nombre), conFotos: items.some(p => p.imagen_url), items: disponiblesPrimero(items) }
    })
    .filter(s => s.items.length)
})

/** Ícono para los platos sin foto, según el nombre de su categoría. */
function iconoDe(nombre: string): string {
  const n = normal(nombre)
  if (/bebida|gaseosa|jugo|refresco|chicha|cerveza/.test(n)) return 'cup-soda'
  if (/sopa|caldo|menu/.test(n)) return 'soup'
  if (/entrada|ensalada/.test(n)) return 'salad'
  if (/pescado|marisco|ceviche/.test(n)) return 'fish'
  if (/pollo|brasa/.test(n)) return 'drumstick'
  if (/postre|dulce/.test(n)) return 'cake-slice'
  if (/cafe|desayuno/.test(n)) return 'coffee'
  if (/sandwich|sanguche|pan/.test(n)) return 'sandwich'
  return 'utensils'
}
const iconoProducto = (p: ProductoPublico): string => iconoDe(carta.value?.categorias.find(c => c.id === p.categoria_id)?.nombre ?? '')

const precioFinal = (p: ProductoPublico): number => (enPromo(p) ? p.precio_promo! : p.precio)
const fechaCorta = (f: string): string => new Date(`${f}T12:00:00`).toLocaleDateString('es-PE', { day: 'numeric', month: 'long' })
const telefono = computed<string>(() => (carta.value?.negocio.telefono ?? '').replace(/[^\d+]/g, ''))

// ---------- Ficha del plato ----------
const fichaAbierta = ref(false)
const fichaId = ref<string | null>(null)
const ficha = computed<ProductoPublico | null>(() => productos.value.find(p => p.id === fichaId.value) ?? null)
function verFicha(p: ProductoPublico) {
  fichaId.value = p.id
  fichaAbierta.value = true
}

// ---------- Navegación dentro de la página ----------
const campo = ref<HTMLInputElement | null>(null)
const barra = ref<HTMLElement | null>(null)
const seccionActiva = ref<string | null>(null)
const zona = ref<'inicio' | 'menu' | 'carta'>('inicio')
const suave = (): ScrollBehavior => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth')

/** Categoría tocada: queda marcada hasta que el cliente desplace la página con el dedo. */
let tocada: string | null = null
const soltar = () => { tocada = null }

async function irA(id: string) {
  tocada = id.startsWith('cat-') ? id.slice(4) : null
  busqueda.value = ''
  await nextTick()
  document.getElementById(id)?.scrollIntoView({ behavior: suave(), block: 'start' })
}
/** Primera categoría de la carta (quita antes la búsqueda, que puede ocultarla). */
async function irACarta() {
  busqueda.value = ''
  await nextTick()
  if (secciones.value.length) irA(`cat-${secciones.value[0].id}`)
}
function irInicio() {
  soltar()
  busqueda.value = ''
  window.scrollTo({ top: 0, behavior: suave() })
}
/** El foco va primero (dentro del toque): así el iPhone abre el teclado. */
function irABuscar() {
  campo.value?.focus({ preventScroll: true })
  campo.value?.scrollIntoView({ behavior: suave(), block: 'center' })
}

/** Marca la categoría y la zona que se están viendo. */
let cuadro = 0
function alDesplazar() {
  if (cuadro) return
  cuadro = requestAnimationFrame(() => {
    cuadro = 0
    const paso = (id: string) => (document.getElementById(id)?.getBoundingClientRect().top ?? Infinity) <= 120
    const alFinal = window.scrollY > 0 && window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4
    const vistas = secciones.value.filter(s => paso(`cat-${s.id}`))
    seccionActiva.value = tocada ?? (alFinal ? secciones.value.at(-1) : vistas.at(-1))?.id ?? null
    zona.value = seccionActiva.value ? 'carta' : paso('menu-del-dia') ? 'menu' : 'inicio'
  })
}
watch(seccionActiva, async id => {
  await nextTick()
  const chip = barra.value?.querySelector<HTMLElement>('[aria-current="true"]')
  if (id && chip && barra.value) barra.value.scrollTo({ left: chip.offsetLeft - 20, behavior: suave() })
})

// La barra del navegador del celular toma el color de la carta
const metaColor = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')
const colorAnterior = metaColor?.content
onMounted(() => {
  if (metaColor) metaColor.content = '#FFF8EC'
  document.addEventListener('visibilitychange', alVolver)
  window.addEventListener('scroll', alDesplazar, { passive: true })
  window.addEventListener('touchmove', soltar, { passive: true })
  window.addEventListener('wheel', soltar, { passive: true })
})
onBeforeUnmount(() => {
  if (metaColor && colorAnterior) metaColor.content = colorAnterior
  clearInterval(intervalo)
  cancelAnimationFrame(cuadro)
  document.removeEventListener('visibilitychange', alVolver)
  window.removeEventListener('scroll', alDesplazar)
  window.removeEventListener('touchmove', soltar)
  window.removeEventListener('wheel', soltar)
})
</script>

<template>
  <div class="carta">
    <!-- Primera carga: siluetas con la forma de la carta -->
    <div v-if="cargando && !carta" class="carta__marco silueta" aria-busy="true" aria-label="Cargando la carta">
      <i style="block-size: 44px; inline-size: 60%; margin-inline: auto" />
      <i style="block-size: 52px" />
      <i style="block-size: 170px" />
      <i v-for="n in 4" :key="n" style="block-size: 84px" />
    </div>

    <div v-else-if="noExiste" class="carta__vacio">
      <VIcon icon="utensils-crossed" size="52" />
      <h1>Carta no encontrada</h1>
      <p>Revisa el código QR o pregunta al personal.</p>
    </div>

    <div v-else-if="!carta" class="carta__vacio">
      <VIcon icon="wifi-off" size="52" />
      <h1>No pudimos abrir la carta</h1>
      <p>Revisa tu conexión a internet y vuelve a intentar.</p>
      <button type="button" class="boton" @click="reintentar">Reintentar</button>
    </div>

    <template v-else>
      <div class="carta__marco">
        <header class="cabecera">
          <span class="cabecera__logo"><VIcon icon="utensils" size="20" /></span>
          <h1>{{ carta.negocio.nombre }}</h1>
          <a v-if="telefono" class="cabecera__llamar" :href="`tel:${telefono}`" aria-label="Llamar al restaurante"><VIcon icon="phone" size="20" /></a>
          <span v-else class="cabecera__hueco" />
        </header>

        <p v-if="carta.mesa" class="mesa">
          <VIcon icon="concierge-bell" size="22" />
          <span><strong>Mesa {{ carta.mesa.numero }}{{ carta.mesa.zona ? `, ${carta.mesa.zona}` : '' }}.</strong> Elige aquí y pídele a tu mozo.</span>
        </p>

        <label class="buscador">
          <VIcon icon="search" size="20" />
          <input ref="campo" v-model="busqueda" type="text" inputmode="search" enterkeyhint="search" placeholder="Busca un plato o bebida" aria-label="Buscar un plato o bebida" @keydown.enter="campo?.blur()">
          <button v-if="busqueda" type="button" aria-label="Borrar búsqueda" @click="busqueda = ''"><VIcon icon="x" size="18" /></button>
        </label>

        <p v-if="error" class="sinconexion" role="status"><VIcon icon="wifi-off" size="18" /> Sin conexión: puede que la carta no esté actualizada.</p>
      </div>

      <!-- Categorías: quedan fijas arriba al bajar -->
      <nav v-if="!q && secciones.length > 1" class="categorias" aria-label="Categorías">
        <div ref="barra" class="categorias__fila">
          <button v-for="s in secciones" :key="s.id" type="button" :aria-current="seccionActiva === s.id" @click="irA(`cat-${s.id}`)">{{ s.nombre }}</button>
        </div>
      </nav>

      <main class="carta__marco">
        <template v-if="!q">
          <section v-if="recomendados.length" class="bloque">
            <div class="bloque__titulo"><h2>Recomendados</h2></div>
            <div class="carrusel" :class="{ 'carrusel--uno': recomendados.length === 1 }">
              <button
                v-for="p in recomendados" :key="p.id" type="button" class="reco"
                :class="{ 'reco--sinfoto': !p.imagen_url, agotado: !p.disponible }" @click="verFicha(p)"
              >
                <VImg v-if="p.imagen_url" :src="p.imagen_url" :alt="p.nombre" cover class="reco__foto" />
                <VIcon v-else :icon="iconoProducto(p)" size="64" class="reco__icono" />
                <em v-if="!p.disponible">Agotado</em>
                <em v-else-if="enPromo(p)" class="promo">Promoción</em>
                <span class="reco__texto">
                  <strong>{{ p.nombre }}</strong>
                  <span v-if="p.precio > 0">{{ soles(precioFinal(p)) }} <s v-if="enPromo(p)">{{ soles(p.precio) }}</s></span>
                </span>
              </button>
            </div>
          </section>

          <section v-if="hayMenu" id="menu-del-dia" class="bloque">
            <div class="bloque__titulo">
              <h2>Menú del día</h2>
              <strong>{{ soles(carta.negocio.precio_menu) }}</strong>
            </div>
            <div class="menu">
              <p>Elige una entrada o sopa y un segundo. El refresco va incluido.</p>
              <div class="menu__grupos">
                <div v-for="g in menuHoy" :key="g.titulo">
                  <h3>{{ g.titulo }}</h3>
                  <button v-for="p in g.items" :key="p.id" type="button" class="menu__plato" :class="{ agotado: !p.disponible }" @click="verFicha(p)">
                    <VImg v-if="p.imagen_url" :src="p.imagen_url" :alt="p.nombre" width="44" height="44" cover class="menu__foto" />
                    <span>{{ p.nombre }}</span>
                    <em v-if="!p.disponible">Agotado</em>
                  </button>
                </div>
              </div>
            </div>
          </section>
        </template>

        <section v-for="s in secciones" :id="`cat-${s.id}`" :key="s.id" class="bloque">
          <div class="bloque__titulo"><h2>{{ s.nombre }}</h2></div>
          <div class="lista">
            <button v-for="p in s.items" :key="p.id" type="button" class="plato" :class="{ agotado: !p.disponible }" @click="verFicha(p)">
              <template v-if="s.conFotos">
                <VImg v-if="p.imagen_url" :src="p.imagen_url" :alt="p.nombre" cover class="plato__foto" />
                <span v-else class="plato__foto plato__foto--vacia"><VIcon :icon="s.icono" size="30" /></span>
              </template>
              <span class="plato__texto">
                <strong>{{ p.nombre }}</strong>
                <span v-if="p.descripcion">{{ p.descripcion }}</span>
                <em v-if="!p.disponible">Agotado</em>
                <em v-else-if="enPromo(p)" class="promo">Promoción</em>
              </span>
              <span v-if="p.precio > 0" class="plato__precio">{{ soles(precioFinal(p)) }}<s v-if="enPromo(p)">{{ soles(p.precio) }}</s></span>
            </button>
          </div>
        </section>

        <div v-if="!secciones.length" class="nada">
          <p>{{ q ? `No encontramos «${busqueda.trim()}» en la carta.` : 'La carta está vacía por ahora.' }}</p>
          <button v-if="q" type="button" class="boton" @click="busqueda = ''">Ver toda la carta</button>
        </div>

        <footer class="pie">
          <p><VIcon icon="clock" size="18" /> {{ carta.negocio.hora_apertura }} a {{ carta.negocio.hora_cierre }}</p>
          <p v-if="carta.negocio.direccion"><VIcon icon="map-pin" size="18" /> {{ carta.negocio.direccion }}</p>
          <p v-if="carta.negocio.telefono"><VIcon icon="phone" size="18" /> {{ carta.negocio.telefono }}</p>
        </footer>
      </main>

      <nav class="inferior" aria-label="Navegación de la carta">
        <button type="button" :aria-current="zona === 'inicio' && !q" @click="irInicio"><VIcon icon="house" size="22" />Inicio</button>
        <button v-if="hayMenu" type="button" :aria-current="zona === 'menu' && !q" @click="irA('menu-del-dia')"><VIcon icon="soup" size="22" />Menú</button>
        <button v-if="secciones.length || q" type="button" :aria-current="zona === 'carta' && !q" @click="irACarta()"><VIcon icon="book-open" size="22" />Carta</button>
        <button type="button" :aria-current="!!q" @click="irABuscar"><VIcon icon="search" size="22" />Buscar</button>
      </nav>
    </template>

    <!-- Ficha del plato -->
    <VBottomSheet v-model="fichaAbierta" max-width="560" scrollable>
      <div v-if="ficha && carta" class="ficha" role="document">
        <button type="button" class="ficha__cerrar" aria-label="Cerrar" @click="fichaAbierta = false"><VIcon icon="x" size="20" /></button>
        <VImg v-if="ficha.imagen_url" :src="ficha.imagen_url" :alt="ficha.nombre" height="260" cover class="ficha__foto" />
        <div class="ficha__texto">
          <em v-if="!ficha.disponible">Agotado por hoy</em>
          <em v-else-if="enPromo(ficha)" class="promo">Promoción{{ ficha.promo_hasta ? ` hasta el ${fechaCorta(ficha.promo_hasta)}` : '' }}</em>
          <h2>{{ ficha.nombre }}</h2>
          <p v-if="ficha.descripcion">{{ ficha.descripcion }}</p>
          <dl>
            <div v-if="ficha.precio > 0"><dt>A la carta</dt><dd><s v-if="enPromo(ficha)">{{ soles(ficha.precio) }}</s> {{ soles(precioFinal(ficha)) }}</dd></div>
            <div v-if="ficha.en_menu_hoy && hayMenu"><dt>En el menú del día</dt><dd>{{ soles(carta.negocio.precio_menu) }}</dd></div>
          </dl>
          <p v-if="ficha.disponible" class="ficha__pedir"><VIcon icon="concierge-bell" size="20" /> {{ carta.mesa ? 'Pídelo a tu mozo' : 'Pídelo en el local a nuestro personal' }}</p>
        </div>
      </div>
    </VBottomSheet>
  </div>
</template>

<style scoped>
/* Paleta de la carta: para cambiar los colores, edita solo este bloque */
.carta, .ficha {
  --crema: #fff8ec;
  --blanco: #fff;
  --durazno: #f5c396;
  --durazno-claro: #fce6d0;
  --naranja: #a8480f;
  --tinta: #2a1b12;
  --tinta-suave: #6f5b4d;
  --rojo: #b3261e;
  --sombra: 0 2px 8px rgb(94 52 18 / 12%);
  color: var(--tinta);
}

.carta { min-block-size: 100dvh; background: var(--crema); line-height: 1.4; }
.carta__marco { max-inline-size: 960px; margin-inline: auto; padding-inline: 20px; }
main.carta__marco { padding-block-end: calc(96px + env(safe-area-inset-bottom)); }
button { font: inherit; color: inherit; text-align: start; cursor: pointer; background: none; border: 0; }
h1, h2, h3, p, dl, dd { margin: 0; }
em { font-style: normal; }
:is(button, a):focus-visible { outline: 3px solid var(--naranja); outline-offset: 2px; }
:is(.plato, .reco, .boton, .categorias button):active { transform: scale(0.98); }
:is(.plato, .reco, .boton, .categorias button) { transition: transform 0.12s; }

/* Etiquetas Agotado / Promoción */
em { display: inline-block; inline-size: fit-content; padding: 2px 10px; border-radius: 99px; font-size: 0.75rem; font-weight: 700; background: #e9ded3; color: var(--tinta); }
em.promo { background: var(--rojo); color: #fff; }
s { font-weight: 500; color: var(--tinta-suave); }

/* Cabecera */
.cabecera { display: grid; grid-template-columns: 44px 1fr 44px; align-items: center; gap: 12px; padding-block: calc(14px + env(safe-area-inset-top)) 14px; }
.cabecera h1 { font-size: 1.25rem; font-weight: 800; line-height: 1.2; text-align: center; text-wrap: balance; }
.cabecera__logo, .cabecera__llamar { display: grid; place-items: center; block-size: 44px; border-radius: 50%; color: var(--tinta); }
.cabecera__logo { background: var(--durazno); }
.cabecera__llamar { background: var(--blanco); box-shadow: var(--sombra); }

.mesa { display: flex; align-items: center; gap: 12px; padding: 12px 16px; margin-block-end: 14px; border-radius: 16px; background: var(--durazno-claro); font-size: 0.9375rem; }
.sinconexion { display: flex; align-items: center; gap: 8px; margin-block-start: 12px; font-size: 0.875rem; color: var(--rojo); }

.buscador { display: flex; align-items: center; gap: 10px; block-size: 50px; padding-inline: 16px 6px; border-radius: 16px; background: var(--blanco); box-shadow: var(--sombra); color: var(--tinta-suave); }
.buscador:focus-within { outline: 2px solid var(--naranja); }
.buscador input { flex: 1; min-inline-size: 0; block-size: 100%; border: 0; outline: 0; background: none; font: inherit; font-size: 1rem; color: var(--tinta); }
.buscador input::placeholder { color: var(--tinta-suave); opacity: 1; }
.buscador button { display: grid; place-items: center; inline-size: 40px; block-size: 40px; }

/* Categorías */
.categorias { position: sticky; inset-block-start: 0; z-index: 3; margin-block-start: 6px; background: var(--crema); }
.categorias__fila { position: relative; display: flex; gap: 10px; max-inline-size: 960px; margin-inline: auto; padding: 10px 20px; overflow-x: auto; scrollbar-width: none; }
.categorias__fila::-webkit-scrollbar, .carrusel::-webkit-scrollbar { display: none; }
.categorias button { flex-shrink: 0; min-block-size: 44px; padding-inline: 20px; border-radius: 99px; background: var(--durazno); font-size: 0.9375rem; font-weight: 600; }
.categorias button[aria-current='true'] { background: var(--tinta); color: var(--crema); }

/* Secciones */
.bloque { padding-block-start: 22px; scroll-margin-block-start: 56px; }
.bloque__titulo { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-block-end: 12px; }
.bloque__titulo h2 { font-size: 1.375rem; font-weight: 800; line-height: 1.2; }
.bloque__titulo strong { font-size: 1.25rem; font-weight: 800; color: var(--naranja); white-space: nowrap; }

/* Menú del día */
.menu { padding: 16px; border-radius: 20px; background: var(--blanco); box-shadow: var(--sombra); }
.menu > p { font-size: 0.9375rem; color: var(--tinta-suave); }
.menu__grupos { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0 32px; }
.menu h3 { margin-block: 16px 4px; font-size: 0.9375rem; font-weight: 700; color: var(--naranja); }
.menu__plato { display: flex; align-items: center; gap: 12px; inline-size: 100%; min-block-size: 48px; padding: 4px 0; border-block-start: 1px solid var(--durazno-claro); font-weight: 600; }
.menu__plato > span { flex: 1; min-inline-size: 0; }
.menu__foto { flex: none; border-radius: 12px; }

/* Recomendados */
.carrusel { display: flex; gap: 12px; margin-inline: -20px; padding: 2px 20px 8px; overflow-x: auto; scroll-snap-type: x mandatory; scroll-padding-inline: 20px; scrollbar-width: none; }
.reco { position: relative; flex: 0 0 min(72%, 300px); block-size: 172px; overflow: hidden; border-radius: 20px; background: var(--tinta); scroll-snap-align: start; }
.carrusel--uno .reco { flex-basis: 100%; }
.reco__foto { position: absolute; inset: 0; }
.reco::after { content: ''; position: absolute; inset: 35% 0 0; background: linear-gradient(transparent, rgb(20 10 4 / 85%)); }
.reco > em { position: absolute; inset-block-start: 12px; inset-inline-start: 12px; z-index: 1; }
.reco__texto { position: absolute; inset: auto 16px 14px; z-index: 1; display: grid; color: #fff; }
.reco__texto strong { overflow: hidden; font-size: 1.0625rem; font-weight: 700; line-height: 1.25; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.reco__texto > span { font-weight: 700; }
.reco__texto s { margin-inline-start: 4px; font-size: 0.875rem; color: #f0e2d6; }
.reco--sinfoto { background: var(--durazno); }
.reco--sinfoto::after { display: none; }
.reco--sinfoto .reco__texto { color: var(--tinta); }
.reco--sinfoto .reco__texto s { color: var(--tinta); }
.reco__icono { position: absolute; inset-block-start: 20px; inset-inline-end: 20px; color: var(--naranja); }

/* Platos */
.lista { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 380px), 1fr)); gap: 12px 28px; }
.plato { display: flex; align-items: center; gap: 14px; inline-size: 100%; min-block-size: 56px; padding: 0; }
.plato__foto { flex: none; inline-size: 104px; block-size: 80px; border-radius: 16px; background: var(--durazno-claro); }
.plato__foto--vacia { display: grid; place-items: center; color: var(--naranja); }
.plato__texto { flex: 1; min-inline-size: 0; display: grid; gap: 3px; }
.plato__texto strong { font-size: 1rem; font-weight: 700; line-height: 1.25; }
.plato__texto > span { overflow: hidden; font-size: 0.875rem; line-height: 1.35; color: var(--tinta-suave); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.plato__precio { flex: none; display: grid; justify-items: center; min-inline-size: 78px; padding: 10px; border-radius: 14px; background: var(--blanco); box-shadow: var(--sombra); font-size: 0.9375rem; font-weight: 700; white-space: nowrap; }
.plato__precio s { font-size: 0.75rem; }

.agotado :is(.v-img, .plato__foto, .reco__icono) { filter: grayscale(1); opacity: 0.55; }
.agotado:not(.reco) strong, .agotado.menu__plato > span, .agotado .plato__precio { color: var(--tinta-suave); }

.nada, .carta__vacio { display: grid; justify-items: center; gap: 12px; text-align: center; }
.nada { padding-block: 48px; }
.carta__vacio { min-block-size: 100dvh; align-content: center; padding: 24px; color: var(--tinta-suave); }
.carta__vacio h1 { font-size: 1.5rem; font-weight: 800; color: var(--tinta); }
.boton { min-block-size: 48px; padding-inline: 24px; border-radius: 99px; background: var(--tinta); color: var(--crema); font-weight: 700; }

.pie { display: grid; gap: 8px; margin-block-start: 36px; padding-block-start: 20px; border-block-start: 1px solid var(--durazno); font-size: 0.9375rem; color: var(--tinta-suave); }
.pie p { display: flex; align-items: center; gap: 10px; }

/* Barra inferior */
.inferior { position: fixed; inset: auto 0 0; z-index: 4; display: flex; justify-content: center; padding: 6px 12px calc(6px + env(safe-area-inset-bottom)); border-radius: 20px 20px 0 0; background: var(--blanco); box-shadow: 0 -2px 14px rgb(94 52 18 / 12%); }
.inferior button { flex: 0 1 120px; display: grid; justify-items: center; align-content: center; gap: 2px; min-block-size: 52px; border-radius: 14px; font-size: 0.75rem; font-weight: 600; color: var(--tinta-suave); }
.inferior button[aria-current='true'] { color: var(--naranja); font-weight: 800; }

/* Ficha del plato */
.ficha { position: relative; max-block-size: 88dvh; overflow-y: auto; border-radius: 24px 24px 0 0; background: var(--crema); }
.ficha__cerrar { position: absolute; inset-block-start: 14px; inset-inline-end: 14px; z-index: 2; display: grid; place-items: center; inline-size: 44px; block-size: 44px; border-radius: 50%; background: var(--blanco); box-shadow: var(--sombra); }
.ficha__texto { display: grid; gap: 10px; padding: 22px 20px calc(22px + env(safe-area-inset-bottom)); }
.ficha h2 { font-size: 1.5rem; font-weight: 800; line-height: 1.2; }
.ficha:not(:has(.ficha__foto)) h2 { padding-inline-end: 52px; }
.ficha p { color: var(--tinta-suave); }
.ficha dl > div { display: flex; justify-content: space-between; gap: 12px; padding-block: 10px; border-block-start: 1px solid var(--durazno); }
.ficha dd { font-weight: 800; white-space: nowrap; }
.ficha .ficha__pedir { display: flex; align-items: center; justify-content: center; gap: 10px; padding-block-start: 8px; font-weight: 700; color: var(--naranja); }

/* Primera carga */
.silueta { display: grid; gap: 16px; padding-block: 20px; }
.silueta i { border-radius: 16px; background: var(--durazno-claro); animation: latir 1.2s ease-in-out infinite alternate; }
@keyframes latir { to { opacity: 0.45; } }

@media (prefers-reduced-motion: reduce) {
  .silueta i { animation: none; }
  .plato, .reco, .boton, .categorias button { transition: none; }
}
</style>

<style>
/* Solo en la carta: los avisos globales (conexión, versión nueva) suben para no tapar la barra inferior */
:root:has(.carta .inferior) .conexion { inset-block-end: calc(80px + env(safe-area-inset-bottom)); }
:root:has(.carta .inferior) .v-snackbar__wrapper { margin-block-end: calc(80px + env(safe-area-inset-bottom)); }
</style>
