type Language = 'es' | 'en'

export default function LanguageSelect({ label, value, onChange, className = '' }: {
  label: string
  value: Language
  onChange: (value: Language) => void
  className?: string
}) {
  return <label className={`inline-flex items-center gap-2 text-sm ${className}`}>
    <span>{label}</span>
    <select value={value} onChange={event => {
      if (event.target.value === 'es' || event.target.value === 'en') onChange(event.target.value)
    }} className="h-9 rounded-lg border border-current/20 bg-surface px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary">
      <option value="es">ES</option>
      <option value="en">EN</option>
    </select>
  </label>
}
