import type { ParticipantFieldsConfig, PublicGameResponse } from '../api/publicApi'
import type { ParticipantAppearance } from './theme/appearance'
import { PARTICIPANT_PROFILE_FIELDS, resolveParticipantFields } from './lib/participantFields'

export const QUIZ_MOMENTS = ['disabled', 'after_registration', 'after_game', 'prize', 'raffle'] as const
export type QuizMoment = typeof QUIZ_MOMENTS[number]
export type ParticipantLanguage = 'es' | 'en'
export type FormQuestion = {
  id: string
  text: string
  type?: 'single' | 'multiple' | 'rating'
  options: { title: string; payload: string }[]
  min?: number
  max?: number
}
export type QuizAnswer = string | string[] | number
export type QuizAnswers = Record<string, QuizAnswer>

export function validQuizAnswer(question: FormQuestion, answer: QuizAnswer | undefined): boolean {
  if (question.type === 'rating') return typeof answer === 'number' && Number.isInteger(answer)
    && typeof question.min === 'number' && typeof question.max === 'number'
    && answer >= question.min && answer <= question.max
  const allowed = new Set(question.options.map(option => option.payload))
  if (question.type === 'multiple') return Array.isArray(answer) && answer.length > 0
    && new Set(answer).size === answer.length && answer.every(value => allowed.has(value))
  return typeof answer === 'string' && allowed.has(answer)
}
export type GameFormConfig = {
  registrationTitle: string
  registrationDescription: string
  defaultLanguage?: ParticipantLanguage
  quizTitle: string
  quizDescription: string
  logoKey: string | null
  bannerKey: string | null
  appearance: ParticipantAppearance | null
  quizMoment: QuizMoment
}
export type FormConfig = GameFormConfig
export type GameFormDraft = {
  formConfig: GameFormConfig
  participantFields: ParticipantFieldsConfig
  questions: FormQuestion[]
}
export type GameFormResponse = GameFormDraft & {
  ok: true
  gameId: string
  gameType: string
  logoUrl: string | null
  bannerUrl: string | null
  locked: boolean
  quizPreviousMoment?: Exclude<QuizMoment, 'disabled'> | null
  revision: string
  joinUrl: string
  readOnly: boolean
  loyalty?: PublicGameResponse['loyalty']
  phoneRequiredBy?: 'kivly' | 'prizeEmail' | null
}

export function formDraft(data: GameFormDraft): GameFormDraft {
  return { formConfig: data.formConfig, participantFields: resolveParticipantFields(data.participantFields), questions: data.questions }
}

export function validateFormDraft(data: GameFormDraft, previousQuestions?: FormQuestion[]): string | null {
  for (const key of ['registrationTitle', 'quizTitle'] as const) {
    if (data.formConfig[key].length > 160) return 'Los títulos admiten hasta 160 caracteres.'
  }
  for (const key of ['registrationDescription', 'quizDescription'] as const) {
    if (data.formConfig[key].length > 1000) return 'Las descripciones admiten hasta 1000 caracteres.'
  }
  if (data.questions.length > 50) return 'El cuestionario admite como máximo 50 preguntas.'
  if (data.formConfig.quizMoment !== 'disabled' && !data.questions.length) return 'Añade una pregunta o desactiva el cuestionario.'
  if (new Set(data.questions.map(question => question.id)).size !== data.questions.length) return 'Las preguntas deben tener identificadores únicos.'
  for (const question of data.questions) {
    if (!question.id.trim() || !question.text.trim() || question.text.length > 500) return 'Completa cada pregunta con un máximo de 500 caracteres.'
    if (question.type === 'rating') {
      if (!Number.isInteger(question.min) || !Number.isInteger(question.max)
        || question.min! < -100 || question.max! > 100 || question.min! >= question.max! || question.options.length)
        return 'La escala debe tener valores enteros entre -100 y 100 y un mínimo menor que el máximo.'
      continue
    }
    const unchangedLegacy = question.options.length > 50
      && previousQuestions?.some(previous => JSON.stringify(previous) === JSON.stringify(question))
    if (!question.options.length || (question.options.length > 50 && !unchangedLegacy)) return 'Cada pregunta necesita entre 1 y 50 opciones.'
    if (question.options.some(option => !option.title.trim() || option.title.length > 200 || !option.payload.trim())) return 'Completa las opciones con un máximo de 200 caracteres.'
    if (new Set(question.options.map(option => option.payload)).size !== question.options.length) return 'Las opciones de cada pregunta deben tener valores únicos.'
  }
  return null
}

