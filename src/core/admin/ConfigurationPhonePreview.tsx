import { createPortal } from 'react-dom'
import type { ReactNode } from 'react'

export type ConfigurationPhoneTargets = {
  controls: HTMLElement | null
  screen: HTMLElement | null
  footer: HTMLElement | null
  active: boolean
}

export default function ConfigurationPhonePreview({ targets, controls, children, footer, transitionKey }: {
  targets: ConfigurationPhoneTargets
  controls?: ReactNode
  children: ReactNode
  footer?: ReactNode
  transitionKey?: string
}) {
  if (!targets.active) return null
  return <>
    {targets.controls && controls && createPortal(controls, targets.controls)}
    {targets.screen && createPortal(<div key={transitionKey} className="configuration-phone-content">{children}</div>, targets.screen)}
    {targets.footer && footer && createPortal(footer, targets.footer)}
  </>
}
