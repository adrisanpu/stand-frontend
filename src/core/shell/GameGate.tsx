import { useState, useEffect, useRef } from 'react'
import { games } from '../../games'
import type { GameDefinition } from '../types'
import { IDEAL_FOR_LABELS } from '../types'
import { api } from '../../api/api'
import { useCurrentUser } from '../../auth/useCurrentUser'
import { getFeaturesByPlan } from '../../auth/featureFlags'
import { useStandLogo } from '../theme'
import { fetchUserMedia, resolveUserSelectedLogoUrl, type UserMediaResponse } from '../../api/userMedia'
import { resolveGameAccess } from '../settings/gameAccess'
import { useOperatorLanguage } from './operatorLanguage'
import { catalogEnglish } from './operatorCatalogText'

const GAME_RE = /^[A-Za-z0-9._-]{1,40}$/

type GameGateProps = {
  onGameCreated: (gameName: string, gameId: string, gameType?: string) => void
  showHeaderLogo?: boolean
  initialGame?: GameDefinition
  createOnly?: boolean
  onBusyChange?: (busy: boolean) => void
}

interface UserGame {
  gameId: string
  gameName: string
  gameType: string
  createdAt: string
  maxPlayers: number
}

export default function GameGate({ onGameCreated, showHeaderLogo = true, initialGame, createOnly = false, onBusyChange }: GameGateProps){
  const { t } = useOperatorLanguage()
  const { plan, user } = useCurrentUser()
  const features = getFeaturesByPlan(plan)
  const standLogo = useStandLogo()
  const [selectedGame, setSelectedGame] = useState<GameDefinition | null>(initialGame ?? null)
  const [gameId, setGameId] = useState('')
  const [error, setError] = useState<string | null>(null)
  const errorEnglish: Record<string, string> = {
    'Disponible en el plan Event': 'Available with the Event plan',
    'Nombre de partida inválido. Usa letras, números, _ - .': 'Invalid game name. Use letters, numbers, _ - .',
    'Respuesta inválida del servidor': 'Invalid server response',
    'No se ha podido crear la partida. Prueba con otro nombre.': 'Unable to create the game. Try another name.',
    'No se pudo unirse a la partida. Verifica el nombre e intenta nuevamente.': 'Unable to join the game. Check the name and try again.',
  }
  const [loading, setLoading] = useState(false)
  const creating = useRef(false)
  const [joining, setJoining] = useState(false)
  const [userMedia, setUserMedia] = useState<UserMediaResponse | null>(null)
  const [userMediaLoaded, setUserMediaLoaded] = useState(false)
  const customLogo = userMedia ? resolveUserSelectedLogoUrl(userMedia) : null
  const headerLogoSrc = userMediaLoaded ? (customLogo ?? standLogo) : null
  const [userGames, setUserGames] = useState<UserGame[]>([])
  const [loadingGames, setLoadingGames] = useState(false)
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  // Count existing games from localStorage (simple approach for MVP)
  const existingGameId = localStorage.getItem('gameId')
  const hasExistingGame = !!existingGameId
  const canCreateGame = features.maxGames === Infinity || !hasExistingGame || (hasExistingGame && features.maxGames > 1)

  // Load custom logo from backend media selection
  useEffect(() => {
    const load = async () => {
      try {
        const media = await fetchUserMedia()
        setUserMedia(media)
      } catch {
        setUserMedia(null)
      } finally {
        setUserMediaLoaded(true)
      }
    }
    void load()
    const onMediaUpdate = () => void load()
    window.addEventListener('user-media-updated', onMediaUpdate)
    return () => window.removeEventListener('user-media-updated', onMediaUpdate)
  }, [])

  // Fetch user games when a game is selected (API expects gameType = game id, e.g. SEMAFORO)
  useEffect(() => {
    if (selectedGame && user && !createOnly) {
      fetchUserGames(selectedGame.id)
    } else {
      setUserGames([])
    }
  }, [selectedGame, user, createOnly])

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node) &&
          inputRef.current && !inputRef.current.contains(event.target as Node)) {
        setShowDropdown(false)
      }
    }

    document.addEventListener('mousedown', handleClickOutside)
    return () => {
      document.removeEventListener('mousedown', handleClickOutside)
    }
  }, [])

  const fetchUserGames = async (gameType: string) => {
    if (!user) return
    
    setLoadingGames(true)
    try {
      // Fetch user games from API: GET /v1/game?gameType=TYPE
      // Response format: { ok: true, games: [...], count: number, gameType: string, ownerUserId: string }
      const response = await api.get<{
        ok: boolean
        games: UserGame[]
        count: number
        gameType: string
        ownerUserId: string
      }>(`/v1/game?gameType=${encodeURIComponent(gameType.toUpperCase())}`)
      
      // Handle response format
      if (response && response.ok && Array.isArray(response.games)) {
        setUserGames(response.games)
      } else {
        setUserGames([])
      }
    } catch (e: any) {
      // If endpoint fails, just show empty list
      console.warn('Could not fetch user games:', e.message)
      setUserGames([])
    } finally {
      setLoadingGames(false)
    }
  }

  const validateGameId = (id: string) => GAME_RE.test(id)

  const handleGameSelect = (game: GameDefinition) => {
    setSelectedGame(game)
    setGameId('')
    setError(null)
    setShowDropdown(false)
  }

  const handleGameSelectFromDropdown = (game: UserGame) => {
    setGameId(game.gameName)
    setShowDropdown(false)
    setError(null)
  }

  const handleBackToCatalog = () => {
    setSelectedGame(null)
    setGameId('')
    setError(null)
  }

  useEffect(() => {
    if (selectedGame) return
    const id = window.requestAnimationFrame(() => {
      const root = document.querySelector('[data-focus-root]')
      const el = root?.querySelector<HTMLElement>('button')
      el?.focus()
    })
    return () => window.cancelAnimationFrame(id)
  }, [selectedGame])

  const handleCreate = async () => {
    if (!selectedGame || selectedGame.underDevelopment || creating.current) return
    
    setError(null)
    
    // Check maxGames limit
    if (!canCreateGame) {
      setError('Disponible en el plan Event')
      return
    }
    
    if (!validateGameId(gameId)) {
      setError('Nombre de partida inválido. Usa letras, números, _ - .')
      return
    }

    creating.current = true
    setLoading(true)
    onBusyChange?.(true)
    try {
      const response = await api.post<{ 
        message: string
        game: {
          gameId: string
          ownerUserId: string
          gameType: string
          gameName: string
          isActive: boolean
          maxPlayers: number
          createdAt: string
          updatedAt: string
        }
      }>('/v1/game', { 
        gameName: gameId.toUpperCase(),
        gameType: selectedGame.id,
        ...resolveGameAccess(selectedGame.id),
      })
      
      // API returns { message, game: { gameId, gameName, gameType, ... } }
      if (response.game && response.game.gameId && response.game.gameName) {
        onGameCreated(response.game.gameName, response.game.gameId, response.game.gameType || selectedGame.id)
      } else {
        throw new Error('Respuesta inválida del servidor')
      }
    } catch (e: any) {
      setError(e.message || 'No se ha podido crear la partida. Prueba con otro nombre.')
    } finally {
      creating.current = false
      setLoading(false)
      onBusyChange?.(false)
    }
  }

  const handleJoin = async () => {
    if (!selectedGame) return

    setError(null)
    if (!validateGameId(gameId)) {
      setError('Nombre de partida inválido. Usa letras, números, _ - .')
      return
    }

    setJoining(true)
    try {
      const response = await api.get<{
        message: string
        game: {
          gameId: string
          gameName: string
          gameType: string
          createdAt: string
          maxPlayers: number
        }
      }>(`/v1/game?gameName=${encodeURIComponent(gameId.toUpperCase())}`)

      if (response.game && response.game.gameId && response.game.gameName) {
        onGameCreated(response.game.gameName, response.game.gameId, response.game.gameType || selectedGame.id)
      } else {
        throw new Error('Respuesta inválida del servidor')
      }
    } catch (e: any) {
      setError(e.message || 'No se pudo unirse a la partida. Verifica el nombre e intenta nuevamente.')
    } finally {
      setJoining(false)
    }
  }

  // Game Catalog View
  if (!selectedGame) {
    return (
      <div className="game-gate w-full space-y-6">
        {/* Header with Logo */}
        {showHeaderLogo && <div className="flex flex-col items-center mb-6">
          <div className="h-32 flex items-center justify-center">
            {headerLogoSrc ? (
              <img
                src={headerLogoSrc}
                alt={customLogo ? t('Logo personalizado', 'Custom logo') : 'Stand'}
                className={`h-32 w-auto object-contain ${customLogo ? '' : 'game-gate-brand-mark'}`}
                onError={(e) => {
                  if (customLogo) return
                  const target = e.target as HTMLImageElement
                  if (target.src !== `${window.location.origin}/images/logo_stand_letters_white.png`) {
                    target.src = '/images/logo_stand_letters_white.png'
                  }
                }}
              />
            ) : null}
          </div>
        </div>}

        {/* Games Grid */}
        <div className="space-y-4">
          {/* List with fixed min-height so the catalog layout stays stable */}
          <div className="min-h-[360px] md:min-h-[420px] overflow-y-auto rounded-xl pt-5 sm:pt-6 pb-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-x-4 gap-y-6 justify-items-center">
              {games.map((game) => (
                <button
                  key={game.id}
                  onClick={() => handleGameSelect(game)}
                  type="button"
                  aria-label={game.name}
                  className="game-catalog-item w-full max-w-[120px] sm:max-w-[140px] border-0 bg-transparent hover:bg-transparent focus:outline-none focus-visible:ring-2 rounded-lg transition-transform duration-150 ease-out hover:scale-[1.04]"
                >
                  <div className="flex flex-col items-center">
                    <div className="game-catalog-mark w-20 h-20 sm:w-24 sm:h-24 flex items-center justify-center overflow-hidden mb-2">
                      {game.assets?.logo ? (
                        <img
                          src={game.assets.logo}
                          alt={game.name}
                          className="w-14 h-14 sm:w-16 sm:h-16 object-contain"
                        />
                      ) : (
                        <span className="text-lg sm:text-xl font-semibold text-textMain">
                          {game.name.slice(0, 2).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <h3 className="text-xs sm:text-sm font-medium text-textMain text-center leading-snug line-clamp-2">
                      {game.name}
                    </h3>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    )
  }

  const selectedGameDescription = selectedGame.descriptionLong ?? selectedGame.description ?? ''
  const selectedGameHasTags =
    !!selectedGame.tags &&
    (selectedGame.tags.playerMode != null ||
      selectedGame.tags.social !== undefined ||
      selectedGame.tags.competitive !== undefined ||
      (selectedGame.tags.idealFor?.length ?? 0) > 0)

  // Create/Join Game View - Direct action buttons
  return (
    <div className="game-gate w-full space-y-4">
      {createOnly && <div className="space-y-1">
        <p className="text-sm font-semibold text-textMain">{t('Juego seleccionado', 'Selected game')}</p>
        <p className="text-sm text-textSub">{t(
          'Pon nombre a la partida. Después revisarás su configuración antes de finalizar.',
          'Name your event. You will review its settings before finishing.',
        )}</p>
      </div>}
      {!initialGame && <button
        onClick={handleBackToCatalog}
        className="flex items-center gap-2 text-sm text-textSub hover:text-textMain transition-colors"
      >
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
        </svg>
        {t('Volver al catálogo', 'Back to catalog')}
      </button>}

      {/* Selected Game Info: [logo] | [description + tags] */}
      <div className="game-gate-feature p-5 sm:p-6">
        <div className={createOnly
          ? 'grid grid-cols-1 items-center gap-4 sm:grid-cols-[9rem_minmax(0,1fr)] sm:gap-6'
          : 'grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8 items-stretch'}>
          <div className={createOnly ? 'flex min-h-24 items-center justify-center px-2' : 'flex items-center justify-center min-h-[160px] md:min-h-[220px] px-2'}>
            {selectedGame.assets?.logo ? (
              <img
                src={selectedGame.assets.logo}
                alt={selectedGame.name}
                className={createOnly ? 'max-h-28 w-auto max-w-full object-contain' : 'max-h-44 sm:max-h-52 md:max-h-60 w-auto max-w-full object-contain'}
              />
            ) : (
              <div
                className="game-gate-placeholder flex h-36 w-36 sm:h-40 sm:w-40 md:h-44 md:w-44 items-center justify-center"
                aria-hidden
              >
                <span className="text-2xl sm:text-3xl font-semibold text-textMain">
                  {selectedGame.name.slice(0, 2).toUpperCase()}
                </span>
              </div>
            )}
          </div>
          <div className="flex flex-col gap-4 min-w-0 min-h-full">
            <div className="flex-1 min-h-0">
              {createOnly && <h3 className="mb-2 text-center text-lg font-semibold sm:text-left">{selectedGame.name}</h3>}
              <p className="text-sm sm:text-base text-textSub leading-relaxed text-center md:text-left">
                {t(selectedGameDescription, catalogEnglish[selectedGameDescription])}
              </p>
            </div>
            {selectedGameHasTags && selectedGame.tags && (
              <div className="flex flex-wrap items-center justify-center md:justify-start gap-x-4 gap-y-2 pt-3 border-t border-current/10 md:mt-auto">
                {selectedGame.tags.playerMode && (
                  <span className="flex items-center gap-1.5 text-xs text-textSub" title={selectedGame.tags.playerMode === 'multi' ? t('Multijugador', 'Multiplayer') : t('Individual', 'Single player')}>
                    {selectedGame.tags.playerMode === 'multi' ? (
                      <svg className="w-4 h-4 text-textMain flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" /></svg>
                    ) : (
                      <svg className="w-4 h-4 text-textMain flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" /></svg>
                    )}
                    {selectedGame.tags.playerMode === 'multi' ? t('Multijugador', 'Multiplayer') : t('Individual', 'Single player')}
                  </span>
                )}
                {selectedGame.tags.social !== undefined && (
                  <span className="flex items-center gap-1.5 text-xs text-textSub" title={selectedGame.tags.social ? t('Implica socializar', 'Social interaction') : t('No implica socializar', 'No social interaction')}>
                    <svg className="w-4 h-4 text-textMain flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" /></svg>
                    {selectedGame.tags.social ? 'Social' : t('No social', 'Not social')}
                  </span>
                )}
                {selectedGame.tags.competitive !== undefined && (
                  <span className="flex items-center gap-1.5 text-xs text-textSub" title={selectedGame.tags.competitive ? t('Competitivo', 'Competitive') : 'Casual'}>
                    <svg className="w-4 h-4 text-textMain flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" /></svg>
                    {selectedGame.tags.competitive ? t('Competitivo', 'Competitive') : 'Casual'}
                  </span>
                )}
                {selectedGame.tags.idealFor && selectedGame.tags.idealFor.length > 0 && (
                  <span className="flex flex-wrap items-center justify-center md:justify-start gap-1.5 text-xs text-textSub">
                    {selectedGame.tags.idealFor.map((key) => (
                      <span
                        key={key}
                        className="rounded-sm bg-surface px-2 py-0.5 text-textSub"
                        title={t('Ideal para', 'Ideal for')}
                      >
                        {t(IDEAL_FOR_LABELS[key], catalogEnglish[IDEAL_FOR_LABELS[key]])}
                      </span>
                    ))}
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Game ID Input with Dropdown */}
      <div className="space-y-2 relative">
        <label htmlFor="game-id" className="text-sm font-medium text-textMain">{t('Nombre de la partida', 'Game name')}</label>
        <div className="relative">
          <input
            ref={inputRef}
            id="game-id"
            name="game-name-input"
            value={gameId}
            aria-describedby={error ? 'game-name-help game-name-error' : 'game-name-help'}
            aria-invalid={error === 'Nombre de partida inválido. Usa letras, números, _ - .' || undefined}
            onChange={(e) => {
              setGameId(e.target.value.toUpperCase())
              setError(null)
              setShowDropdown(true)
            }}
            onKeyDown={(e) => {
              if (createOnly && e.key === 'Enter') { e.preventDefault(); void handleCreate() }
            }}
            onFocus={() => {
              if (userGames.length > 0) {
                setShowDropdown(true)
              }
            }}
            placeholder={t('ej. TORNEO_1', 'e.g. TOURNAMENT_1')}
            autoComplete="off"
            data-form-type="other"
            className="game-gate-field w-full h-11 rounded-md border px-3 pr-10 outline-none uppercase"
          />
          {userGames.length > 0 && (
            <button
              type="button"
              onClick={() => setShowDropdown(!showDropdown)}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-textMain transition-colors"
            >
              <svg 
                className={`w-5 h-5 transition-transform ${showDropdown ? 'rotate-180' : ''}`} 
                fill="none" 
                stroke="currentColor" 
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          )}
          
          {/* Dropdown with user games */}
          {showDropdown && userGames.length > 0 && (
            <div
              ref={dropdownRef}
              className="game-gate-options absolute z-50 w-full mt-1 max-h-60 overflow-auto rounded-md border shadow-xl"
            >
              {loadingGames ? (
                <div className="p-3 text-center text-sm text-gray-400">{t('Cargando partidas...', 'Loading games...')}</div>
              ) : (
                <div className="py-1">
                  {userGames.map((game) => (
                    <button
                      key={game.gameId}
                      type="button"
                      onClick={() => handleGameSelectFromDropdown(game)}
                      className="w-full px-4 py-2 text-left text-sm text-textMain hover:bg-surface transition-colors"
                    >
                      <span className="font-medium">{game.gameName}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
        <p id="game-name-help" className="text-xs text-textSub">
          {userGames.length > 0 
            ? t(`Tienes ${userGames.length} partida${userGames.length > 1 ? 's' : ''} creada${userGames.length > 1 ? 's' : ''}. Selecciona una o escribe un nombre nuevo.`, `You have ${userGames.length} game${userGames.length > 1 ? 's' : ''}. Select one or enter a new name.`)
            : createOnly
              ? t('Hasta 40 caracteres: letras, números, _ - . Se guardará en mayúsculas.', 'Up to 40 characters: letters, numbers, _ - . Saved in uppercase.')
              : t('Caracteres permitidos: letras, números, _ - .', 'Allowed characters: letters, numbers, _ - .')}
        </p>
      </div>

      {error && (
        <div id="game-name-error" data-tone="danger" role="alert" className="p-3 rounded-md border text-sm">{t(error, errorEnglish[error])}</div>
      )}

      {/* Player limit info for FREE plan */}
      {features.maxPlayers !== Infinity && (
        <div className="game-gate-warning p-3 rounded-md border">
          <p className="text-sm">
            {t(`Plan Gratis: Máximo ${features.maxPlayers} jugadores por partida`, `Free plan: Maximum ${features.maxPlayers} players per game`)}
          </p>
        </div>
      )}

      {/* Action Buttons - Direct actions */}
      <div className="space-y-2">
        <div className="flex gap-3">
          <button
            onClick={handleCreate}
            disabled={loading || !gameId.trim() || !canCreateGame || selectedGame.underDevelopment}
            className="game-gate-action game-gate-create flex-1 p-4 rounded-md border transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold relative"
            title={selectedGame.underDevelopment ? t('Juego en desarrollo', 'Game under development') : !canCreateGame ? t('Disponible en el plan Event', 'Available with the Event plan') : undefined}
          >
            {loading ? t('Creando...', 'Creating...') : t('Crear', 'Create')}
          </button>
          {!createOnly && <button
            onClick={handleJoin}
            disabled={joining || !gameId.trim()}
            className="game-gate-action game-gate-join flex-1 p-4 rounded-md border transition-colors disabled:opacity-50 disabled:cursor-not-allowed font-semibold"
          >
            {joining ? t('Buscando...', 'Searching...') : t('Unirse', 'Join')}
          </button>}
        </div>
        {selectedGame.underDevelopment && (
          <p className="text-xs text-textSub text-center">{createOnly
            ? t('Este juego está en desarrollo y todavía no permite crear partidas.', 'This game is under development and does not allow event creation yet.')
            : t('En desarrollo (solo unirse)', 'Under development (join only)')}</p>
        )}
        {!canCreateGame && !selectedGame.underDevelopment && (
          <p className="text-xs text-yellow-400 text-center">{t('Disponible en el plan Event', 'Available with the Event plan')}</p>
        )}
      </div>
      {createOnly && loading && <p role="status" className="text-sm text-textSub">{t('Creando la partida…', 'Creating the event…')}</p>}
    </div>
  )
}
