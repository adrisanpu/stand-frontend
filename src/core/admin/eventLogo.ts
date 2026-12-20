export const MIN_EVENT_LOGO_EDGE = 960

export async function validateEventLogo(file: File): Promise<void> {
  const url = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('invalid'))
      image.src = url
    })
    if (!image.naturalWidth || !image.naturalHeight) throw new Error('invalid')
    if (file.type !== 'image/svg+xml' && Math.max(image.naturalWidth, image.naturalHeight) < MIN_EVENT_LOGO_EDGE) {
      throw new Error('dimensions')
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}
