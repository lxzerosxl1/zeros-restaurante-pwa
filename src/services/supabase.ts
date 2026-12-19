import { createClient } from '@supabase/supabase-js'

/**
 * Cliente único de Supabase. Los datos salen del archivo .env:
 * VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
 */
const url = import.meta.env.VITE_SUPABASE_URL
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY

/** false mientras falte llenar el .env (el login lo avisa en vez de romper la app). */
export const supabaseConfigurado = !!url && !!anonKey

export const supabase = createClient(url || 'http://localhost:54321', anonKey || 'sin-configurar', {
  auth: { persistSession: true, autoRefreshToken: true },
})
