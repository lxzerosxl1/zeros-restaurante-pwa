/**
 * Fuentes de la carta (pública y foto para WhatsApp): Nunito para el texto y Courgette para los títulos a mano.
 * Se cargan solo cuando se usan; la PWA las guarda en caché (vite.config.ts → fuentes-google).
 */
const URL_FUENTES = 'https://fonts.googleapis.com/css2?family=Courgette&family=Nunito:wght@500;600;700;800;900&display=swap'

let cargadas: Promise<void> | null = null

/** Agrega las fuentes a la página y espera a que estén listas (máx. 5 s; si fallan, se usa la del sistema). */
export function cargarFuentesCarta(): Promise<void> {
  if (cargadas) return cargadas
  cargadas = new Promise<void>(resolve => {
    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = URL_FUENTES
    link.onload = () => resolve()
    link.onerror = () => resolve()
    document.head.appendChild(link)
    setTimeout(resolve, 5000)
  }).then(async () => {
    await Promise.all([
      document.fonts.load('48px "Courgette"'),
      document.fonts.load('600 48px "Nunito"'),
      document.fonts.load('800 48px "Nunito"'),
      document.fonts.load('900 48px "Nunito"'),
    ]).catch(() => undefined)
  })
  return cargadas
}
