export const MAX_IMAGE_BYTES = 5 * 1024 * 1024

export async function toPng(file: File): Promise<Blob> {
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
    throw new Error('Las imágenes deben ser PNG, JPEG o WebP.')
  }
  if (file.size < 1 || file.size > MAX_IMAGE_BYTES) {
    throw new Error('Cada imagen debe ocupar como máximo 5 MB.')
  }
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('No se pudo leer la imagen.'))
      image.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight || image.naturalWidth > 4096 || image.naturalHeight > 4096) {
      throw new Error('Las imágenes deben tener dimensiones de hasta 4096 × 4096 píxeles.')
    }
    const canvas = document.createElement('canvas')
    const scale = Math.min(1, 1024 / Math.max(image.naturalWidth, image.naturalHeight))
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('No se pudo procesar la imagen.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
    if (!png || !png.size || png.size > MAX_IMAGE_BYTES) throw new Error('No se pudo procesar la imagen dentro del límite de 5 MB.')
    return png
  } finally {
    URL.revokeObjectURL(url)
  }
}
