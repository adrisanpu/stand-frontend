export const PRIZE_MODEL_IDS = [
  'chupito',
  'cubata',
  'camiseta',
  'vale_descuento',
  'entrada',
] as const

export type PrizeModelId = (typeof PRIZE_MODEL_IDS)[number]

export interface PrizeModelMeta {
  id: PrizeModelId
  labelEs: string
  labelEn: string
  glbUrl: string
  previewUrl: string
}

export const PRIZE_MODELS: readonly PrizeModelMeta[] = [
  {
    id: 'chupito',
    labelEs: 'Chupito',
    labelEn: 'Shot glass',
    glbUrl: '/prizes/models/chupito.glb',
    previewUrl: '/prizes/previews/chupito.png',
  },
  {
    id: 'cubata',
    labelEs: 'Cubata',
    labelEn: 'Mixed drink',
    glbUrl: '/prizes/models/cubata.glb',
    previewUrl: '/prizes/previews/cubata.png',
  },
  {
    id: 'camiseta',
    labelEs: 'Camiseta',
    labelEn: 'T-shirt',
    glbUrl: '/prizes/models/camiseta.glb',
    previewUrl: '/prizes/previews/camiseta.png',
  },
  {
    id: 'vale_descuento',
    labelEs: 'Vale descuento',
    labelEn: 'Discount voucher',
    glbUrl: '/prizes/models/vale_descuento.glb',
    previewUrl: '/prizes/previews/vale_descuento.png',
  },
  {
    id: 'entrada',
    labelEs: 'Entrada',
    labelEn: 'Ticket',
    glbUrl: '/prizes/models/entrada.glb',
    previewUrl: '/prizes/previews/entrada.png',
  },
] as const

const MODEL_BY_ID = new Map<string, PrizeModelMeta>(PRIZE_MODELS.map((m) => [m.id, m]))

export function isPrizeModelId(value: unknown): value is PrizeModelId {
  return typeof value === 'string' && MODEL_BY_ID.has(value)
}

export function resolvePrizeModelId(value: unknown): PrizeModelId | null {
  return isPrizeModelId(value) ? value : null
}

export function getPrizeModel(modelId: unknown): PrizeModelMeta | null {
  return isPrizeModelId(modelId) ? (MODEL_BY_ID.get(modelId) ?? null) : null
}

export function prizeModelPreviewUrl(modelId: PrizeModelId): string
export function prizeModelPreviewUrl(modelId: unknown): string | null
export function prizeModelPreviewUrl(modelId: unknown): string | null {
  return getPrizeModel(modelId)?.previewUrl ?? null
}

export function prizeModelGlbUrl(modelId: PrizeModelId): string
export function prizeModelGlbUrl(modelId: unknown): string | null
export function prizeModelGlbUrl(modelId: unknown): string | null {
  return getPrizeModel(modelId)?.glbUrl ?? null
}

export function prizeModelLabel(
  modelId: unknown,
  t: (spanish: string, english?: string) => string,
): string {
  const meta = getPrizeModel(modelId)
  if (!meta) return t('Sin modelo', 'No model')
  return t(meta.labelEs, meta.labelEn)
}
