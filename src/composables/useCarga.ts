import { computed, ref } from 'vue'

/**
 * (A) Indicador global de carga. Cuenta navegaciones y peticiones en curso;
 * la barra aparece solo si algo tarda más de 150 ms (así no parpadea en lo rápido).
 */
const pendientes = ref(0)
const visible = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

export const carga = {
  /** Marca el inicio de algo que se espera; devuelve la función para marcar el fin. */
  iniciar(): () => void {
    pendientes.value++
    if (!timer && !visible.value) {
      timer = setTimeout(() => {
        timer = undefined
        if (pendientes.value > 0) visible.value = true
      }, 150)
    }
    let hecho = false
    return () => {
      if (hecho) return
      hecho = true
      pendientes.value = Math.max(0, pendientes.value - 1)
      if (pendientes.value === 0) {
        clearTimeout(timer)
        timer = undefined
        visible.value = false
      }
    }
  },
}

export function useCarga() {
  return { visible: computed(() => visible.value) }
}
