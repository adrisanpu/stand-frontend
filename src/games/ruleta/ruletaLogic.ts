export type RuletaPanelConfig = {
  id: string
  label: string
  color?: string
  count: number
  sharedPrizeId?: string
}

export type RuletaSettings = {
  panels: RuletaPanelConfig[]
  prizeReservations?: Record<string, number>
}

export type RuletaResult = {
  panel: RuletaPanelConfig
  index: number
  configSnapshot: RuletaSettings
  spunAt: string
}

export type RuletaAssignment = {
  gameType: 'RULETA'
  playerId: number
  displayName: string
  profilePicUrl?: string | null
  validationCode?: number | null
  validated?: boolean
  result: RuletaResult | null
}

export const DEFAULT_RULETA_CONFIG: RuletaSettings = {
  panels: [
    { id: '1', label: 'Rojo', color: '#B91C1C', count: 4 },
    { id: '2', label: 'Negro', color: '#111827', count: 4 },
    { id: '3', label: 'Verde', color: '#15803D', count: 1 },
  ],
}

export const MAX_RULETA_PANELS = 32
export const MAX_RULETA_TOTAL_WEIGHT = 360

export function isRuletaConfig(value: unknown): value is RuletaSettings {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Record<string, unknown>
  if (Object.keys(record).some((key) => key !== 'panels' && key !== 'prizeReservations')) return false
  if (!Array.isArray(record.panels) || record.panels.length < 1 || record.panels.length > MAX_RULETA_PANELS) {
    return false
  }
  const ids = new Set<string>()
  const referencedPrizes = new Set<string>()
  let total = 0
  for (const panel of record.panels) {
    if (!panel || typeof panel !== 'object' || Array.isArray(panel)) return false
    const p = panel as Record<string, unknown>
    if (
      Object.keys(p).some((key) => !['id', 'label', 'color', 'count', 'sharedPrizeId'].includes(key))
      || typeof p.id !== 'string' || !/^[A-Za-z0-9_-]{1,64}$/.test(p.id) || ids.has(p.id)
      || typeof p.label !== 'string' || !p.label.trim() || p.label.trim().length > 80
      || (p.color !== undefined && (typeof p.color !== 'string' || !/^#[0-9A-Fa-f]{6}$/.test(p.color)))
      || typeof p.count !== 'number' || !Number.isInteger(p.count) || p.count < 1 || p.count > MAX_RULETA_TOTAL_WEIGHT
    ) {
      return false
    }
    if (p.sharedPrizeId !== undefined) {
      if (typeof p.sharedPrizeId !== 'string' || !p.sharedPrizeId.trim() || p.sharedPrizeId.trim().length > 80) {
        return false
      }
      referencedPrizes.add(p.sharedPrizeId.trim())
    }
    ids.add(p.id)
    total += p.count
  }
  if (total > MAX_RULETA_TOTAL_WEIGHT) return false
  if (record.prizeReservations !== undefined) {
    if (!record.prizeReservations || typeof record.prizeReservations !== 'object' || Array.isArray(record.prizeReservations)) {
      return false
    }
    for (const [pid, qty] of Object.entries(record.prizeReservations as Record<string, unknown>)) {
      if (!referencedPrizes.has(pid)) return false
      if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 0 || qty > 1_000_000) return false
    }
  }
  return true
}

export function publicRuletaConfig(config: RuletaSettings): { panels: Array<Omit<RuletaPanelConfig, 'sharedPrizeId'>> } {
  return {
    panels: config.panels.map(({ id, label, color, count }) => ({
      id,
      label,
      ...(color ? { color } : {}),
      count,
    })),
  }
}

export function ruletaSegments(config: RuletaSettings): RuletaPanelConfig[] {
  return config.panels.flatMap((panel) => Array.from({ length: panel.count }, () => panel))
}

export function isRuletaResult(value: unknown): value is RuletaResult {
  if (!value || typeof value !== 'object'
    || !('configSnapshot' in value) || !isRuletaConfig(value.configSnapshot)
    || !('index' in value) || typeof value.index !== 'number' || !Number.isInteger(value.index)
    || !('spunAt' in value) || typeof value.spunAt !== 'string' || !Number.isFinite(Date.parse(value.spunAt))
    || !('panel' in value) || !value.panel || typeof value.panel !== 'object') return false
  const selected = ruletaSegments(value.configSnapshot)[value.index]
  const panel = value.panel as Record<string, unknown>
  return selected !== undefined
    && panel.id === selected.id
    && panel.label === selected.label
    && panel.count === selected.count
    && panel.color === selected.color
}

export function isRuletaAssignment(value: unknown): value is RuletaAssignment {
  return !!value && typeof value === 'object' && 'gameType' in value && value.gameType === 'RULETA'
    && 'playerId' in value && typeof value.playerId === 'number' && Number.isInteger(value.playerId) && value.playerId > 0
    && 'displayName' in value && typeof value.displayName === 'string'
    && 'result' in value && (value.result === null || isRuletaResult(value.result))
}

export type PreviewSpinSelection =
  | { ok: true; result: RuletaResult; wonPrizeId: string | null }
  | { ok: false; code: 'NoPrizesAvailable' }

/**
 * Local weighted selection used solely in isolated admin/public previews.
 * Mirrors server rules: excludes prize-linked panels with 0 remaining reservation
 * and recalculates probability among eligible panels without altering visual segments.
 */
export function pickPreviewRuletaSpin(
  config: RuletaSettings,
  remainingByPrizeId: Record<string, number>,
  randomFn: () => number = Math.random,
): PreviewSpinSelection {
  const pub = publicRuletaConfig(config)
  const eligible: Array<{ panel: RuletaPanelConfig; segmentIndices: number[] }> = []
  let offset = 0
  for (const panel of config.panels) {
    const indices = Array.from({ length: panel.count }, (_, i) => offset + i)
    offset += panel.count
    if (panel.sharedPrizeId) {
      const remaining = remainingByPrizeId[panel.sharedPrizeId]
      if (typeof remaining === 'number' && remaining <= 0) continue
    }
    eligible.push({ panel, segmentIndices: indices })
  }
  const totalWeight = eligible.reduce((sum, entry) => sum + entry.segmentIndices.length, 0)
  if (totalWeight <= 0) {
    return { ok: false, code: 'NoPrizesAvailable' }
  }
  const pick = Math.min(totalWeight - 1, Math.floor(Math.max(0, randomFn()) * totalWeight))
  let cursor = 0
  for (const entry of eligible) {
    if (pick < cursor + entry.segmentIndices.length) {
      const index = entry.segmentIndices[pick - cursor]
      const { sharedPrizeId, ...publicPanel } = entry.panel
      return {
        ok: true,
        wonPrizeId: sharedPrizeId ?? null,
        result: {
          panel: publicPanel,
          index,
          configSnapshot: pub,
          spunAt: new Date().toISOString(),
        },
      }
    }
    cursor += entry.segmentIndices.length
  }
  return { ok: false, code: 'NoPrizesAvailable' }
}
