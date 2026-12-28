# Instrucciones para asistentes de IA

Este proyecto usa **Zeros** (`@zeros/ui`), un framework propio sobre **Vue 3 + Vuetify 4 + TypeScript**.
Sigue estas reglas al escribir código aquí.

> **Para retomar el proyecto, lee primero [`docs/AVANCES.md`](docs/AVANCES.md)**: qué está hecho, qué falta comprobar y qué sigue.
> Al cerrar cada avance, actualízalo.
>
> **Antes de crear o cambiar pantallas, lee [`docs/NEGOCIO.md`](docs/NEGOCIO.md)**: reglas del restaurante
> (Menú = entrada + segundo, flujo del mozo en cards, pantalla de cocina de un solo toque).

## Reglas
- **Usa los componentes de Zeros** antes que crear los tuyos: `ZCard`, `ZTextField`, `ZSelect`, `ZAutocomplete`,
  `ZTextarea`, `ZCheckbox`, `ZSwitch`, `ZDateTimePicker`, `ZDialog`, `ZStepper`, `ZChart`, `ZAlert`, `ZAvatar`,
  `ZStat*`, `ZKanban`, `ZDropzone`, `ZRating`, `ZCodeBlock`. Están registrados globalmente (no se importan).
- Los componentes de **Vuetify** (`VBtn`, `VCard`, `VRow`, `VCol`, `VDataTable`, `VList`…) también están disponibles sin importarlos.
- **Íconos: solo Lucide**, por nombre en kebab-case: `<VIcon icon="truck" />`, `prepend-icon="plus"`. No uses mdi.
  Lista completa: https://lucide.dev/icons
  Ojo: Zeros usa `@lucide/vue` 1.x, que **renombró** algunos íconos. Verifica que exista
  `node_modules/.pnpm/@lucide+vue@*/node_modules/@lucide/vue/dist/esm/icons/<nombre>.mjs`.
  Ejemplos: `trash` (no trash-2), `motorbike` (no bike), `triangle-exclamation-point` (no triangle-alert).
- **Textos de la interfaz en español.**
- Colores siempre del tema (`color="primary"`, `success`, `warning`, `error`, `info`, `secondary`), nunca hex sueltos.
- Validación de formularios con los validadores de Zeros:
  `import { requiredValidator, emailValidator, minLengthValidator } from '@zeros/ui'` → `:rules="[requiredValidator]"`.
- Gráficos con `ZChart` (opciones de ECharts) y `useChartColors()` para los colores.
  Dispersión, velas, mapa de calor o polares: `import '@zeros/ui/chart-types'`.
- Piezas pesadas desde su propia entrada: `@zeros/ui/editor` (ZEditor), `@zeros/ui/calendar` (ZCalendar),
  `@zeros/ui/map` (ZMap), `@zeros/ui/swiper` (ZSwiper).
- **No modifiques Zeros** (está en node_modules). Si falta algo, créalo en `src/components` del proyecto.

## Dónde va cada cosa
- Página nueva → `src/pages/NombrePage.vue` + ruta en `src/router/index.ts` + ítem en `src/navigation/index.ts`.
- Página sin menú (login, errores) → `meta: { layout: 'blank' }`. Página visible sin sesión → `meta: { public: true }`.
- Ruta con permiso → `meta: { ability: { action: 'read', subject: 'Reportes' } }`; roles en `src/plugins/ability.ts`.
- Ítem de menú con permiso → `ability: { action: 'read', subject: 'Reportes' }`.
- Lógica reutilizable → `src/composables/useAlgo.ts`. Llamadas al backend → `src/services/`.

## Estilo de código
- Campos con `clearable`: al pulsar ✕ Vuetify deja el valor en **`null`** (no `''` ni `[]`). Trátalo con `?? ''` / `?? []`.
- `<script setup lang="ts">`, Composition API, tipos explícitos en props y datos.
- Tarjetas de página: `<VCard title="…">` dentro de `<VRow><VCol cols="12" md="6">`.
- Responsive: probar en 390 px de ancho (el menú pasa a ☰).
