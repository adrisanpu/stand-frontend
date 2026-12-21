import { games } from '../../games'
import { useOperatorLanguage } from '../shell/operatorLanguage'

export default function GameShowcase({ onCreate, disabled }: {
  onCreate: (id: string) => void; disabled: boolean
}) {
  const { t } = useOperatorLanguage()
  return <section aria-label={t('Catálogo de juegos', 'Game catalog')} className="library-games">
    {games.map(game => <button key={game.id} id={`showcase-${game.id}`} type="button" disabled={disabled}
      onClick={() => onCreate(game.id)}
      aria-label={t(`Ver explicación y crear partida de ${game.name}`, `View guide and create a ${game.name} event`)}>
      <span>{game.assets?.logo
        ? <img src={game.assets.logo} alt="" draggable={false} />
        : game.name.slice(0, 2)}</span>
      {game.name}
    </button>)}
  </section>
}
