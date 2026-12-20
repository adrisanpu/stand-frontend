import type { GameDefinition } from '../../core/types'

export const driveDefinition: GameDefinition = {
  id: 'DRIVE',
  name: 'DRIVE',
  description: 'Conduce por la costa de Barcelona, esquiva obstáculos y recorre la máxima distancia.',
  descriptionLong:
    'Juego arcade de conducción infinita en 3D con estética atardecer-noche costera de Barcelona. Controla el volante en pantalla o con las flechas del teclado mientras la velocidad aumenta de forma progresiva. Un único intento por participante; la clasificación ordena por distancia recorrida en metros.',
  tags: { playerMode: 'solo', competitive: true, social: false, idealFor: ['stand_feria', 'fiesta'] },
  colors: {
    primary: '#FF5CB8',
    accent: '#FFD166',
    background: '#100A26',
    surface: 'rgba(255,255,255,0.06)',
    textMain: '#FFF7FB',
    textSub: '#C9BDD8',
  },
  assets: {
    logo: '/images/drive-logo.png',
  },
  showRanking: true,
}
