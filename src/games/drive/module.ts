import {
  GAME_MODULE_CONTRACT_VERSION,
  type StandaloneGameModule,
} from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import DriveStage from './DriveStage'
import type { DriveStageConfig, DriveStageResult } from './driveTypes'

export const driveGameModule: StandaloneGameModule<DriveStageConfig, DriveStageResult> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'DRIVE',
  StageComponent: DriveStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: true,
  overlayHint:
    'Conduce por la costa de Barcelona esquivando tráfico y obstáculos. Usa el volante o las flechas. Un solo intento.',
}

registerGameModule(driveGameModule)
