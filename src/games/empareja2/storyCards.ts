import type { Empareja2CatalogPair, Empareja2CharacterCard } from './empareja2Types'

export function encounterClip(pair: Empareja2CatalogPair) {
  return encounterForNames(pair.characters[0].name, pair.characters[1].name)
}

// The second cut opens on the partner's portrait, then joins the same scene.
const encounterClips: Partial<Record<number, [string, string?]>> = {
  5: ['burbujas', 'burbujas-2'],
  6: ['montana', 'montana-2'],
  9: ['queso', 'queso-2'],
  10: ['mansion', 'mansion-2'],
  11: ['chispa', 'chispa-2'],
  12: ['aldea', 'aldea-2'],
  25: ['verona'],
  31: ['galia', 'galia-2'],
  34: ['mancha'],
}

export function encounterForNames(first: string, second: string) {
  const { row } = findArtwork({ characters: [{ name: first }, { name: second }] })
  if (!row) return null
  const clips = encounterClips[row[0]]
  if (!clips) return null
  return normalize(first) === normalize(row[2]) && clips[1] ? clips[1] : clips[0]
}

// Stable artwork IDs. Match both names, never the position in an event's selection.
// Optional scales frame the original transparent characters over a shared scene.
type Frame = [scale: number, x?: number, y?: number]
export const artwork: [number, string, string, Frame?, Frame?][] = [
  [1, 'Mario', 'Luigi', [1.03], [1.73, -35, 3]],
  [2, 'Shrek', 'Fiona', [1.28], [2.28, -35, 7]],
  [3, 'Woody', 'Buzz Lightyear', [1.92, -38, -40], [1.97, 40]],
  [4, 'Sullivan', 'Mike Wazowski', [1.56, 10, -68], [2.12]],
  [5, 'Bob Esponja', 'Patricio Estrella'],
  [6, 'Phineas', 'Ferb'],
  [7, 'Timón', 'Pumba', [1.47, 60], [1.02, -59]],
  [8, 'Lilo', 'Stitch', [1.28, 12], [1.04]],
  [9, 'Tom', 'Jerry'],
  [10, 'Shaggy', 'Scooby-Doo'],
  [11, 'Ash Ketchum', 'Pikachu'],
  [12, 'Naruto', 'Sasuke'],
  [13, 'Mickey Mouse', 'Minnie Mouse', [1.16], [1.45, 28]],
  [14, 'Batman', 'Robin', [2.12]],
  [15, 'Joker', 'Harley Quinn', [1.85, -61, -9], [1.4, -26, -8]],
  [16, 'Harry Potter', 'Hermione Granger', [1.63, 10], [1.79, -16]],
  [17, 'Ron Weasley', 'Hagrid', [1.91, 48]],
  [18, 'Spider-Man', 'Peter Parker', [1.32], [2.08, 60]],
  [19, 'Han Solo', 'Chewbacca', [2.25, 28, -35], [2.08, 28, -15]],
  [20, 'R2-D2', 'C-3PO', [1], [1.87]],
  [21, 'Ross', 'Rachel', [2.04, -8], [2.65, -12, -121]],
  [22, 'Sheldon Cooper', 'Amy Farrah Fowler', [1.04], [1.68, 0, -28]],
  [23, 'Tokio', 'Río', [1.67, -38], [1.53, -8, -20]],
  [24, 'Barbie', 'Ken'],
  [25, 'Romeo', 'Julieta'],
  [26, 'Jack', 'Rose', [1.62, -6], [1.58, 12, 0]],
  [27, 'Bella', 'Bestia'],
  [28, 'Aladdín', 'Jasmín', [2.04], [1.95, -44, 8]],
  [29, 'Peter Pan', 'Campanilla', [2.56, -18, -256]],
  [30, 'Simba', 'Nala', [.92, 24], [2.1, -128, 28]],
  [31, 'Asterix', 'Obelix'],
  [32, 'Mortadelo', 'Filemón'],
  [33, 'Marty McFly', 'Doc Brown', [1.68, -46, -31], [1.06, 0, -24]],
  [34, 'Don Quijote', 'Sancho Panza'],
  [35, 'Rufián', 'Vito Quiles', [2.04, 52], [1.15, 0, -26]],
  [36, 'Parrales', 'Antonio Recio', [1.97, 63, -18], [1.95, 10, -23]],
  [37, 'Alaska', 'Mario Vaquerizo', [1.15, 0, -6], [1.31, 0, -48]],
  [38, 'Kim Kardashian', 'Kanye West', [1.65, 0, -20], [1, 0, 0]],
  [39, 'Nico Williams', 'Lamine Yamal', [1.35, -4], [2.02, 40, 15]],
  [40, 'Shakira', 'Gerard Piqué', [2.1, 23], [1.91, -28, -58]],
  [41, 'Iniesta', 'Xavi', [3.04, -77, -9], [1.25, 16, -24]],
  [42, 'Vegetta777', 'Willyrex', [2.27, 62, -37], [1.22, -9, -50]],
]

const base = '/games/empareja2/portraits/'
const restored = new Set([28, 34, 36, 47, 48, 49, 50, 53, 54, 58, 63, 64])
const normalize = (value: string) => value.trim().normalize('NFC').toLowerCase()

export function illustratedPair(pair: Empareja2CatalogPair): Empareja2CatalogPair {
  // Only the art preview substitutes Mary Jane for Peter Parker.
  const [a, b] = pair.characters
  const previewCard = (card: Empareja2CharacterCard, other: Empareja2CharacterCard) =>
    normalize(card.name) === 'peter parker' && normalize(other.name) === 'spider-man'
      ? { name: 'Mary Jane Watson' } : card
  return participantPair({ characters: [previewCard(a, b), previewCard(b, a)] })
}