export function isFormQuestions(value: unknown): value is FormQuestion[] {
  return Array.isArray(value) && value.length <= 50 && value.every(question =>
    !!question && typeof question.id === 'string' && typeof question.text === 'string'
    && (question.type === undefined || ['single', 'multiple', 'rating'].includes(question.type))
    && Array.isArray(question.options)
    && (question.type === 'rating'
      ? question.options.length === 0 && Number.isInteger(question.min) && Number.isInteger(question.max)
        && question.min >= -100 && question.max <= 100 && question.min < question.max
      : question.options.length >= 1)
    && question.options.every((option: FormQuestion['options'][number]) =>
      !!option && typeof option.title === 'string' && typeof option.payload === 'string'))
}

export function isGameFormResponse(value: unknown): value is GameFormResponse {
  if (!value || typeof value !== 'object') return false
  const data = value as GameFormResponse
  const config = data.formConfig
  const nullableText = (text: unknown) => text === null || typeof text === 'string'
  const field = (item: unknown) => item === undefined || (!!item && typeof item === 'object' && !Array.isArray(item)
    && Object.values(item).every(value => typeof value === 'boolean'))
  return data.ok === true && typeof data.gameId === 'string' && typeof data.gameType === 'string'
    && typeof data.revision === 'string' && !!data.revision
    && typeof data.locked === 'boolean' && typeof data.readOnly === 'boolean'
    && (data.quizPreviousMoment === undefined || data.quizPreviousMoment === null
      || QUIZ_MOMENTS.slice(1).some(moment => moment === data.quizPreviousMoment))
    && typeof data.joinUrl === 'string' && !!data.joinUrl
    && (data.loyalty === undefined || (!!data.loyalty
      && ['clubName', 'privacyUrl', 'termsUrl', 'consentVersion'].every(key =>
        typeof data.loyalty?.[key as keyof NonNullable<PublicGameResponse['loyalty']>] === 'string')))
    && (data.phoneRequiredBy === undefined || data.phoneRequiredBy === null
      || data.phoneRequiredBy === 'kivly' || data.phoneRequiredBy === 'prizeEmail')
    && nullableText(data.logoUrl) && nullableText(data.bannerUrl)
    && !!config && ['registrationTitle', 'registrationDescription', 'quizTitle', 'quizDescription']
      .every(key => typeof config[key as keyof GameFormConfig] === 'string')
    && (config.defaultLanguage === undefined || config.defaultLanguage === 'es' || config.defaultLanguage === 'en')
    && nullableText(config.logoKey) && nullableText(config.bannerKey)
    && QUIZ_MOMENTS.includes(config.quizMoment)
    && (config.appearance === null || (!!config.appearance
      && ['dark', 'light'].includes(config.appearance.themeMode)
      && (config.appearance.colors === null || (!!config.appearance.colors
        && /^#[\da-f]{6}$/i.test(config.appearance.colors.primary)
        && /^#[\da-f]{6}$/i.test(config.appearance.colors.accent)))))
    && !!data.participantFields && typeof data.participantFields === 'object' && !Array.isArray(data.participantFields)
    && field(data.participantFields.email) && field(data.participantFields.phone)
    && PARTICIPANT_PROFILE_FIELDS.every(({ key }) => field(data.participantFields[key]))
    && isFormQuestions(data.questions)
}
