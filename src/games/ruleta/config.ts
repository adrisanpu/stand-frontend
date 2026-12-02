import type { GameDefinition } from '../../core/types'
import RuletaGameConfig from './GameConfig'

export const ruletaDefinition: GameDefinition = {
  id: 'RULETA',
  name: 'RULETA',
  description: 'Ruleta 3D interactiva personalizable.',
  descriptionLong: 'Ruleta de premios o acciones personalizable para el evento. El organizador configura casillas de texto o premios reales con stock reservado y la ruleta decide el resultado en una escena 3D interactiva.',
  tags: { playerMode: 'multi', social: false, competitive: false, idealFor: ['fiesta', 'stand_feria', 'evento_corporativo'] },
  colors: {
    primary: '#FACC15',
    accent: '#FBBF24',
    background: '#0B2218',
    surface: 'rgba(255,255,255,0.04)',
    textMain: '#EAEAF2',
    textSub: '#9AA0A6',
  },
  assets: {
    logo: '/images/ruleta-logo.png',
    clientLogo: '/client-logo.png',
    standLogo: '/images/logo-stand-footer.png',
  },
  showRanking: false,
  GameConfigComponent: RuletaGameConfig,
}
