/**
 * Lightweight zero-asset Web Audio retro SFX synthesizer for «SUDORÍN · Cruces de Barcelona».
 * Completely optional — safely degrades to no-op if AudioContext is unavailable or muted.
 */

class SudorinAudio {
  private ctx: AudioContext | null = null
  private muted = false

  setMuted(muted: boolean): void {
    this.muted = muted
  }

  isMuted(): boolean {
    return this.muted
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!AudioCtx) return null
    if (!this.ctx) {
      this.ctx = new AudioCtx()
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {})
    }
    return this.ctx
  }

  private beep(freqStart: number, freqEnd: number, durationSec: number, type: OscillatorType = 'triangle', gainPeak = 0.08): void {
    const ctx = this.ensureContext()
    if (!ctx) return
    const now = ctx.currentTime
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.type = type
    osc.frequency.setValueAtTime(freqStart, now)
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec)
    gain.gain.setValueAtTime(0.0001, now)
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec)
    osc.connect(gain)
    gain.connect(ctx.destination)
    osc.start(now)
    osc.stop(now + durationSec + 0.02)
  }

  playHop(): void {
    this.beep(260, 460, 0.08, 'triangle', 0.07)
  }

  playBlocked(): void {
    this.beep(150, 110, 0.07, 'square', 0.04)
  }

  playImpact(): void {
    this.beep(220, 62, 0.22, 'sawtooth', 0.11)
  }

  playCrankClick(): void {
    this.beep(420, 620, 0.05, 'square', 0.05)
  }

  playCapsuleBounce(): void {
    this.beep(320, 190, 0.09, 'triangle', 0.07)
  }

  playCapsuleOpen(redeemable: boolean): void {
    if (redeemable) {
      this.beep(440, 660, 0.14, 'triangle', 0.09)
      window.setTimeout(() => this.beep(660, 880, 0.18, 'triangle', 0.09), 110)
    } else {
      this.beep(340, 240, 0.16, 'triangle', 0.07)
    }
  }
}

export const sudorinAudio = new SudorinAudio()
