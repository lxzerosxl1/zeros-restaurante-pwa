import { computed, reactive } from 'vue'

/**
 * Sesión de EJEMPLO guardada en el navegador.
 * Reemplaza login() por la llamada a tu backend (Supabase, API propia…) cuando lo conectes.
 */
export interface SessionUser {
  name: string
  email: string
  role: 'admin' | 'user'
}

const STORAGE_KEY = 'app-session'

function read(): SessionUser | null {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') } catch { return null }
}

const state = reactive<{ user: SessionUser | null }>({ user: read() })

export function useSession() {
  const isLoggedIn = computed(() => !!state.user)

  async function login(email: string, _password: string) {
    // TODO: validar contra tu backend. Aquí cualquier correo y contraseña son válidos.
    const name = email.split('@')[0]!.replace(/[._-]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
    state.user = { name, email, role: 'admin' }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.user))
  }

  function logout() {
    state.user = null
    localStorage.removeItem(STORAGE_KEY)
  }

  return { user: computed(() => state.user), isLoggedIn, login, logout }
}
