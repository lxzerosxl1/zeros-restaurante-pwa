<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { emailValidator, requiredValidator } from '@zeros/ui'
import { useSession } from '@/composables/useSession'

/** Inicio de sesión. Conecta useSession().login a tu backend. */
const route = useRoute()
const router = useRouter()
const { login } = useSession()

const email = ref('')
const password = ref('')
const remember = ref(true)
const showPass = ref(false)
const loading = ref(false)
const form = ref()

async function submit() {
  const { valid } = await form.value.validate()
  if (!valid) return
  loading.value = true
  try {
    await login(email.value, password.value)
    router.replace(String(route.query.redirect ?? '/'))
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
          <span class="text-h5 font-weight-bold">Zeros</span>
        </div>
        <h4 class="text-h4 mb-1">Bienvenido 👋</h4>
        <p class="mb-6">Inicia sesión para continuar.</p>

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
        <p class="text-caption text-center mt-6 mb-0">Demo: cualquier correo y contraseña funcionan.</p>
      </VCardText>
    </VCard>
  </div>
</template>

<style scoped>
.login { min-block-size: 100vh; display: grid; place-items: center; padding: 24px 16px; }
</style>
