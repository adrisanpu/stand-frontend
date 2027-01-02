import type { FormEvent } from 'react'

export default function Empareja2ValidationDock({
  ownCode, partnerCode, onPartnerCodeChange, onSubmit, submitting = false,
  feedback, feedbackInfo = false, recovering = false, onRecover, inputId = 'empareja2-partner-code', labels,
}: {
  ownCode: string
  partnerCode: string
  onPartnerCodeChange: (value: string) => void
  onSubmit: (event: FormEvent) => void
  submitting?: boolean
  feedback?: string | null
  feedbackInfo?: boolean
  recovering?: boolean
  onRecover?: () => void
  inputId?: string
  labels: {
    yourCode: string; partnerCode: string; unavailable: string; validateAction: string
    validating: string; recoverStatus: string; checkingStatus: string
  }
}) {
  return <form onSubmit={onSubmit} className="empareja2-stage__dock" noValidate>
    <div className="empareja2-stage__dock-grid">
      <div className="empareja2-stage__code-box">
        <span className="empareja2-stage__code-label">{labels.yourCode}</span>
        <output className="empareja2-stage__own-code" aria-label={labels.yourCode}>
          {ownCode || labels.unavailable}
        </output>
      </div>
      <div className="empareja2-stage__code-box">
        <label htmlFor={inputId} className="empareja2-stage__code-label">{labels.partnerCode}</label>
        <input id={inputId} type="text" inputMode="numeric" autoComplete="off" maxLength={4}
          value={partnerCode} disabled={submitting}
          onChange={event => onPartnerCodeChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
          placeholder="0000" className="empareja2-stage__code-input" />
      </div>
    </div>
    {feedback && <p role="alert" className={`empareja2-stage__feedback ${feedbackInfo ? 'empareja2-stage__feedback--info' : 'empareja2-stage__feedback--error'}`}>
      {feedback}
    </p>}
    <button type="submit" disabled={submitting} className="empareja2-stage__submit">
      {submitting ? labels.validating : labels.validateAction}
    </button>
    {onRecover && <button type="button" disabled={recovering} onClick={onRecover} className="empareja2-stage__secondary-btn">
      {recovering ? labels.checkingStatus : labels.recoverStatus}
    </button>}
  </form>
}
