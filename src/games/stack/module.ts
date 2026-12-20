import {
  GAME_MODULE_CONTRACT_VERSION,
  type StandaloneGameModule,
} from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import StackStage from './StackStage'
import type { StackStageConfig, StackStageResult } from './stackTypes'

export const stackGameModule: StandaloneGameModule<StackStageConfig, StackStageResult> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'STACK',
  StageComponent: StackStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: true,
  overlayHint:
    'Apila bloques con precisión tocando la pantalla, el botón o Espacio. Solo un intento.',
}

registerGameModule(stackGameModule)
