// One gesture unlocks the reel and the later server-triggered reveal on mobile.
let context: AudioContext | undefined
let muted = false

export function soundEnabled() {
  return !muted
}

export function unlockSound(enabled = !muted) {
  muted = !enabled
  if (!window.AudioContext) return
  try {
    if (muted) {
      void context?.close().catch(() => {})
      context = undefined
      return
    }
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch { /* The visual feedback also works when sound is blocked. */ }
}

function ping(hz: number, end: number, seconds: number, level: number) {
  const ctx = context
  if (!ctx || muted || ctx.state !== 'running') return
  const at = ctx.currentTime
  const osc = ctx.createOscillator()
  const envelope = ctx.createGain()
  osc.frequency.setValueAtTime(hz, at)
  osc.frequency.exponentialRampToValueAtTime(end, at + seconds)
  envelope.gain.setValueAtTime(0, at)
  envelope.gain.linearRampToValueAtTime(level, at + .004)
  envelope.gain.exponentialRampToValueAtTime(.0001, at + seconds)
  osc.connect(envelope).connect(ctx.destination)
  osc.start(at)
  osc.stop(at + seconds)
}

// Slightly inharmonic partials give the last few detents a longer metallic ring.
export function reelTick(remaining: number) {
  if (remaining > 4) return ping(980, 530, .065, .049)
  const hz = 1310 - remaining * 130
  ping(hz, hz * .99, .56, .11)
  ping(hz * 2.67, hz * 2.61, .22, .028)
  ping(350, 125, .09, .09)
}

export function impact() {
  ping(190, 43, .52, .28)
  ping(1520, 1490, .94, .08)
  ping(2280, 2250, 1.15, .043)
  ping(4030, 4000, .48, .016)
}

export function whoosh() {
  const audio = context
  if (!audio || muted || audio.state !== 'running') return
  const buffer = audio.createBuffer(1, Math.floor(audio.sampleRate * .52), audio.sampleRate)
  const noise = buffer.getChannelData(0)
  for (let i = 0; i < noise.length; i++) noise[i] = Math.random() * 2 - 1
  const air = audio.createBufferSource()
  air.buffer = buffer
  const filter = audio.createBiquadFilter()
  filter.type = 'bandpass'
  const gain = audio.createGain()
  const start = audio.currentTime
  filter.frequency.setValueAtTime(340, start)
  filter.frequency.exponentialRampToValueAtTime(2400, start + .29)
  filter.frequency.exponentialRampToValueAtTime(185, start + .5)
  gain.gain.setValueAtTime(0, start)
  gain.gain.linearRampToValueAtTime(.32, start + .27)
  gain.gain.exponentialRampToValueAtTime(.0001, start + .51)
  air.connect(filter).connect(gain).connect(audio.destination)
  air.start(start)
}
