/** Enlaces públicos (carta por QR). Usa VITE_PUBLIC_URL al publicar; en local, la dirección actual. */
export const urlBase = (): string => (import.meta.env.VITE_PUBLIC_URL || window.location.origin).replace(/\/+$/, '')

/** /carta/<negocio> o /carta/<negocio>/m/<código de mesa> */
export const urlCarta = (slug: string, tokenMesa?: string | null): string =>
  `${urlBase()}/carta/${slug}${tokenMesa ? `/m/${tokenMesa}` : ''}`

/** Imagen PNG (data URL) del código QR de un texto. Carga la librería solo cuando se usa. */
export async function qrDataUrl(texto: string, tamano = 512): Promise<string> {
  const QRCode = (await import('qrcode')).default
  return QRCode.toDataURL(texto, { width: tamano, margin: 1, errorCorrectionLevel: 'M' })
}
