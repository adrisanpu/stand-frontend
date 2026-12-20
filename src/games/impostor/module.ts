import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import ImpostorStage from './ImpostorStage'
import type { ImpostorStageConfig, ImpostorStageResult } from './impostorTypes'

export const impostorGameModule: StandaloneGameModule<
  ImpostorStageConfig,
  ImpostorStageResult
> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'IMPOSTOR',
  StageComponent: ImpostorStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: false,
  overlayHint:
    'Consulta tu expediente en privado y di una pista en voz alta cuando sea tu turno.',
}

registerGameModule(impostorGameModule)
