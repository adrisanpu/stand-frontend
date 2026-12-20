import {
  GAME_MODULE_CONTRACT_VERSION,
  type StandaloneGameModule,
} from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import BasketStage from './BasketStage'
import type { BasketStageConfig, BasketStageResult } from './basketTypes'

export const basketGameModule: StandaloneGameModule<BasketStageConfig, BasketStageResult> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'BASKET',
  StageComponent: BasketStage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: true,
  overlayHint: 'Encesta todo lo que puedas en 30 segundos deslizando desde el balón hacia el aro. Un solo intento.',
}

registerGameModule(basketGameModule)
