# Fotos más livianas y guardadas en el celular

> **Ya aplicado el 26/12/2026** (ver `AVANCES.md`). Se conserva como referencia: no volver a aplicar.
> La caché del paso 4 quedó con una configuración mejorada en `vite.config.ts`.

Aplica estos 4 cambios en el proyecto. Luego: `pnpm typecheck`, prueba subiendo una foto y haz push.

---

## 1. Archivo nuevo: `src/utils/imagen.ts`

Copia el archivo `imagen.ts` adjunto dentro de `src/utils/`.

---

## 2. `src/services/carta.ts` — comprimir antes de subir

**a)** Arriba, junto a los otros `import`, agrega:

```ts
import { comprimirImagen } from '@/utils/imagen'
```

**b)** Reemplaza la función `subirImagenProducto` completa por esta:

```ts
/** Sube la foto (ya comprimida a WebP, máx. 800 px) al bucket "productos" y devuelve su URL pública. */
export async function subirImagenProducto(negocioId: string, file: File): Promise<string> {
  const foto = await comprimirImagen(file)
  const ext = foto.type === 'image/webp' ? 'webp' : foto.type === 'image/png' ? 'png' : 'jpg'
  const path = `${negocioId}/${crypto.randomUUID()}.${ext}`
  // Cada foto tiene nombre único: se puede guardar en caché 1 año sin riesgo
  ok(await supabase.storage.from('productos').upload(path, foto, { contentType: foto.type, cacheControl: '31536000' }))
  return supabase.storage.from('productos').getPublicUrl(path).data.publicUrl
}
```

---

## 3. `src/components/ProductoDialog.vue` — aceptar fotos grandes del celular

Como ahora se comprimen, se puede elegir una foto de hasta 10 MB (se guarda de ~100 KB).
Busca el `<ZDropzone ...>` y cambia:

```vue
<ZDropzone v-model="archivos" accept="image/jpeg,image/png,image/webp" :max-size="2">
  <template #hint>Foto del plato (JPG, PNG o WEBP, máx. 2 MB)</template>
</ZDropzone>
```

por:

```vue
<ZDropzone v-model="archivos" accept="image/jpeg,image/png,image/webp" :max-size="10">
  <template #hint>Foto del plato (JPG, PNG o WEBP). Se optimiza sola al guardar.</template>
</ZDropzone>
```

---

## 4. `vite.config.ts` — guardar las fotos en el celular (PWA)

Dentro de `VitePWA({ ... })`, en el bloque `workbox`, agrega `runtimeCaching`:

```ts
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
        // Fotos de productos (Supabase Storage): se descargan una vez y luego cargan al instante
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith('/storage/v1/object/public/productos/'),
            handler: 'CacheFirst',
            options: {
              cacheName: 'fotos-productos',
              expiration: { maxEntries: 300, maxAgeSeconds: 60 * 60 * 24 * 60 }, // 300 fotos, 60 días
              cacheableResponse: { statuses: [0, 200] },
            },
          },
        ],
      },
```

> El service worker solo funciona en la versión publicada (o `pnpm build && pnpm preview`), no en `pnpm dev`.

---

## Carga diferida

No hay que cambiar nada: `VImg` de Vuetify (que usan el catálogo del mozo, la Carta y la carta pública)
ya descarga la foto solo cuando aparece en pantalla.

## Fotos que ya subiste

No se convierten solas. Para aligerarlas: edita el producto, quita la foto y vuelve a subirla.