import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import { RuletaStage, type RuletaStageConfig } from './RuletaStage'
import type { RuletaResult } from './ruletaLogic'

export const ruletaGameModule: StandaloneGameModule<RuletaStageConfig, RuletaResult> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'RULETA',
  StageComponent: RuletaStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: false,
  overlayHint: 'Arrastra la ruleta o pulsa el botón para girar. Solo un intento.',
}

registerGameModule(ruletaGameModule)
