export function createCrossBackground(canvas: HTMLCanvasElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('CROSS background canvas unavailable')

  canvas.width = 108
  canvas.height = 192

  return (source: HTMLCanvasElement) => {
    context.drawImage(source, 0, 0, canvas.width, canvas.height)
  }
}
