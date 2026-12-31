import { api } from '../../api/api'
import { MAX_IMAGE_BYTES, toPng } from '../../api/normalizeImage'

export const MAX_DRAFT_PAIRS = 1
export { MAX_IMAGE_BYTES }
export type PairVisibility = 'private' | 'shared'
export type DraftCharacter = { name: string; file: File | null; uploadId: string }
export type DraftPair = { id: string; characters: [DraftCharacter, DraftCharacter] }

export const newId = () => crypto.randomUUID().replace(/-/g, '')
export function newPair(): DraftPair {
  return { id: newId(), characters: [
    { name: '', file: null, uploadId: newId() },
    { name: '', file: null, uploadId: newId() },
  ] }
}

export function validateDrafts(pairs: DraftPair[]): string | null {
  if (pairs.length > MAX_DRAFT_PAIRS) return 'Solo se puede añadir una pareja por guardado.'
  for (const pair of pairs) {
    for (const character of pair.characters) {
      if (!character.name.trim() || character.name.trim().length > 80
        || Array.from(character.name).some(char => char.charCodeAt(0) < 32)) {
        return 'Cada personaje necesita un nombre de hasta 80 caracteres.'
      }
      if (!character.file) return 'Selecciona una imagen para cada personaje.'
      if (!['image/png', 'image/jpeg', 'image/webp'].includes(character.file.type)) return 'Las imágenes deben ser PNG, JPEG o WebP.'
      if (character.file.size < 1 || character.file.size > MAX_IMAGE_BYTES) return 'Cada imagen debe ocupar como máximo 5 MB.'
    }
  }
  return null
}

export async function uploadDrafts(gameId: string, pairs: DraftPair[], visibility: PairVisibility) {
  const uploaded: Array<Array<{ name: string; imageKey: string }>> = []
  for (const pair of pairs) {
    const characters: Array<{ name: string; imageKey: string }> = []
    for (const character of pair.characters) {
      if (!character.file) throw new Error('Falta una imagen de personaje.')
      const png = await toPng(character.file)
      const result = await api.post<{ ok: boolean; key: string; url: string; fields: Record<string, string> }>(
        `/v2/events/${encodeURIComponent(gameId)}/catalog`, { gameId, visibility, uploadId: character.uploadId, sizeBytes: png.size },
      )
      if (!result.ok || !result.key || !result.url || !result.fields) throw new Error('No se pudo preparar la subida.')
      if (visibility === 'private' && !result.key.endsWith(`/private/${character.uploadId}.png`)) {
        throw new Error('El catálogo privado no está disponible.')
      }
      const form = new FormData()
      Object.entries(result.fields).forEach(([key, value]) => form.append(key, value))
      form.append('file', png, 'character.png')
      const response = await fetch(result.url, { method: 'POST', body: form })
      if (!response.ok) throw new Error('No se pudo subir la imagen del personaje.')
      characters.push({ name: character.name.trim(), imageKey: result.key })
    }
    uploaded.push(characters)
  }
  return uploaded
}
