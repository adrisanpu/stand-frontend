export const CROSS_CHARACTERS = {
  sudorin: 'Sudorín',
  'anot-at': 'Anot At',
  'guiri-flash': 'Guiri Flash',
  'yaya-turbo': 'Yaya Turbo',
  'xavi-ruedas': 'Xavi Ruedas',
  'blue-cube': 'Cubo azul',
} as const

export type CrossConfig = {
  configVersion: '1'
  character: keyof typeof CROSS_CHARACTERS
  scenario: 'barcelona' | 'salamandra'
}

export const DEFAULT_CROSS_CONFIG: CrossConfig = {
  configVersion: '1', character: 'sudorin', scenario: 'barcelona',
}

export function isCrossConfig(value: unknown): value is CrossConfig {
  return !!value && typeof value === 'object' && Object.keys(value).length === 3
    && 'configVersion' in value && value.configVersion === '1'
    && 'character' in value && typeof value.character === 'string'
    && Object.prototype.hasOwnProperty.call(CROSS_CHARACTERS, value.character)
    && 'scenario' in value && (value.scenario === 'barcelona' || value.scenario === 'salamandra')
}

export type CrossStageConfig = CrossConfig & {
  language: 'es' | 'en'
  onDistanceProgress?: (meters: number) => void
  canStart?: boolean
  autoStart?: boolean
  statusMessage?: string | null
  resetNonce?: number
}

export type CrossResult = {
  distance: number
  finishReason: 'collision' | 'lag' | 'interrupted'
  durationSeconds: number
}
