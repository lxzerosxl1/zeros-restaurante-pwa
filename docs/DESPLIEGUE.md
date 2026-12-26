# Despliegue en Netlify

## Variables de entorno (Netlify → Site configuration → Environment variables)
| Variable | Valor | Notas |
|---|---|---|
| `NPM_TOKEN` | Token de GitHub (classic) con permiso `read:packages` | Para descargar `@zeros/ui`. Marcar como secreto. |
| `VITE_SUPABASE_URL` | URL del proyecto Supabase | Igual que en `.env` |
| `VITE_SUPABASE_ANON_KEY` | anon key de Supabase | Igual que en `.env` (nunca la service_role) |
| `VITE_PUBLIC_URL` | `https://<tu-sitio>.netlify.app` (o tu dominio) | Dirección que llevan los QR de la carta |

Las variables `VITE_*` se incrustan al compilar: si cambias alguna, haz **Trigger deploy → Clear cache and deploy**.

## En tu PC
- `setx NPM_TOKEN "ghp_..."` una vez (PowerShell/CMD) y abre una terminal nueva: el `.npmrc` del proyecto lo usa.
- `package.json` debe tener `"packageManager": "pnpm@<tu versión>"` (ver `pnpm -v`) para que Netlify use la misma versión.

## Supabase (Authentication → URL Configuration)
- **Site URL**: la URL de Netlify (o tu dominio).
- **Redirect URLs**: `https://<tu-sitio>.netlify.app/**` y `http://localhost:5173/**`.

## Dominio propio (después)
Netlify → Domain management → Add a domain → configurar DNS. Luego actualizar `VITE_PUBLIC_URL`,
Site URL de Supabase y **reimprimir los QR** (llevan la dirección dentro).