function findArtwork(pair: Empareja2CatalogPair) {
  const names = pair.characters.map(c => normalize(c.name))
  // Both variants use the same artwork ID, but have different portraits.
  const maryJane = names.indexOf('mary jane watson')
  if (maryJane !== -1) names[maryJane] = 'peter parker'
  const row = artwork.find(([, a, b]) => names.includes(normalize(a)) && names.includes(normalize(b)))
  return { row, maryJane }
}

// A preview link can narrow an event's verified catalog, never add missing pairs.
// Use stable artwork IDs, since the server can return a different order each time.
export function previewSelection(verified: Empareja2CatalogPair[], selection: string | null) {
  if (selection === null) return verified.map(illustratedPair)
  const available = new Map<number, Empareja2CatalogPair>()
  for (const pair of verified) {
    const { row } = findArtwork(pair)
    if (row && !available.has(row[0])) available.set(row[0], pair)
  }
  const ids = new Set(selection.split(',').filter(id => /^\d+$/.test(id)).map(Number))
  return [...ids].flatMap(id => {
    const pair = available.get(id)
    return pair ? [illustratedPair(pair)] : []
  })
}

export function participantPair(pair: Empareja2CatalogPair): Empareja2CatalogPair {
  const { row, maryJane } = findArtwork(pair)
  if (!row) return pair
  const [id, a, , firstFrame, secondFrame] = row
  const portrait = (card: Empareja2CharacterCard) => {
    const first = normalize(card.name) === normalize(a)
    const asset = 2 * id - Number(first)
    const hd = restored.has(asset) && (asset !== 36 || maryJane !== -1)
    const frame = first ? firstFrame : secondFrame
    if (!hd && frame) {
      return { ...card, illustrated: true, sceneUrl: base + 'scene-' + id + '.webp', portraitFrame: frame }
    }
    const imageUrl = base + (hd ? 'hd-' : 'portrait-') + asset + '.webp'
    return { ...card, illustrated: true, imageUrl, fallbackUrl: card.imageUrl }
  }
  return { characters: [portrait(pair.characters[0]), portrait(pair.characters[1])] }
}

// All art is laid out in a 512 × 512 square in both the gallery and the 3D scene.
export function paintPortrait(ctx: CanvasRenderingContext2D, card: Empareja2CharacterCard | null,
  image: HTMLImageElement | null, scene: HTMLImageElement | null, foregroundOnly = false) {
  ctx.save()
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.beginPath()
  ctx.rect(0, 0, 512, 512)
  ctx.clip()
  if (foregroundOnly) ctx.clearRect(0, 0, 512, 512)
  else {
    ctx.fillStyle = '#303036'
    ctx.fillRect(0, 0, 512, 512)
    if (scene) ctx.drawImage(scene, 0, 0, 512, 512)
  }
  if (image?.naturalWidth && image.naturalHeight) {
    const [factor, x = 0, y = 0] = card?.portraitFrame ?? [1]
    const scale = 512 * factor / Math.max(image.naturalWidth, image.naturalHeight)
    const w = image.naturalWidth * scale, h = image.naturalHeight * scale
    if (scene) {
      ctx.shadowColor = '#120e1959'
      ctx.shadowBlur = 13
      ctx.shadowOffsetY = 8
    }
    ctx.drawImage(image, (512 - w) / 2 + x, scene ? Math.max(26, 512 - h) + y : (512 - h) / 2, w, h)
  }
  ctx.restore()
}

export function paintStoryCard(canvas: HTMLCanvasElement, card: Empareja2CharacterCard | null,
  role: string, image: HTMLImageElement | null, left: boolean, loading: string, scene: HTMLImageElement | null) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  const w = canvas.width, h = canvas.height, cx = w / 2
  const accent = left ? '#ff992e' : '#f7f6f2'
  ctx.clearRect(0, 0, w, h)
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(0, 0, w, h, 42)
  ctx.clip()
  ctx.fillStyle = '#141416'
  ctx.fillRect(0, 0, w, h)
  ctx.save()
  ctx.translate(0, 77)
  paintPortrait(ctx, card, image, scene)
  ctx.restore()
  const fade = ctx.createLinearGradient(0, 494, 0, 590)
  fade.addColorStop(0, '#14141600')
  fade.addColorStop(1, '#141416')
  ctx.fillStyle = fade
  ctx.fillRect(0, 494, w, 98)
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = accent
  ctx.font = 'bold 31px "Space Grotesk", "Segoe UI", sans-serif'
  ctx.fillText(role.toUpperCase(), cx, 41, w - 164)
  for (const x of [51, w-51]) {
    ctx.beginPath()
    ctx.arc(x, 40, 7, 0, 2 * Math.PI)
    ctx.fill()
  }
  ctx.fillStyle = '#fff'
  ctx.font = 'bold 51px "Space Grotesk", "Segoe UI", sans-serif'
  ctx.fillText(card?.name || loading, cx, 620, w - 56)
  ctx.fillStyle = accent
  ctx.fillRect(cx - 36, 669, 72, 5)
  ctx.strokeStyle = accent
  ctx.lineWidth = 9
  ctx.beginPath()
  ctx.roundRect(5, 5, w - 10, h - 10, 39)
  ctx.stroke()
  ctx.restore()
}
