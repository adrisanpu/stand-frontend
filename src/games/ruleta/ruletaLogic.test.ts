import { describe, expect, it } from 'vitest'
import {
  DEFAULT_RULETA_CONFIG,
  isRuletaAssignment,
  isRuletaConfig,
  isRuletaResult,
  pickPreviewRuletaSpin,
  publicRuletaConfig,
  ruletaSegments,
} from './ruletaLogic'

describe('ruletaLogic', () => {
  it('validates panels, sharedPrizeId, and prizeReservations', () => {
    expect(isRuletaConfig(DEFAULT_RULETA_CONFIG)).toBe(true)
    expect(isRuletaConfig({
      panels: [
        { id: 'p1', label: 'Camiseta', color: '#B91C1C', count: 2, sharedPrizeId: 'shirt' },
        { id: 'p2', label: 'Camiseta x2', color: '#111827', count: 1, sharedPrizeId: 'shirt' },
        { id: 'p3', label: 'Sigue jugando', color: '#15803D', count: 3 },
      ],
      prizeReservations: { shirt: 5 },
    })).toBe(true)

    // Rejects orphan prizeReservations not referenced by any panel
    expect(isRuletaConfig({
      panels: [{ id: 'p1', label: 'Rojo', color: '#B91C1C', count: 1 }],
      prizeReservations: { ghost: 2 },
    })).toBe(false)

    // Rejects negative reservations or total weight > 360
    expect(isRuletaConfig({
      panels: [{ id: 'p1', label: 'Premio', count: 1, sharedPrizeId: 'shirt' }],
      prizeReservations: { shirt: -1 },
    })).toBe(false)
    expect(isRuletaConfig({
      panels: [{ id: 'p1', label: 'A', count: 361 }],
    })).toBe(false)
  })

  it('strips sharedPrizeId and prizeReservations in publicRuletaConfig', () => {
    const pub = publicRuletaConfig({
      panels: [{ id: 'p1', label: 'Premio', color: '#B91C1C', count: 2, sharedPrizeId: 'shirt' }],
      prizeReservations: { shirt: 3 },
    })
    expect(pub).toEqual({
      panels: [{ id: 'p1', label: 'Premio', color: '#B91C1C', count: 2 }],
    })
    expect('prizeReservations' in pub).toBe(false)
    expect('sharedPrizeId' in pub.panels[0]).toBe(false)
  })

  it('validates results and assignments strictly', () => {
    const segs = ruletaSegments(DEFAULT_RULETA_CONFIG)
    const validResult = {
      panel: segs[0],
      index: 0,
      configSnapshot: DEFAULT_RULETA_CONFIG,
      spunAt: '2026-04-01T12:00:00.000Z',
    }
    expect(isRuletaResult(validResult)).toBe(true)
    expect(isRuletaResult({ ...validResult, index: 99 })).toBe(false)

    expect(isRuletaAssignment({
      gameType: 'RULETA',
      playerId: 7,
      displayName: 'Alex',
      result: validResult,
    })).toBe(true)
    expect(isRuletaAssignment({
      gameType: 'RULET4',
      playerId: 7,
      displayName: 'Alex',
      result: null,
    })).toBe(false)
  })

  it('excludes exhausted prize panels in preview selection and returns NoPrizesAvailable when none remain', () => {
    const cfg = {
      panels: [
        { id: 'p1', label: 'Agotado', color: '#B91C1C', count: 5, sharedPrizeId: 'empty' },
        { id: 'p2', label: 'Disponible', color: '#15803D', count: 2, sharedPrizeId: 'avail' },
      ],
      prizeReservations: { empty: 0, avail: 1 },
    }
    const picked = pickPreviewRuletaSpin(cfg, { empty: 0, avail: 1 }, () => 0.1)
    expect(picked.ok).toBe(true)
    if (picked.ok) {
      expect(picked.wonPrizeId).toBe('avail')
      expect(picked.result.panel.id).toBe('p2')
      expect(picked.result.index).toBe(5)
    }

    const exhausted = pickPreviewRuletaSpin(cfg, { empty: 0, avail: 0 }, () => 0.5)
    expect(exhausted).toEqual({ ok: false, code: 'NoPrizesAvailable' })
  })
})
