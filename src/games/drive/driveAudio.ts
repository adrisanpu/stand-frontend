/**
 * Lightweight Web Audio synthesizer for DRIVE engine, steering/road hum, and stylized crash SFX.
 * Zero external audio assets; safe no-op when Web Audio is unavailable or muted.
 */

type AudioContextCtor = typeof AudioContext

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') return null
  const w = window as unknown as { AudioContext?: AudioContextCtor; webkitAudioContext?: AudioContextCtor }
  return w.AudioContext ?? w.webkitAudioContext ?? null
}

export class DriveAudioEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private engineOsc: OscillatorNode | null = null
  private engineSubOsc: OscillatorNode | null = null
  private engineFilter: BiquadFilterNode | null = null
  private engineGain: GainNode | null = null
  private muted = false
  private running = false
  private disposed = false

  setMuted(muted: boolean): void {
    this.muted = muted
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.24, this.ctx.currentTime, 0.03)
    }
  }

  isMuted(): boolean {
    return this.muted
  }

  private ensureContext(): AudioContext | null {
    if (this.disposed) return null
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume().catch(() => {})
      }
      return this.ctx
    }
    const Ctor = getAudioContextCtor()
    if (!Ctor) return null
    try {
      const ctx = new Ctor()
      const master = ctx.createGain()
      master.gain.value = this.muted ? 0 : 0.24
      master.connect(ctx.destination)

      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.frequency.value = 260
      filter.Q.value = 1.6

      const engineGain = ctx.createGain()
      engineGain.gain.value = 0

      const osc = ctx.createOscillator()
      osc.type = 'sawtooth'
      osc.frequency.value = 62

      const subOsc = ctx.createOscillator()
      subOsc.type = 'triangle'
      subOsc.frequency.value = 31

      osc.connect(filter)
      subOsc.connect(filter)
      filter.connect(engineGain)
      engineGain.connect(master)

      osc.start()
      subOsc.start()

      this.ctx = ctx
      this.masterGain = master
      this.engineFilter = filter
      this.engineGain = engineGain
      this.engineOsc = osc
      this.engineSubOsc = subOsc
      return ctx
    } catch {
      return null
    }
  }

  startEngine(): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.engineGain) return
    this.running = true
    this.engineGain.gain.setTargetAtTime(0.35, ctx.currentTime, 0.12)
  }

  updateEngine(speed: number, wheelAngle: number, active: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineSubOsc || !this.engineFilter || !this.engineGain) return
    const now = this.ctx.currentTime
    if (!active || !this.running) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08)
      return
    }
    const normalized = Math.max(0, Math.min(1, (speed - 24) / 42))
    const turnBoost = Math.abs(wheelAngle) * 14
    const baseFreq = 58 + normalized * 84 + turnBoost
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06)
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.06)
    this.engineFilter.frequency.setTargetAtTime(240 + normalized * 620 + turnBoost * 8, now, 0.06)
    this.engineGain.gain.setTargetAtTime(0.28 + normalized * 0.16, now, 0.08)
  }

  pauseEngine(): void {
    if (!this.ctx || !this.engineGain) return
    this.engineGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05)
  }

  playCrash(kind: 'collision' | 'offroad'): void {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    this.running = false
    const now = ctx.currentTime
    if (this.engineGain) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.04)
    }
    if (this.muted) return

    try {
      // Low arcade thump
      const thump = ctx.createOscillator()
      const thumpGain = ctx.createGain()
      thump.type = 'triangle'
      thump.frequency.setValueAtTime(kind === 'collision' ? 140 : 105, now)
      thump.frequency.exponentialRampToValueAtTime(28, now + 0.36)
      thumpGain.gain.setValueAtTime(0.75, now)
      thumpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.38)
      thump.connect(thumpGain)
      thumpGain.connect(this.masterGain)
      thump.start(now)
      thump.stop(now + 0.4)

      // Filtered noise burst for tire skid / metallic crunch
      const length = Math.floor(ctx.sampleRate * 0.32)
      const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
      const data = buffer.getChannelData(0)
      for (let i = 0; i < length; i++) {
        data[i] = (Math.random() * 2 - 1) * (1 - i / length)
      }
      const noise = ctx.createBufferSource()
      noise.buffer = buffer
      const noiseFilter = ctx.createBiquadFilter()
      noiseFilter.type = 'bandpass'
      noiseFilter.frequency.value = kind === 'collision' ? 780 : 480
      noiseFilter.Q.value = 0.9
      const noiseGain = ctx.createGain()
      noiseGain.gain.setValueAtTime(0.5, now)
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
      noise.connect(noiseFilter)
      noiseFilter.connect(noiseGain)
      noiseGain.connect(this.masterGain)
      noise.start(now)
    } catch {
      // Ignore Web Audio scheduling errors on restricted browsers
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.running = false
    try {
      this.engineOsc?.stop()
      this.engineSubOsc?.stop()
    } catch {
      // ignore
    }
    if (this.ctx) {
      void this.ctx.close().catch(() => {})
    }
    this.ctx = null
    this.masterGain = null
    this.engineOsc = null
    this.engineSubOsc = null
    this.engineFilter = null
    this.engineGain = null
  }
}
