import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import T1merBombStage, { type T1merStageConfig } from './T1merBombStage'
import type { T1merAttemptResult } from './t1merEngine'

export const t1merGameModule: StandaloneGameModule<
  T1merStageConfig,
  Omit<T1merAttemptResult, 'rank'>
> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'T1MER',
  StageComponent: T1merBombStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: true,
  overlayHint:
    'Detén el cronómetro lo más cerca posible de 10 segundos. Se oculta a los 5 s. Solo un intento.',
}

registerGameModule(t1merGameModule)
