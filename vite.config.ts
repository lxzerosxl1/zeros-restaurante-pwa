import { fileURLToPath, URL } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vuetify from 'vite-plugin-vuetify'
import { VitePWA } from 'vite-plugin-pwa'

// Nombre y colores de la app instalable: cámbialos por los de tu proyecto
const APP_NAME = 'Zeros Starter'
const APP_SHORT_NAME = 'Zeros'
const THEME_COLOR = '#3D7BFD'

export default defineConfig({
  plugins: [
    vue(),
    vuetify({ autoImport: true }), // importa solo los componentes de Vuetify que se usan
    VitePWA({
      registerType: 'prompt', // avisa cuando hay una versión nueva (ver components/PwaUpdate.vue)
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: APP_NAME,
        short_name: APP_SHORT_NAME,
        description: 'Aplicación construida con Zeros',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        theme_color: THEME_COLOR,
        background_color: '#F6F7FA',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,woff2}'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { port: 5173, open: true },
})
