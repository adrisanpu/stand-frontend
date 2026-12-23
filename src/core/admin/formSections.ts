import type { GameFormDraft } from '../formConfig'

export type FormSection = 'registration' | 'questionnaire'
export const FORM_SECTIONS: FormSection[] = ['registration', 'questionnaire']

export function withFormSection(base: GameFormDraft, source: GameFormDraft, section: FormSection): GameFormDraft {
  const config = { ...base.formConfig }
  if (section === 'registration') {
    config.defaultLanguage = source.formConfig.defaultLanguage
    config.logoKey = source.formConfig.logoKey
    config.appearance = source.formConfig.appearance
    config.registrationTitle = source.formConfig.registrationTitle
    config.registrationDescription = source.formConfig.registrationDescription
  } else if (section === 'questionnaire') {
    config.quizTitle = source.formConfig.quizTitle
    config.quizDescription = source.formConfig.quizDescription
    config.quizMoment = source.formConfig.quizMoment
  }
  return {
    formConfig: config,
    participantFields: section === 'registration' ? source.participantFields : base.participantFields,
    questions: section === 'questionnaire' ? source.questions : base.questions,
  }
}

export function formSectionEqual(a: GameFormDraft, b: GameFormDraft, section: FormSection): boolean {
  return JSON.stringify(withFormSection(a, b, section)) === JSON.stringify(a)
}
