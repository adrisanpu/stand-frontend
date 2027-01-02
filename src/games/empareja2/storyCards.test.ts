import { expect, it } from 'vitest'
import { artwork, illustratedPair, participantPair, encounterClip, previewDemo } from './storyCards'

const makeCard = (name: string) => ({ name, imageUrl: 'blob:' + name })

it('keeps event order and matches the scene and framing to each character', () => {
  const luigi = makeCard(' Luigi ')
  const mario = makeCard('MARIO')
  const [a, b] = illustratedPair({ characters: [luigi, mario] }).characters
  expect(a.sceneUrl).toBe('/games/empareja2/portraits/scene-1.webp')
  expect(a.sceneUrl).toBe(b.sceneUrl)
  expect(a.imageUrl).toBe(luigi.imageUrl)
  expect(a.portraitFrame![0]).toBeGreaterThan(b.portraitFrame![0])
  expect(illustratedPair({ characters: [mario, makeCard('Otro')] }).characters[0]).toBe(mario)
})

it('uses a matching foreground and background or a finished portrait for every card', () => {
  expect(artwork).toHaveLength(42)
  for (const [id, left, right] of artwork) {
    const originals = [makeCard(left), makeCard(right)] as [ReturnType<typeof makeCard>, ReturnType<typeof makeCard>]
    illustratedPair({characters: originals}).characters.forEach((card, i) => {
      if (card.sceneUrl) {
        expect(card.sceneUrl).toBe('/games/empareja2/portraits/scene-' + id + '.webp')
        expect(card.imageUrl).toBe(originals[i].imageUrl)
        expect(card.portraitFrame).toBeDefined()
      } else {
        expect(card.imageUrl).toMatch(/\/(hd|portrait)-\d+\.webp$/)
      }
    })
  }
})

it('preserves the original photos of the cast and the unmodified event assignment', () => {
  const [a,b] = illustratedPair({characters: [makeCard('Parrales'),makeCard('Antonio Recio')]}).characters
  expect(a.imageUrl).toBe('blob:Parrales')
  expect(b.imageUrl).toBe('blob:Antonio Recio')
  expect(b.sceneUrl).toBe(a.sceneUrl)
  const peter = makeCard('Peter Parker')
  const [mj] = illustratedPair({characters:[peter,makeCard('Spider-Man')]}).characters
  expect(mj.name).toBe('Mary Jane Watson')
  expect(mj.imageUrl).toMatch(/hd-36\.webp$/)
  expect(peter.name).toBe('Peter Parker')
})

it('preserves both server names and only shows Mary Jane for her own assignment', () => {
  const spider = makeCard('Spider-Man')
  const peter = makeCard('Peter Parker')
  const mary = makeCard('Mary Jane Watson')
  const [partner, self] = participantPair({characters: [spider, peter]}).characters
  expect(self).toMatchObject(peter)
  expect(self.sceneUrl).toBe(partner.sceneUrl)
  expect(self.sceneUrl).toContain('scene-18.webp')
  const [mj] = participantPair({characters: [mary, spider]}).characters
  expect(mj).toMatchObject({ name: mary.name, fallbackUrl: mary.imageUrl })
  expect(mj.imageUrl).toMatch(/hd-36\.webp$/)
  const custom = { characters: [mary, makeCard('Otro')] as [typeof mary, typeof mary] }
  expect(participantPair(custom)).toBe(custom)
})

it.each([
  ['Bob Esponja', 'Patricio Estrella', 'burbujas'],
  ['Phineas', 'Ferb', 'montana'],
  ['Tom', 'Jerry', 'queso'],
  ['Shaggy', 'Scooby-Doo', 'mansion'],
  ['Ash Ketchum', 'Pikachu', 'chispa'],
  ['Naruto', 'Sasuke', 'aldea'],
  ['Asterix', 'Obelix', 'galia'],
])('keeps the %s and %s demo link and turns the cards on both phones', (a, b, clip) => {
  expect(previewDemo({ characters: [makeCard(a), makeCard(b)] })).toBe(clip)
  expect(encounterClip({ characters: [makeCard(a), makeCard(b)] })).toBeNull()
  expect(encounterClip({ characters: [makeCard(b), makeCard(a.toUpperCase())] })).toBeNull()
})

it('selects encounter videos only when both characters match', () => {
  expect(encounterClip({ characters: [makeCard('Tom'), makeCard('Pikachu')] })).toBeNull()
  expect(encounterClip({characters:[makeCard('Julieta'),makeCard('Romeo')]})).toBe('verona')
  expect(encounterClip({characters:[makeCard('Sancho Panza'),makeCard('Julieta')]})).toBeNull()
})
