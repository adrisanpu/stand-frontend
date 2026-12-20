import { useId } from 'react'
import type { FormQuestion, QuizAnswers, QuizAnswer } from '../formConfig'
import { useParticipantLanguage } from './participantLanguage'

export type FormHeaderProps = {
  title?: string
  description: string
  logoUrl?: string | null
  bannerUrl?: string | null
}

export function FormHeader({ title, description, logoUrl, bannerUrl }: FormHeaderProps) {
  return <header className="space-y-3">
    {bannerUrl && <img src={bannerUrl} alt="" className="max-h-44 w-full rounded-xl object-cover" />}
    {logoUrl && <img src={logoUrl} alt="" className="participant-form-logo mx-auto max-h-32 sm:max-h-36 max-w-[88%] object-contain" />}
    {title && <h2 className="break-words text-2xl font-semibold">{title}</h2>}
    {description && <p className="whitespace-pre-wrap break-words text-sm">{description}</p>}
  </header>
}

export type QuizFieldsProps = {
  questions: FormQuestion[]
  answers: QuizAnswers
  onChange: (questionId: string, payload: QuizAnswer) => void
  disabled?: boolean
  namePrefix?: string
}

export function QuizFields({ questions, answers, onChange, disabled = false, namePrefix }: QuizFieldsProps) {
  const id = useId()
  const { t } = useParticipantLanguage()
  return <div className="space-y-5">
    {questions.map(question => <fieldset key={question.id} disabled={disabled} className="space-y-2">
      <legend className="mb-2 font-medium">{question.text}</legend>
      {question.type === 'rating' ? <div className="space-y-3">
        <input type="range" min={question.min} max={question.max} step={1}
          aria-label={question.text} value={typeof answers[question.id] === 'number' ? answers[question.id] as number : question.min}
          onChange={event => onChange(question.id, Number(event.target.value))}
          onPointerUp={event => { if (answers[question.id] === undefined) onChange(question.id, Number(event.currentTarget.value)) }}
          onKeyDown={event => {
            if (answers[question.id] === undefined && event.key === 'Home' && question.min !== undefined)
              onChange(question.id, question.min)
          }}
          className="w-full accent-primary" />
        <div className="flex justify-between text-sm"><span>{question.min}</span>
          <strong>{answers[question.id] ?? t('Sin seleccionar')}</strong><span>{question.max}</span></div>
      </div> : <>
      {question.options.map(option => <label key={option.payload}
        className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-current/25 p-3">
        <input type={question.type === 'multiple' ? 'checkbox' : 'radio'} name={`${namePrefix ?? id}-${question.id}`} value={option.payload}
          checked={question.type === 'multiple'
            ? Array.isArray(answers[question.id]) && (answers[question.id] as string[]).includes(option.payload)
            : answers[question.id] === option.payload}
          onChange={event => {
            if (question.type !== 'multiple') onChange(question.id, option.payload)
            else {
              const current = Array.isArray(answers[question.id]) ? answers[question.id] as string[] : []
              onChange(question.id, event.target.checked ? [...current, option.payload] : current.filter(value => value !== option.payload))
            }
          }} />
        <span className="break-words">{option.title}</span>
      </label>)}
      </>}
    </fieldset>)}
  </div>
}
