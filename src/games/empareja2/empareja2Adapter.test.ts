import { beforeEach, describe, expect, it, vi } from 'vitest'
import { PublicApiError, publicApi } from '../../api/publicApi'
import { savePlayerSession, loadAssignment } from '../../core/participant/playerSession'
import {
  createLocalEmpareja2PreviewAdapter,
  deriveEmpareja2PrizeOutcome,
  fetchEmpareja2CatalogPage,
  validateEmpareja2Pair,
} from './empareja2Adapter'

vi.mock('../../api/publicApi', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/publicApi')>()
  return {
    ...actual,
    publicApi: {
      ...actual.publicApi,
      getEmpareja2Catalog: vi.fn(),
      getPlayer: vi.fn(),
      validate: vi.fn(),
    },
  }
})

describe('empareja2Adapter', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    sessionStorage.clear()
  })

  it('sanitizes public catalog pages to names and imageUrls only', async () => {
    vi.mocked(publicApi.getEmpareja2Catalog).mockResolvedValue({
      ok: true,
      pairs: [
        {
          characters: [
            { name: '  Sol  ', imageUrl: 'https://cdn.test/sol.png' },
            { name: 'Luna', imageUrl: null },
          ],
        },
        {
          characters: [{ name: 'Incomplete', imageUrl: null }] as unknown as [{ name: string; imageUrl: string | null }, { name: string; imageUrl: string | null }],
        },
      ],
      total: 1,
      offset: 0,
      limit: 6,
      hasMore: false,
      expiresIn: 600,
    })

    const page = await fetchEmpareja2CatalogPage({ gameId: 'GAME1234', offset: 0, limit: 6 })
    expect(publicApi.getEmpareja2Catalog).toHaveBeenCalledWith('GAME1234', { offset: 0, limit: 6 })
    expect(page.pairs).toEqual([
      {
        characters: [
          { name: 'Sol', imageUrl: 'https://cdn.test/sol.png' },
          { name: 'Luna', imageUrl: null },
        ],
      },
    ])
    expect(page.expiresIn).toBe(600)
  })

  it('derives verifiable backend prize outcomes without local guesswork', () => {
    expect(deriveEmpareja2PrizeOutcome({
      ok: true, gameId: 'G1', gameType: 'EMPAREJA2', playerToken: 't',
      assignment: { playerId: 1, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 1000, validated: false },
      prizes: [],
    })).toBe('not_applicable')

    expect(deriveEmpareja2PrizeOutcome({
      ok: true, gameId: 'G1', gameType: 'EMPAREJA2', playerToken: 't',
      assignment: { playerId: 1, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 1000, validated: false },
      prizes: [],
      prizeCatalog: { validation: { name: 'Camiseta', limit: 10 } },
    })).toBe('pending')

    expect(deriveEmpareja2PrizeOutcome({
      ok: true, gameId: 'G1', gameType: 'EMPAREJA2', playerToken: 't',
      assignment: { playerId: 1, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 1000, validated: true },
      prizes: [{ kind: 'validation', token: 'tok', delivered: false }],
    })).toBe('won')

    expect(deriveEmpareja2PrizeOutcome({
      ok: true, gameId: 'G1', gameType: 'EMPAREJA2', playerToken: 't',
      assignment: { playerId: 1, characterId: 1, characterName: 'Sol', partnerCharacterName: 'Luna', validationCode: 1000, validated: true },
      prizes: [],
      prizeUnavailable: [{ condition: 'validation', reason: 'global_stock_exhausted' }],
    })).toBe('lost')
  })

  it('validates pair codes and recovers server-confirmed validation after dropped responses', async () => {
    const pair = {
      playerId: 7, characterId: 1, characterName: 'Sol',
      partnerCharacterName: 'Luna', validationCode: 5678, validated: false,
    }
    savePlayerSession('GAME1', 'tok', pair)

    // Missing partner code never hits API
    const missing = await validateEmpareja2Pair({
      gameId: 'GAME1', playerToken: 'tok', ownCode: '5678', partnerCode: ' ', language: 'es',
    })
    expect(missing.ok).toBe(false)
    expect(publicApi.validate).not.toHaveBeenCalled()

    // Wrong pair returns server feedback
    vi.mocked(publicApi.validate).mockResolvedValueOnce({
      valid: false, gameId: 'GAME1', message: 'No sois la pareja correcta.',
    })
    const wrong = await validateEmpareja2Pair({
      gameId: 'GAME1', playerToken: 'tok', ownCode: '5678', partnerCode: '9999', language: 'es',
    })
    expect(wrong).toEqual({
      ok: false,
      feedback: { kind: 'wrong_pair', message: 'No sois la pareja correcta.' },
    })

    // Ambiguous 500 where backend actually persisted validation recovers via getPlayer
    vi.mocked(publicApi.validate).mockRejectedValueOnce(new PublicApiError('Gateway timeout', 504))
    vi.mocked(publicApi.getPlayer).mockResolvedValueOnce({
      ok: true, gameId: 'GAME1', gameType: 'EMPAREJA2', playerToken: 'tok',
      assignment: { ...pair, validated: true },
      prizes: [{ kind: 'validation', token: 'prize-tok', delivered: false }],
    })
    const recovered = await validateEmpareja2Pair({
      gameId: 'GAME1', playerToken: 'tok', ownCode: '5678', partnerCode: '1234', language: 'es',
    })
    expect(recovered.ok).toBe(true)
    if (recovered.ok) {
      expect(recovered.recoveredFromServer).toBe(true)
      expect(recovered.refreshed?.prizeOutcome).toBe('won')
    }
    expect(loadAssignment('GAME1')).toMatchObject({ validated: true })
  })

  it('supports local admin preview validation without network calls', () => {
    const adapter = createLocalEmpareja2PreviewAdapter()
    expect(adapter.ownCode).toBe(1000)
    expect(adapter.expectedPartnerCode).toBe('1001')
    expect(adapter.getCatalogPairs().length).toBeGreaterThanOrEqual(2)

    expect(adapter.validate('1002', 'ok', 'es')).toMatchObject({
      ok: false,
      feedback: { kind: 'wrong_pair', message: expect.stringContaining('no es el de tu pareja') },
    })
    expect(adapter.validate('1001', 'ok', 'es')).toEqual({ ok: true })
    expect(adapter.validate('1001', 'network', 'es')).toMatchObject({
      ok: false,
      feedback: { kind: 'network' },
    })
    expect(adapter.validate('1001', 'ambiguous', 'en')).toMatchObject({
      ok: false,
      feedback: { kind: 'ambiguous' },
    })
    expect(publicApi.validate).not.toHaveBeenCalled()
    expect(publicApi.getEmpareja2Catalog).not.toHaveBeenCalled()
  })
})
