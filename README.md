# Zeros Starter

Plantilla para empezar proyectos nuevos con **Zeros** (`@zeros/ui`): panel con menú lateral u horizontal,
login, páginas 404/401, control de acceso, Theme Customizer y **PWA** (instalable en el celular).

## Crear un proyecto nuevo

1. En GitHub, en este repositorio: **Use this template → Create a new repository**. Ponle el nombre de tu proyecto.
2. Clónalo e instala:

   ```bash
   git clone https://github.com/lxzerosxl1/MI-PROYECTO.git
   cd MI-PROYECTO
   pnpm install
   pnpm dev
   ```

3. Personaliza:
   - `package.json` → `name`
   - `vite.config.ts` → `APP_NAME`, `APP_SHORT_NAME`, `THEME_COLOR` (nombre e ícono de la app instalable)
   - `index.html` → `<title>`
   - `public/` → reemplaza los íconos (favicon y PNG de 192, 512 y 180 px)

> **Requisito:** tener tu token de GitHub con permiso `read:packages` en el `.npmrc` de tu usuario
> (`C:\Users\TU_USUARIO\.npmrc`): `//npm.pkg.github.com/:_authToken=TU_TOKEN`

## Comandos

| Comando | Para qué |
|---|---|
| `pnpm dev` | Desarrollo con recarga instantánea |
| `pnpm build` | Revisa tipos y compila para producción (carpeta `dist`) |
| `pnpm preview` | Prueba la versión compilada (aquí funciona la PWA) |
| `pnpm update @zeros/ui` | Actualiza Zeros a la última versión compatible |
| `pnpm add @zeros/ui@npm:@lxzerosxl1/zeros-ui@latest` | Pasa a la última versión, aunque tenga cambios grandes |

## Estructura

```
src/
├── main.ts               Arranque: instala Zeros y el router
├── App.vue               Layout: panel (ZLayout) o página limpia (meta.layout = 'blank')
├── navigation/index.ts   Menú
├── router/index.ts       Rutas, login obligatorio y permisos
├── plugins/ability.ts    Roles y permisos
├── composables/useSession.ts   Sesión de ejemplo (conéctala a tu backend)
├── components/PwaUpdate.vue    Aviso de "versión nueva" de la PWA
└── pages/                Tus páginas
```

## Agregar una página

1. Crea `src/pages/ClientesPage.vue`.
2. En `src/router/index.ts`: `{ path: '/clientes', component: () => import('@/pages/ClientesPage.vue'), meta: { title: 'Clientes' } }`
3. En `src/navigation/index.ts`: `{ title: 'Clientes', icon: 'users', to: '/clientes' }`

## PWA

La app se puede instalar en el celular y en la PC (ícono propio, pantalla completa, funciona con mala conexión).
Se activa en la versión compilada: `pnpm build && pnpm preview`. Para instalarla en el celular, la app
debe servirse por **HTTPS** (cualquier hosting como Vercel, Netlify o tu servidor con certificado).

## Documentación de Zeros

Componentes, íconos, gráficos, menú y control de acceso: página **Documentation** del playground
en el repositorio `lxzerosxl1/zeros`.
