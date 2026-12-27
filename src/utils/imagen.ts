/**
 * Reduce una foto ANTES de subirla: máximo 800 px por lado y formato WebP (calidad 0.8).
 * Una foto de celular de 3 MB queda en ~60–150 KB (unas 15–30 veces más liviana).
 * Si el navegador no puede convertirla, sube la original (no rompe nada).
 *
 * Ubicación en el proyecto: src/utils/imagen.ts
 */
export async function comprimirImagen(file: File, maxLado = 800, calidad = 0.8): Promise<File> {
    if (!file.type.startsWith('image/')) return file
    try {
      // 'from-image' respeta la orientación de las fotos de celular (no salen giradas)
      const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
      const escala = Math.min(1, maxLado / Math.max(bitmap.width, bitmap.height))
      const ancho = Math.round(bitmap.width * escala)
      const alto = Math.round(bitmap.height * escala)
  
      const canvas = document.createElement('canvas')
      canvas.width = ancho
      canvas.height = alto
      const ctx = canvas.getContext('2d')
      if (!ctx) return file
      ctx.drawImage(bitmap, 0, 0, ancho, alto)
      bitmap.close()
  
      const aBlob = (tipo: string, q: number) => new Promise<Blob | null>(r => canvas.toBlob(r, tipo, q))
  
      // WebP; si el navegador no lo soporta (Safari antiguo), JPEG
      let blob = await aBlob('image/webp', calidad)
      let tipo = 'image/webp'
      if (!blob || blob.type !== 'image/webp') {
        blob = await aBlob('image/jpeg', 0.82)
        tipo = 'image/jpeg'
      }
      if (!blob || blob.size >= file.size) return file // ya era liviana: se deja igual
  
      return new File([blob], tipo === 'image/webp' ? 'foto.webp' : 'foto.jpg', { type: tipo })
    } catch {
      return file
    }
  }