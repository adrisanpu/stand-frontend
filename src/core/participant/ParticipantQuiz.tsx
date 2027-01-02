import { useEffect, useRef, useState, type ReactNode } from 'react'
import { publicApi, type ParticipantQuizState, type PublicGameResponse } from '../../api/publicApi'
import { validQuizAnswer, type FormQuestion, type QuizAnswers, type QuizAnswer } from '../formConfig'
import { FormHeader, QuizFields } from './FormPresentation'
import { useParticipantLanguage } from './participantLanguage'

/** The questionnaire card exactly as participants see it; shared with the operator preview. */
export function QuizCard({ title, description, logoUrl, bannerUrl, questions, answers, saving = false, namePrefix, activeQuestionId, onChange, onComplete, onBack }: {
  title?: string
  description: string
  logoUrl?: string | null
  bannerUrl?: string | null
  questions: FormQuestion[]
  answers: QuizAnswers
  saving?: boolean
  namePrefix?: string
  activeQuestionId?: string | null
  onChange: (questionId: string, payload: QuizAnswer) => void
  onComplete?: (answers: QuizAnswers) => void
  onBack?: () => void
}) {
  const { t } = useParticipantLanguage()
  const [index, setIndex] = useState(0)
  useEffect(() => {
    if (!activeQuestionId) return
    const targetIdx = questions.findIndex(item => item.id === activeQuestionId)
    if (targetIdx >= 0) setIndex(targetIdx)
  }, [activeQuestionId, questions])
  const currentIndex = Math.min(index, Math.max(questions.length - 1, 0))
  const question = questions[currentIndex]
  const advance = (next: QuizAnswers) => {
    if (!question || !validQuizAnswer(question, next[question.id])) return
    if (currentIndex < questions.length - 1) setIndex(currentIndex + 1)
    else if (questions.every(item => validQuizAnswer(item, next[item.id]))) onComplete?.(next)
  }
  return <div className="quiz-card space-y-5 rounded-xl bg-club !min-h-0 p-4 text-textMain">
    <FormHeader title={title} description={description} logoUrl={logoUrl} bannerUrl={bannerUrl} />
    {questions.length > 1 && question && (
      <div className="overlay-game-host__quiz-progress" aria-hidden="true">
        <div className="overlay-game-host__quiz-track">
          <div
            className="overlay-game-host__quiz-fill"
            style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
          />
        </div>
        <span className="font-mono text-xs text-textSub tabular-nums">
          {currentIndex + 1} / {questions.length}
        </span>
      </div>
    )}
    {question && <div key={question.id} className="space-y-5">
      <QuizFields questions={[question]} answers={answers} disabled={saving} namePrefix={namePrefix}
        onChange={(id, value) => {
          onChange(id, value)
          if (question.type !== 'multiple' && question.type !== 'rating') advance({ ...answers, [id]: value })
        }} />
      <div className="flex justify-between gap-3 pt-1">
        {currentIndex > 0 && <button type="button" disabled={saving} className="rounded-full border border-current/25 px-5 py-2.5 text-sm font-medium"
          onClick={() => setIndex(currentIndex - 1)}>{t('Anterior')}</button>}
        {(question.type === 'multiple' || question.type === 'rating' || validQuizAnswer(question, answers[question.id]))
          && <button type="button" disabled={saving || !validQuizAnswer(question, answers[question.id])}
            className="ml-auto rounded-full bg-primary px-6 py-2.5 text-sm font-semibold disabled:opacity-40"
            onClick={() => advance(answers)}>{t('Confirmar')}</button>}
      </div>
    </div>}
    {saving && <p role="status">{t('Guardando…')}</p>}
    {onBack && <button type="button" className="underline" disabled={saving} onClick={onBack}>
      {t('Volver al juego')}
    </button>}
  </div>
}

