import { computed, reactive } from 'vue'
import type { Session } from '@supabase/supabase-js'
import { supabase, supabaseConfigurado } from '@/services/supabase'
import type { Rol } from '@/plugins/ability'

/**
 * Sesión con Supabase Auth + negocios del usuario (multi-negocio).
 * Un usuario puede pertenecer a varios negocios con un rol distinto en cada uno (tabla `miembros`).
 */
export interface SessionUser {
  id: string
  email: string
  name: string
}

export interface Membresia {
  negocioId: string
  negocio: string
  rol: Rol
}

const NEGOCIO_KEY = 'rj-negocio'

const state = reactive<{
  user: SessionUser | null
  membresias: Membresia[]
  negocioId: string | null
  ready: boolean
}>({ user: null, membresias: [], negocioId: localStorage.getItem(NEGOCIO_KEY), ready: false })

let initPromise: Promise<void> | null = null

async function cargar(session: Session | null) {
  if (!session) {
    state.user = null
    state.membresias = []
    return
  }
  const u = session.user
  const [{ data: perfil, error: e1 }, { data: miembros, error: e2 }] = await Promise.all([
    supabase.from('perfiles').select('nombre').eq('id', u.id).maybeSingle(),
    supabase.from('miembros').select('negocio_id, rol, negocios(nombre)').eq('usuario_id', u.id).eq('activo', true),
  ])
  if (e1 || e2) console.error('[sesión] No se pudo leer perfil/negocios:', e1?.message ?? e2?.message)
  state.user = { id: u.id, email: u.email ?? '', name: perfil?.nombre || (u.email ?? '').split('@')[0]! }
  state.membresias = (miembros ?? []).map((m: any) => ({
    negocioId: m.negocio_id,
    negocio: m.negocios?.nombre ?? '',
    rol: m.rol as Rol,
  }))
  // Si el negocio guardado ya no es válido, toma el primero
  if (!state.membresias.some(m => m.negocioId === state.negocioId)) setNegocio(state.membresias[0]?.negocioId ?? null)
}

function setNegocio(id: string | null) {
  state.negocioId = id
  if (id) localStorage.setItem(NEGOCIO_KEY, id)
  else localStorage.removeItem(NEGOCIO_KEY)
}

/** Lee la sesión guardada una sola vez (el router la espera antes de cada navegación). */
function init() {
  if (!initPromise) {
    initPromise = (async () => {
      if (supabaseConfigurado) {
        const { data } = await supabase.auth.getSession()
        await cargar(data.session)
        supabase.auth.onAuthStateChange((event, session) => {
          if (event === 'SIGNED_OUT') cargar(null)
          else if (event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED') setTimeout(() => cargar(session))
        })
      }
      state.ready = true
    })()
  }
  return initPromise
}

const MENSAJES: Record<string, string> = {
  'Invalid login credentials': 'Correo o contraseña incorrectos.',
  'Email not confirmed': 'Confirma tu correo antes de iniciar sesión.',
}

export function useSession() {
  const isLoggedIn = computed(() => !!state.user)
  const negocioActual = computed(() => state.membresias.find(m => m.negocioId === state.negocioId) ?? null)
  const rol = computed<Rol>(() => negocioActual.value?.rol ?? 'cliente')

  async function login(email: string, password: string) {
    if (!supabaseConfigurado) throw new Error('Falta configurar Supabase en el archivo .env.')
    const { data, error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) throw new Error(MENSAJES[error.message] ?? error.message)
    await cargar(data.session)
  }

  /** Vuelve a leer perfil y negocios (después de editar el negocio o crear uno nuevo). */
  async function refrescar() {
    const { data } = await supabase.auth.getSession()
    await cargar(data.session)
  }

  async function logout() {
    await supabase.auth.signOut()
    await cargar(null)
  }

  return {
    user: computed(() => state.user),
    membresias: computed(() => state.membresias),
    negocioActual,
    rol,
    isLoggedIn,
    ready: computed(() => state.ready),
    init,
    login,
    logout,
    refrescar,
    setNegocio,
  }
}
