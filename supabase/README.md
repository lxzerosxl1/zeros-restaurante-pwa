# Base de datos (Supabase)

1. Crea un proyecto en https://supabase.com y copia **URL** y **anon key** (Project Settings → API) al `.env`.
2. Abre **SQL Editor**, pega `migrations/0001_inicial.sql` y ejecútalo.
3. **Authentication → Users → Add user**: crea tu usuario (marca *Auto Confirm User*).
4. Crea tu negocio y hazte admin (SQL Editor, cambia el correo):

```sql
with n as (insert into negocios (nombre) values ('Restaurante José') returning id)
insert into miembros (negocio_id, usuario_id, rol)
select n.id, u.id, 'admin' from n, auth.users u where u.email = 'TU_CORREO@ejemplo.com';
```

Desde la app, un usuario con sesión también puede crear negocios con `supabase.rpc('crear_negocio', { p_nombre })`.

## Edge Function `crear-usuario` (crear usuarios desde la app)

La app crea mozos, cocina y caja con esta función (usa la llave secreta, que nunca va al navegador).

**Opción A — desde el panel de Supabase (sin instalar nada):**
1. Edge Functions → **Deploy a new function** → **Via Editor**.
2. Nombre: `crear-usuario`. Pega el contenido de `functions/crear-usuario/index.ts` y **Deploy**.

**Opción B — con la terminal:**
```bash
npx supabase login
npx supabase functions deploy crear-usuario --project-ref TU_PROJECT_REF
```
(El project ref es la parte de la URL: `https://TU_PROJECT_REF.supabase.co`.)

No hace falta configurar secretos: Supabase ya le da `SUPABASE_URL`, `SUPABASE_ANON_KEY` y `SUPABASE_SERVICE_ROLE_KEY`.
