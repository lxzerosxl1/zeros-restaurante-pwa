<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { emailValidator, requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'
import { supabaseConfigurado } from '@/services/supabase'

/** Inicio de sesión con Supabase Auth. */
const route = useRoute()
const router = useRouter()
const { login } = useSession()

const email = ref('')
const password = ref('')
const remember = ref(true)
const showPass = ref(false)
const loading = ref(false)
const error = ref('')
const form = ref()

async function submit() {
  const { valid } = await form.value.validate()
  if (!valid) return
  loading.value = true
  error.value = ''
  try {
    await login(email.value, password.value)
    router.replace(String(route.query.redirect ?? '/'))
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'No se pudo iniciar sesión.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="login">
    <VCard class="login__card" max-width="440" width="100%">
      <VCardText class="pa-8">
        <div class="d-flex align-center ga-3 mb-6">
          <img src="/favicon.svg" alt="" width="32" height="32">
          <span class="text-h5 font-weight-bold">Restaurante José</span>
        </div>
        <h4 class="text-h4 mb-1">Bienvenido 👋</h4>
        <p class="mb-6">Inicia sesión para continuar.</p>

        <ZAlert v-if="!supabaseConfigurado" type="warning" class="mb-4">
          Falta configurar Supabase: llena VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en el archivo .env y reinicia <code>pnpm dev</code>.
        </ZAlert>
        <ZAlert v-if="error" type="error" class="mb-4">{{ error }}</ZAlert>

        <VForm ref="form" @submit.prevent="submit">
          <ZTextField v-model="email" label="Correo" type="email" autocomplete="username" autofocus :rules="[requiredValidator, emailValidator]" class="mb-4" />
          <ZTextField
            v-model="password" label="Contraseña" :type="showPass ? 'text' : 'password'" autocomplete="current-password"
            :append-inner-icon="showPass ? 'eye-off' : 'eye'" :rules="[requiredValidator]" @click:append-inner="showPass = !showPass"
          />
          <div class="d-flex align-center justify-space-between my-2">
            <ZCheckbox v-model="remember" label="Recordarme" hide-details />
          </div>
          <VBtn type="submit" block size="large" :loading="loading">Iniciar sesión</VBtn>
        </VForm>
      </VCardText>
    </VCard>
  </div>
</template>

<style scoped>
.login { min-block-size: 100vh; display: grid; place-items: center; padding: 24px 16px; }
</style>
