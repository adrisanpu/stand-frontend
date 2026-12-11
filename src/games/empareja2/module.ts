import { GAME_MODULE_CONTRACT_VERSION, type StandaloneGameModule } from '../../core/gameRuntime/contract'
import { registerGameModule } from '../../core/gameRuntime/registry'
import Empareja2Stage from './Empareja2Stage'
import type { Empareja2StageConfig, Empareja2StageResult } from './empareja2Types'

export const empareja2GameModule: StandaloneGameModule<
  Empareja2StageConfig,
  Empareja2StageResult
> = {
  contractVersion: GAME_MODULE_CONTRACT_VERSION,
  gameType: 'EMPAREJA2',
  StageComponent: Empareja2Stage,
  usesOverlayShell: true,
  showValidationCodeInOverlay: true,
  showRankingInOverlay: false,
  overlayHint:
    'Descubre a tu personaje, encuentra a tu pareja en el evento y validad vuestros dos códigos.',
}

registerGameModule(empareja2GameModule)