export default function ParticipantQuiz({ gameId, playerToken, gameMeta, children, onActiveChange, waitForPostGameQuiz }: {
  waitForPostGameQuiz?: boolean
  gameId: string
  playerToken: string | null
  gameMeta: PublicGameResponse
  children: ReactNode
  onActiveChange?: (active: boolean) => void
}) {
  const { t } = useParticipantLanguage()
  const enabled = !!playerToken && !!gameMeta.formConfig && gameMeta.formConfig.quizMoment !== 'disabled'
  const [quiz, setQuiz] = useState<ParticipantQuizState | null>(null)
  const [answers, setAnswers] = useState<QuizAnswers>({})
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const [saving, setSaving] = useState(false)
  const [changed, setChanged] = useState(false)
  const [retry, setRetry] = useState(0)
  const busy = useRef(false)
  const lastRevision = useRef<string | null>(null)

  useEffect(() => {
    setQuiz(null)
    setAnswers({})
    setOpen(false)
    setError(false)
    setChanged(false)
    lastRevision.current = null
  }, [gameId, playerToken])

  useEffect(() => {
    if (!enabled || !playerToken) return
    let cancelled = false
    let timer: ReturnType<typeof setTimeout>
    const refresh = async () => {
      try {
        const data = await publicApi.getPlayer(playerToken, gameId)
        if (cancelled) return
        if (!data.ok || !data.quiz) throw new Error('Invalid quiz state')
        const nextQuiz = data.quiz
        const revisionChanged = lastRevision.current !== null && lastRevision.current !== nextQuiz.revision
        lastRevision.current = nextQuiz.revision
        if (revisionChanged) setChanged(true)
        setQuiz(current => current?.completed ? current : nextQuiz)
        const questions = data.quiz.questions
        setAnswers(current => revisionChanged ? {} : Object.fromEntries(Object.entries(current).filter(([id, value]) =>
          questions.some(q => q.id === id && (validQuizAnswer(q, value)
            || (q.type === 'multiple' && Array.isArray(value) && value.length === 0))))))
        setError(false)
        if (!data.quiz.completed) timer = setTimeout(poll, 10000)
      } catch {
        if (!cancelled) setError(true)
      }
    }
    const poll = () => {
      if (document.visibilityState === 'visible') void refresh()
      else timer = setTimeout(poll, 10000)
    }
    void refresh()
    return () => { cancelled = true; clearTimeout(timer) }
  }, [gameId, playerToken, enabled, retry])

  const mandatory = (quiz?.moment ?? gameMeta.formConfig?.quizMoment) === 'after_registration'
    || (quiz?.moment === 'after_game' && quiz.finished)
    || (!quiz && waitForPostGameQuiz === true && gameMeta.formConfig?.quizMoment === 'after_game')
  const needsQuiz = !!quiz && quiz.moment !== 'disabled' && !quiz.completed && (mandatory || open)
  const invitation = quiz && !quiz.completed && !mandatory
    && (quiz.moment === 'raffle' || (quiz.moment === 'prize' && quiz.prizePending))

  useEffect(() => {
    onActiveChange?.(enabled && needsQuiz)
    return () => onActiveChange?.(false)
  }, [enabled, needsQuiz, onActiveChange])

  if (!enabled) return <>{children}</>

  const submit = async (submittedAnswers: QuizAnswers = answers) => {
    if (!quiz || !playerToken || busy.current) return
    busy.current = true
    setSaving(true)
    setError(false)
    try {
      const data = await publicApi.submitQuiz(gameId, playerToken, submittedAnswers, quiz.revision)
      if (!data.ok || !data.quiz?.completed) throw new Error('Quiz not confirmed')
      setQuiz(data.quiz)
      setOpen(false)
      window.dispatchEvent(new Event('participant-quiz-completed'))
    } catch {
      setError(true)
    } finally {
      busy.current = false
      setSaving(false)
    }
  }

  return <>
    {error && <div role="alert" className="mb-4 space-y-2">
      <p>{t('No se pudo confirmar el cuestionario. Tus respuestas no se han descartado.')}</p>
      <button type="button" className="underline" disabled={saving} onClick={() => quiz
        ? void submit(answers) : setRetry(value => value + 1)}>
        {t(quiz ? 'Reintentar envío' : 'Recargar cuestionario')}
      </button>
    </div>}
    {changed && <p role="status" className="mb-4 text-sm">{t('El cuestionario ha cambiado. Revisa y responde de nuevo.')}</p>}
    {!quiz && mandatory && !error && <p role="status">{t('Cargando cuestionario…')}</p>}
    {needsQuiz && quiz &&
      <QuizCard key={quiz.revision} title={gameMeta.formConfig?.quizTitle || undefined}
        description={gameMeta.formConfig?.quizDescription || ''}
        logoUrl={gameMeta.formLogoUrl} bannerUrl={gameMeta.formBannerUrl}
        questions={quiz.questions} answers={answers} saving={saving}
        onChange={(id, payload) => setAnswers(current => ({ ...current, [id]: payload }))}
        onComplete={next => void submit(next)}
        onBack={mandatory ? undefined : () => setOpen(false)} />}
    {invitation && !open && <div className="mb-4 space-y-2 rounded-xl border border-primary/30 p-4">
      <p>{t(quiz.moment === 'raffle'
        ? 'Completa el cuestionario para participar en el sorteo.'
        : 'Tu premio está reservado. Completa el cuestionario para recibirlo.')}</p>
      <button type="button" className="rounded-xl bg-primary px-4 py-3 font-semibold" onClick={() => setOpen(true)}>
        {t('Responder cuestionario')}
      </button>
    </div>}
    {(!mandatory || quiz?.completed) && !needsQuiz && children}
  </>
}
