import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import CrossStage from './CrossStage'
import type { CrossResult, CrossStageConfig } from './crossTypes'

export const crossGameModule: StandaloneGameModule<CrossStageConfig, CrossResult> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'CROSS',
  StageComponent: CrossStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: true,
  overlayHint: 'Toca para avanzar o desliza para saltar en otra dirección. Esquiva el tráfico y no te quedes atrás. Solo un intento.',
}

registerGameModule(crossGameModule)
