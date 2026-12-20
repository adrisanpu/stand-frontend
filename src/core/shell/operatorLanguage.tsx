import { createContext, useCallback, useContext, useState, type ReactNode } from 'react'
import LanguageSelect from '../ui/LanguageSelect'

type Language = 'es' | 'en'
type Translate = (spanish: string, english?: string) => string
type OperatorLanguage = {
  language: Language
  setLanguage: (language: Language) => void
  t: Translate
}

const OperatorLanguageContext = createContext<OperatorLanguage>({
  language: 'es',
  setLanguage: () => {},
  t: (spanish) => spanish,
})

export function OperatorLanguageProvider({ children, initialLanguage = 'es' }: { children: ReactNode; initialLanguage?: Language }) {
  const [language, setLanguage] = useState<Language>(initialLanguage)
  const t = useCallback<Translate>((spanish, english) => language === 'en' ? english ?? spanish : spanish, [language])

  return (
    <OperatorLanguageContext.Provider value={{ language, setLanguage, t }}>
      {children}
    </OperatorLanguageContext.Provider>
  )
}

export function useOperatorLanguage() {
  return useContext(OperatorLanguageContext)
}

export function OperatorLanguageSelector() {
  const { language, setLanguage, t } = useOperatorLanguage()
  return (
    <LanguageSelect
      label={t('Idioma', 'Language')}
      value={language}
      onChange={setLanguage}
    />
  )
}
