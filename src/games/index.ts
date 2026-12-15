import type { GameDefinition } from '../core/types'
import { empareja2Definition } from './empareja2/config'
import { t1merDefinition } from './t1mer/config'
import { ruletaDefinition } from './ruleta/config'
import { letrasDefinition } from './letras/config'
import { cupidoDefinition } from './cupido/config'
import { semaforoDefinition } from './semaforo/config'
import { impostorDefinition } from './impostor/config'
import { stackDefinition } from './stack/config'
import { basketDefinition } from './basket/config'
import { driveDefinition } from './drive/config'
import './t1mer/module'
import './ruleta/module'
import './basket/module'
import './drive/module'
import './empareja2/module'
import './letras/module'
import './stack/module'
import './impostor/module'

export const games: GameDefinition[] = [empareja2Definition, t1merDefinition, ruletaDefinition, letrasDefinition, cupidoDefinition, semaforoDefinition, impostorDefinition, stackDefinition, basketDefinition, driveDefinition]

export function getGameById(id: string): GameDefinition | undefined {
  const upper = id.toUpperCase()
  return games.find((g) => g.id === upper)
}
