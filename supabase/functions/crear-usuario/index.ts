// Edge Function: gestión de usuarios del negocio (Supabase · Deno).
// Usa la service_role key, que SOLO existe aquí en el servidor (nunca en la app).
//
// Acciones (POST, con la sesión del admin en Authorization):
//   { accion: 'crear', negocio_id, email, password, nombre, rol }
//      → crea la cuenta (o, si el correo ya existe, solo la agrega al negocio) con ese rol
//   { accion: 'cambiar_password', negocio_id, usuario_id, password }
import { createClient } from 'npm:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

const ROLES = ['admin', 'mozo', 'cocina', 'caja', 'despacho', 'cliente']
const MENSAJES: Record<string, string> = {
  'A user with this email address has already been registered': 'Ese correo ya está registrado.',
  'Password should be at least 6 characters.': 'La contraseña debe tener al menos 6 caracteres.',
}
const traducir = (m: string) => MENSAJES[m] ?? m

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  try {
    const url = Deno.env.get('SUPABASE_URL')!
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!

    // 1. Quién llama (con su propia sesión)
    const comoUsuario = createClient(url, anonKey, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } } })
    const { data: { user } } = await comoUsuario.auth.getUser()
    if (!user) return json({ error: 'Sesión no válida' }, 401)

    const body = await req.json()
    const negocioId: string = body.negocio_id
    if (!negocioId) return json({ error: 'Falta el negocio' }, 400)

    // 2. Debe ser admin de ESE negocio
    const { data: esAdmin } = await comoUsuario.rpc('tiene_rol', { n: negocioId, roles: ['admin'] })
    if (!esAdmin) return json({ error: 'Solo un administrador del negocio puede hacer esto' }, 403)

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })

    // ---------- Crear usuario ----------
    if (body.accion === 'crear') {
      const email = String(body.email ?? '').trim().toLowerCase()
      const nombre = String(body.nombre ?? '').trim()
      const rol = String(body.rol ?? '')
      const password = String(body.password ?? '')
      if (!email.includes('@')) return json({ error: 'Correo no válido' }, 400)
      if (!nombre) return json({ error: 'Falta el nombre' }, 400)
      if (!ROLES.includes(rol)) return json({ error: 'Rol no válido' }, 400)

      const { data: perfil } = await admin.from('perfiles').select('id').eq('email', email).maybeSingle()
      let usuarioId = perfil?.id as string | undefined

      if (!usuarioId) {
        if (password.length < 6) return json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400)
        const { data, error } = await admin.auth.admin.createUser({
          email, password, email_confirm: true, user_metadata: { nombre },
        })
        if (error) return json({ error: traducir(error.message) }, 400)
        usuarioId = data.user.id
      }

      const { error: e2 } = await admin.from('miembros')
        .upsert({ negocio_id: negocioId, usuario_id: usuarioId, rol, activo: true }, { onConflict: 'negocio_id,usuario_id' })
      if (e2) return json({ error: e2.message }, 400)

      return json({ ok: true, usuario_id: usuarioId, existente: !!perfil })
    }

    // ---------- Cambiar contraseña ----------
    if (body.accion === 'cambiar_password') {
      const usuarioId = String(body.usuario_id ?? '')
      const password = String(body.password ?? '')
      if (password.length < 6) return json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400)

      // Solo si el usuario pertenece a negocios donde quien llama también es admin
      // (evita que el admin de un negocio cambie la clave de alguien que es admin en otro).
      const { data: suyos } = await admin.from('miembros').select('negocio_id').eq('usuario_id', usuarioId)
      if (!suyos?.some(m => m.negocio_id === negocioId)) return json({ error: 'El usuario no pertenece a este negocio' }, 404)
      for (const m of suyos) {
        const { data: ok } = await admin.from('miembros').select('id')
          .eq('negocio_id', m.negocio_id).eq('usuario_id', user.id).eq('rol', 'admin').eq('activo', true).maybeSingle()
        if (!ok) return json({ error: 'Este usuario también trabaja en otro negocio: solo él puede cambiar su contraseña' }, 403)
      }

      const { error } = await admin.auth.admin.updateUserById(usuarioId, { password })
      if (error) return json({ error: traducir(error.message) }, 400)
      return json({ ok: true })
    }

    return json({ error: 'Acción no válida' }, 400)
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500)
  }
})
