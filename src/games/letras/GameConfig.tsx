import { useState, useEffect } from 'react'
import type { GameConfigProps } from '../../core/types'
import { api } from '../../api/api'
import { useEventConfiguration } from '../../api/eventConfiguration'
import { saveErrorMessage, useGameConfigSaveRegistration } from '../../core/settings/gameConfigSave'
import { useOperatorLanguage } from '../../core/shell/operatorLanguage'
import SaveButton from '../../core/ui/SaveButton'
import { localizeOperatorMessage } from '../operatorText'
import { useMechanicsDraft } from '../useMechanicsDraft'
import {
  DEFAULT_LETRAS_ACCENT_COLOR,
  DEFAULT_LETRAS_PRIMARY_COLOR,
  DEFAULT_LETRAS_WORD,
  normalizeHexColor,
} from './letrasTypes'

interface GameDataResponse {
  ok: boolean
  settings?: {
    letras?: {
      objectiveWord?: string
      primaryColor?: string
      accentColor?: string
    }
  }
}

export type LetrasSettings = {
  objectiveWord: string
  primaryColor?: string
  accentColor?: string
}

const DEFAULT_SETTINGS: LetrasSettings = {
  objectiveWord: DEFAULT_LETRAS_WORD,
  primaryColor: DEFAULT_LETRAS_PRIMARY_COLOR,
  accentColor: DEFAULT_LETRAS_ACCENT_COLOR,
}

