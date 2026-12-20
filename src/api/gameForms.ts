import { api } from './api'
import { isGameFormResponse, validateFormDraft, type FormQuestion, type GameFormDraft, type GameFormResponse } from '../core/formConfig'
import { resolveParticipantFields } from '../core/lib/participantFields'

function confirmed(data: unknown, gameId: string): GameFormResponse {
  if (!isGameFormResponse(data) || data.gameId !== gameId) throw new Error('Invalid game form response')
  return data
}

export async function getGameForm(gameId: string): Promise<GameFormResponse> {
  return confirmed(await api.get(`/v2/events/${encodeURIComponent(gameId)}/form`), gameId)
}

export async function saveGameForm(gameId: string, draft: GameFormDraft, expectedRevision: string, previousQuestions?: FormQuestion[]): Promise<GameFormResponse> {
  const invalid = validateFormDraft(draft, previousQuestions)
  if (invalid) throw new Error(invalid)
  const saved = confirmed(await api.put(`/v2/events/${encodeURIComponent(gameId)}/form`, { gameId, form: { ...draft, expectedRevision } }), gameId)
  if (draft.formConfig.defaultLanguage !== undefined && saved.formConfig.defaultLanguage !== draft.formConfig.defaultLanguage)
    throw new Error('Default participant language was not confirmed')
  if (JSON.stringify(resolveParticipantFields(saved.participantFields)) !== JSON.stringify(resolveParticipantFields(draft.participantFields)))
    throw new Error('Participant fields were not confirmed')
  const comparableQuestions = (questions: FormQuestion[]) => questions.map(question => ({
    id: question.id, text: question.text.trim(), type: question.type ?? 'single',
    options: question.options.map(option => ({ title: option.title.trim(), payload: option.payload })),
    ...(question.type === 'rating' ? { min: question.min, max: question.max } : {}),
  }))
  if (JSON.stringify(comparableQuestions(saved.questions)) !== JSON.stringify(comparableQuestions(draft.questions)))
    throw new Error('Questionnaire questions were not confirmed')
  return saved
}

export async function exportFormResults(gameId: string) {
  return api.get(`/v2/events/${encodeURIComponent(gameId)}/quiz`)
}
