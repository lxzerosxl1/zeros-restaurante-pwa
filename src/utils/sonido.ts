/** Aviso sonoro corto (para Cocina y Pasada). El navegador lo permite recién después del primer toque. */
let audio: AudioContext | null = null

export function activarSonido() {
  audio ??= new AudioContext()
  audio.resume()
}

export function beep(frecuencia = 880, duracion = 0.35) {
  try {
    audio ??= new AudioContext()
    const o = audio.createOscillator()
    const g = audio.createGain()
    o.frequency.value = frecuencia
    g.gain.setValueAtTime(0.25, audio.currentTime)
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + duracion)
    o.connect(g).connect(audio.destination)
    o.start()
    o.stop(audio.currentTime + duracion)
  } catch { /* sin permiso de audio todavía */ }
}

/** Dos tonos: "¡plato listo!" */
export function dingDong() {
  beep(988, 0.25)
  setTimeout(() => beep(784, 0.35), 220)
}