export default function LetrasGameConfig({
  gameId,
  settings,
  settingsLoaded,
  configRevision,
  access,
  onChange,
  onDraftChange,
  registerSave,
}: GameConfigProps) {
  const { loaded: loadRevision, save: saveConfiguration } = useEventConfiguration(gameId, configRevision, registerSave ? access : undefined)
  const { t } = useOperatorLanguage()
  const [objectiveWord, setObjectiveWord] = useState<string>(
    (settings as LetrasSettings | null)?.objectiveWord ?? DEFAULT_SETTINGS.objectiveWord,
  )
  const [primaryColor, setPrimaryColor] = useState<string>(
    normalizeHexColor((settings as LetrasSettings | null)?.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR),
  )
  const [accentColor, setAccentColor] = useState<string>(
    normalizeHexColor((settings as LetrasSettings | null)?.accentColor, DEFAULT_LETRAS_ACCENT_COLOR),
  )
  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'success' | 'error'>('idle')
  const [saveMessage, setSaveMessage] = useState<string>('')
  const [loaded, setLoaded] = useState(settingsLoaded || !gameId)
  const [loadError, setLoadError] = useState('')

  useMechanicsDraft(
    loaded ? { objectiveWord, primaryColor, accentColor } : null,
    onDraftChange,
  )

  useEffect(() => {
    if (settings) {
      const s = settings as LetrasSettings
      setObjectiveWord((s.objectiveWord ?? DEFAULT_SETTINGS.objectiveWord).toUpperCase())
      setPrimaryColor(normalizeHexColor(s.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR))
      setAccentColor(normalizeHexColor(s.accentColor, DEFAULT_LETRAS_ACCENT_COLOR))
    }
  }, [settings])

  useEffect(() => {
    if (!gameId || settingsLoaded) return
    let cancelled = false
    setLoaded(false)
    setLoadError('')
    ;(async () => {
      try {
        const data = await api.get<GameDataResponse & { configRevision: number }>(`/v2/events/${encodeURIComponent(gameId)}`)
        if (cancelled) return
        loadRevision(data)
        if (!data.ok) throw new Error('No se pudo cargar la configuración.')
        const backend = data.settings?.letras
        if (backend?.objectiveWord) {
          setObjectiveWord(backend.objectiveWord.toUpperCase())
        }
        if (backend?.primaryColor) {
          setPrimaryColor(normalizeHexColor(backend.primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR))
        }
        if (backend?.accentColor) {
          setAccentColor(normalizeHexColor(backend.accentColor, DEFAULT_LETRAS_ACCENT_COLOR))
        }
        setLoaded(true)
      } catch (cause) {
        if (!cancelled) setLoadError(cause instanceof Error ? cause.message : 'No se pudo cargar la configuración.')
      }
    })()
    return () => { cancelled = true }
  }, [gameId, settingsLoaded, loadRevision])

  const handleObjectiveWordChange = (value: string) => {
    const cleaned = value.replace(/[^\p{L}]/gu, '').toUpperCase().slice(0, 40)
    setObjectiveWord(cleaned)
  }

  const validate = () => {
    if (!loaded) return loadError || t('Cargando configuración...', 'Loading configuration...')
    if (!objectiveWord) return t('La palabra objetivo no puede estar vacía', 'The target word cannot be empty')
    if (objectiveWord.length > 40) return t('Máximo 40 letras para la palabra objetivo', 'Maximum 40 letters for the target word')
    return null
  }

  const persist = async () => {
    const invalid = validate()
    if (invalid) throw new Error(invalid)
    const newSettings: LetrasSettings = {
      objectiveWord: objectiveWord.toUpperCase(),
      primaryColor: normalizeHexColor(primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR),
      accentColor: normalizeHexColor(accentColor, DEFAULT_LETRAS_ACCENT_COLOR),
    }
    if (gameId) {
      await saveConfiguration({
        settings: {
          letras: newSettings,
        },
      })
    }
    onChange(newSettings)
  }

  const embedded = useGameConfigSaveRegistration(registerSave, { validate, save: persist })

  const handleSave = async () => {
    const invalid = validate()
    if (invalid) {
      alert(invalid)
      return
    }
    setSaveStatus('idle')
    setSaveMessage('')

    if (gameId) {
      setSaveStatus('saving')
      setSaveMessage(t('Guardando...', 'Saving...'))
      try {
        await persist()
        setSaveStatus('success')
        setSaveMessage(t('Configuración guardada correctamente.', 'Configuration saved successfully.'))
        setTimeout(() => {
          setSaveStatus('idle')
          setSaveMessage('')
        }, 3000)
      } catch (e: unknown) {
        setSaveStatus('error')
        setSaveMessage(saveErrorMessage(e, t('Error al guardar en el servidor', 'Error saving to the server')))
      }
    } else {
      await persist()
      setSaveStatus('success')
      setSaveMessage(t('Configuración guardada.', 'Configuration saved.'))
      setTimeout(() => {
        setSaveStatus('idle')
        setSaveMessage('')
      }, 3000)
    }
  }

  return (
    <div className="space-y-6">
      {loadError && <p role="alert">{loadError}</p>}

      <div className="min-w-0 flex flex-col">
        <div className="mb-2 flex items-center gap-2">
          <label htmlFor="letras-objective-word" className="block text-sm font-medium text-gray-300">
            {t('Palabra objetivo', 'Target word')}
          </label>
          <span className="group relative inline-flex">
            <button
              type="button"
              aria-label={t('Información sobre palabra objetivo', 'Information about the target word')}
              className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-current/25 text-[10px] font-semibold text-textSub"
            >
              i
            </button>
            <span className="pointer-events-none absolute left-1/2 top-0 z-20 hidden w-64 -translate-x-1/2 -translate-y-[calc(100%+10px)] rounded-lg border border-current/15 bg-surface p-2 text-xs text-textMain shadow-lg group-hover:block group-focus-within:block">
              {t('De 1 a 40 letras; se guarda en mayúsculas. Sin límite de tiempo.', '1 to 40 letters; saved in uppercase. No time limit.')}
            </span>
          </span>
        </div>
        <input
          id="letras-objective-word"
          type="text"
          maxLength={40}
          value={objectiveWord}
          onChange={(e) => handleObjectiveWordChange(e.target.value)}
          placeholder={DEFAULT_LETRAS_WORD}
          className="w-full min-w-0 h-11 px-4 rounded-xl bg-[rgba(255,255,255,0.05)] border border-white/10 text-base focus:border-white/20 focus:outline-none uppercase tracking-wider"
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="min-w-0 flex flex-col">
          <label htmlFor="letras-primary-color" className="mb-2 block text-sm font-medium text-gray-300">
            {t('Color principal del álbum y cromos', 'Album & stickers primary color')}
          </label>
          <div className="flex items-center gap-3">
            <input
              id="letras-primary-color"
              type="color"
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
              className="h-11 w-14 rounded-xl border border-white/15 bg-transparent cursor-pointer"
            />
            <input
              type="text"
              aria-label={t('Código hexadecimal del color principal', 'Primary color hex code')}
              value={primaryColor}
              onChange={(e) => setPrimaryColor(e.target.value.toUpperCase())}
              onBlur={() => setPrimaryColor(normalizeHexColor(primaryColor, DEFAULT_LETRAS_PRIMARY_COLOR))}
              className="h-11 flex-1 min-w-0 px-3 rounded-xl bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm font-mono uppercase"
            />
          </div>
        </div>

        <div className="min-w-0 flex flex-col">
          <label htmlFor="letras-accent-color" className="mb-2 block text-sm font-medium text-gray-300">
            {t('Color de acento del álbum y cromos', 'Album & stickers accent color')}
          </label>
          <div className="flex items-center gap-3">
            <input
              id="letras-accent-color"
              type="color"
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
              className="h-11 w-14 rounded-xl border border-white/15 bg-transparent cursor-pointer"
            />
            <input
              type="text"
              aria-label={t('Código hexadecimal del color de acento', 'Accent color hex code')}
              value={accentColor}
              onChange={(e) => setAccentColor(e.target.value.toUpperCase())}
              onBlur={() => setAccentColor(normalizeHexColor(accentColor, DEFAULT_LETRAS_ACCENT_COLOR))}
              className="h-11 flex-1 min-w-0 px-3 rounded-xl bg-[rgba(255,255,255,0.05)] border border-white/10 text-sm font-mono uppercase"
            />
          </div>
        </div>
      </div>

      <p className="text-xs text-textSub">
        {t(
          'Los colores se aplican únicamente al escenario 3D del álbum y a los cromos; las pantallas comunes mantienen la apariencia de Stand.',
          'Colors apply only to the 3D album stage and stickers; shared registration and overlay screens keep Stand’s default appearance.',
        )}
      </p>

      {saveMessage && (
        <p
          className={`text-sm ${saveStatus === 'error' ? 'text-red-400' : saveStatus === 'saving' ? 'text-gray-400' : 'text-[#10B981]'}`}
        >
          {localizeOperatorMessage(saveMessage, t)}
        </p>
      )}

      {!embedded && (
        <SaveButton
          onClick={() => void handleSave()}
          disabled={saveStatus === 'saving'}
          className="w-full"
        >
          {t('Guardar configuración', 'Save configuration')}
        </SaveButton>
      )}
    </div>
  )
}
