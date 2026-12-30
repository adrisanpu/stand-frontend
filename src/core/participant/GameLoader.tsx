import { useEffect, useState, type RefObject } from 'react'

const MAX_WAIT_MS = 12000

export default function GameLoader({ lang, label }: { lang: string; label: string }) {
  return (
    <div lang={lang} data-testid="game-loader" className="fixed inset-0 z-[100] flex items-center justify-center bg-[#090c0f]">
      <span aria-hidden="true" className="h-11 w-11 animate-spin rounded-full border-2 border-white/10 border-t-white/80 motion-reduce:animate-pulse" />
      <p role="status" className="sr-only">{label}</p>
    </div>
  )
}

/** Stays on top of an already mounted game until its scene and on-screen images are ready. */
export function GameLoadGate({ sceneReady, rootRef, lang, label }: {
  sceneReady: boolean
  rootRef: RefObject<HTMLElement>
  lang: string
  label: string
}) {
  const [revealed, setRevealed] = useState(false)

  // A stalled download must never leave the participant locked out.
  useEffect(() => {
    const timer = window.setTimeout(() => setRevealed(true), MAX_WAIT_MS)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    if (!sceneReady || revealed) return
    const pending = new Set(Array.from(rootRef.current?.querySelectorAll('img') ?? []).filter(img => !img.complete))
    if (pending.size === 0) {
      setRevealed(true)
      return
    }
    const cleanups = Array.from(pending, img => {
      const done = () => {
        pending.delete(img)
        if (pending.size === 0) setRevealed(true)
      }
      img.addEventListener('load', done)
      img.addEventListener('error', done)
      return () => {
        img.removeEventListener('load', done)
        img.removeEventListener('error', done)
      }
    })
    return () => cleanups.forEach(cleanup => cleanup())
  }, [sceneReady, revealed, rootRef])

  return revealed ? null : <GameLoader lang={lang} label={label} />
}
