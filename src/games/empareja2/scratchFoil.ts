// Both fields share the same logical width so the brush stays consistent on resize.
export const width = 640
export const prizeHeight = 160
const step = 16
type Point = { x: number; y: number }

// Count unique cells along a segment, even with sparse touch events. No pixel readback.
export function scratchStroke(cells: Set<number>, from: Point, to: Point, height: number, radius: number) {
  const dx = to.x - from.x, dy = to.y - from.y
  const lengthSquared = dx * dx + dy * dy
  for (let y = step / 2; y < height; y += step) {
    for (let x = step / 2; x < width; x += step) {
      const t = lengthSquared ? Math.max(0, Math.min(1, ((x - from.x) * dx + (y - from.y) * dy) / lengthSquared)) : 0
      if ((x - from.x - t * dx) ** 2 + (y - from.y - t * dy) ** 2 <= radius ** 2) cells.add(y * width + x)
    }
  }
  return cells.size * step * step / (width * height)
}

// The bounding box is axis-aligned. Undo the ticket rotation about the field's
// centre and use its projected width to account for the preview's scale.
export function foilCoordinates(rect: DOMRect, height: number, angle: number) {
  const cos = Math.cos(angle), sin = Math.sin(angle)
  const scale = (width * Math.abs(cos) + height * Math.abs(sin)) / rect.width
  return (point: Point) => {
    const dx = point.x - rect.left - rect.width / 2
    const dy = point.y - rect.top - rect.height / 2
    return {
      x: width / 2 + (dx * cos + dy * sin) * scale,
      y: height / 2 + (dy * cos - dx * sin) * scale,
    }
  }
}

export function erase(canvas: HTMLCanvasElement, cells: Set<number>, from: Point, to: Point, angle: number) {
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return 0
  const map = foilCoordinates(rect, canvas.height, angle)
  const a = map(from), b = map(to)
  const radius = canvas.height === prizeHeight ? 52 : 78
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.globalCompositeOperation = 'destination-out'
    ctx.lineWidth = radius * 2
    ctx.lineCap = 'round'
    ctx.beginPath()
    if (a.x === b.x && a.y === b.y) {
      // A zero-length stroke can leave the first contact invisible on mobile.
      ctx.fillStyle = '#000'
      ctx.arc(a.x, a.y, radius, 0, Math.PI * 2)
      ctx.fill()
    } else {
      ctx.moveTo(a.x, a.y)
      ctx.lineTo(b.x, b.y)
      ctx.stroke()
    }
    // Break up the perfect edge of the brush with short chips of foil.
    const samples = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 10) + 1
    for (let i = 1; i <= samples; i++) {
      const x = a.x + (b.x - a.x) * i / samples
      const y = a.y + (b.y - a.y) * i / samples
      for (let j = 0; j < 12; j++) {
        const angle = Math.random() * Math.PI * 2
        const r = radius + Math.random() * 9
        ctx.clearRect(x + Math.cos(angle) * r, y + Math.sin(angle) * r, 2 + Math.random() * 6, 3)
      }
    }
  }
  return scratchStroke(cells, a, b, canvas.height, radius)
}

export function paintFoil(canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const coins = canvas.height === prizeHeight
  const fill = (x: number, y: number, colors: string[]) => {
    const gradient = ctx.createLinearGradient(0, 0, x, y)
    colors.forEach((color, i) => gradient.addColorStop(i / (colors.length - 1), color))
    ctx.fillStyle = gradient
  }
  ctx.globalCompositeOperation = 'source-over'
  fill(width, canvas.height, ['#f2a019','#fff16c','#ffaa0b','#fffbc8','#ffca23','#e98602','#ffda27'])
  ctx.fillRect(0, 0, width, canvas.height)
  ctx.fillStyle = '#89440033'
  for (let y = 0; y < canvas.height; y += 7) {
    for (let x = y % 14 / 2; x < width; x += 7) ctx.fillRect(x, y, 2, 2)
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineJoin = 'round'
  ctx.strokeStyle = '#170900'
  for (let row = 0; row < (coins ? 1 : 3); row++) {
    for (let col = 0; col < (coins ? 4 : 3); col++) {
      ctx.save()
      ctx.translate((col + .5) * width / (coins ? 4 : 3), (row + .5) * canvas.height / (coins ? 1 : 3))
      if (coins) {
        ctx.beginPath()
        ctx.arc(0, 0, 67, 0, Math.PI * 2)
        ctx.lineWidth = 12
        ctx.stroke()
        fill(35, 60, ['#fff475','#ffb900','#ef7800'])
        ctx.fill()
        ctx.font = '1000 116px Arial, sans-serif'
        ctx.fillStyle = '#c80c00'
        ctx.fillText('?', 0, 7)
      } else {
        ctx.font = 'bold 168px Georgia, serif'
        ctx.lineWidth = 26
        ctx.strokeText('$', 3, 10)
        ctx.strokeText('$', 0, 3)
        fill(14, 64, ['#ffb500','#ffef65','#fff'])
        ctx.fillText('$', 0, 3)
      }
      ctx.restore()
    }
  }
}
