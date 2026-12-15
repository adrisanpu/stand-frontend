import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import LetrasStage from './LetrasStage'
import type { LetrasStageConfig, LetrasStageResult } from './letrasTypes'

export const letrasGameModule: StandaloneGameModule<
  LetrasStageConfig,
  LetrasStageResult
> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'LETRAS',
  StageComponent: LetrasStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: false,
  overlayHint:
    'Reúne los códigos de los cromos de otras personas (incluido el tuyo) y pégalos en el álbum para completar la palabra.',
}

registerGameModule(letrasGameModule)
