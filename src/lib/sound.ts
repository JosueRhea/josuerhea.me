/**
 * Cozy, procedural sound: everything is synthesised with Web Audio, no files.
 * - a soft outdoor bed (breeze + the odd bird) while you're down in the town
 * - high-altitude wind as the map pulls out to the world, plus a whoosh while scrolling
 * - the toy plane's little propeller buzz, panned to where it is on screen
 * - small paper/pin sounds for the postcards, and soft ticks on links and buttons
 *
 * Browsers only allow audio after a click/tap/key, so it unlocks on the first one.
 */

type Ui = 'tick' | 'click' | 'open' | 'close' | 'flip' | 'pop' | 'chime'
type Frame = { near: number; localness: number; zoomSpeed: number; plane: { on: boolean; pan: number; speed: number } }

const KEY = 'sound'
const listeners = new Set<(on: boolean) => void>()

class Sound {
  private ctx: AudioContext | null = null
  private master!: GainNode
  private fx!: GainNode // a touch of echo for birds and chimes
  private noise!: AudioBuffer
  private brown!: AudioBuffer
  private town!: GainNode
  private sky!: GainNode
  private whoosh!: GainNode
  private planeGain!: GainNode
  private planePan!: StereoPannerNode
  private planeOsc: OscillatorNode[] = []
  private birdsTimer = 0
  private localness = 1
  private firstStart = 0
  enabled = true

  constructor() {
    if (typeof window === 'undefined') return
    try {
      this.enabled = localStorage.getItem(KEY) !== 'off'
    } catch {
      /* private mode: default on */
    }
    const unlock = () => {
      if (this.enabled) this.start()
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
  }

  onChange(fn: (on: boolean) => void) {
    listeners.add(fn)
    return () => void listeners.delete(fn)
  }

  toggle() {
    // the click that unlocked audio shouldn't also switch it straight back off
    if (this.enabled && performance.now() - this.firstStart < 500) return listeners.forEach((fn) => fn(true))
    this.enabled = !this.enabled
    try {
      localStorage.setItem(KEY, this.enabled ? 'on' : 'off')
    } catch {
      /* ignore */
    }
    if (this.enabled) this.start()
    else if (this.ctx) this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15)
    listeners.forEach((fn) => fn(this.enabled))
  }

  private start() {
    if (!this.ctx) {
      this.build()
      this.firstStart = performance.now()
    }
    const ctx = this.ctx!
    void ctx.resume()
    this.master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.4)
  }

  private build() {
    const ctx = new AudioContext()
    this.ctx = ctx
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -18
    comp.connect(ctx.destination)
    this.master = ctx.createGain()
    this.master.gain.value = 0
    this.master.connect(comp)

    // small, dark echo
    const delay = ctx.createDelay(1)
    delay.delayTime.value = 0.21
    const fb = ctx.createGain()
    fb.gain.value = 0.28
    const damp = ctx.createBiquadFilter()
    damp.type = 'lowpass'
    damp.frequency.value = 2400
    this.fx = ctx.createGain()
    this.fx.gain.value = 0.35
    this.fx.connect(delay)
    delay.connect(damp)
    damp.connect(fb)
    fb.connect(delay)
    damp.connect(this.master)

    this.noise = this.makeNoise(false)
    this.brown = this.makeNoise(true)

    // breeze in the town: brown noise, low-passed, slowly swelling
    this.town = ctx.createGain()
    this.town.gain.value = 0
    this.town.connect(this.master)
    this.loopNoise(this.brown, 'lowpass', 520, 0.5, this.town, 0.09, 0.07)

    // up high: a wider, airier wind for the world map
    this.sky = ctx.createGain()
    this.sky.gain.value = 0
    this.sky.connect(this.master)
    this.loopNoise(this.brown, 'bandpass', 380, 0.6, this.sky, 0.05, 0.11)

    // the whoosh you hear while scrolling the zoom
    this.whoosh = ctx.createGain()
    this.whoosh.gain.value = 0
    this.whoosh.connect(this.master)
    this.loopNoise(this.noise, 'bandpass', 900, 0.8, this.whoosh, 0, 0)

    // the toy plane: two detuned buzzes with a propeller flutter
    this.planePan = ctx.createStereoPanner()
    this.planeGain = ctx.createGain()
    this.planeGain.gain.value = 0
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1100
    const flutter = ctx.createGain()
    flutter.gain.value = 0.6
    const lfo = ctx.createOscillator()
    lfo.frequency.value = 28
    const lfoAmt = ctx.createGain()
    lfoAmt.gain.value = 0.4
    lfo.connect(lfoAmt).connect(flutter.gain)
    lfo.start()
    for (const [type, f] of [['sawtooth', 96], ['triangle', 193]] as const) {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.value = f
      o.connect(lp)
      o.start()
      this.planeOsc.push(o)
    }
    lp.connect(flutter).connect(this.planeGain).connect(this.planePan).connect(this.master)

    this.scheduleBirds()
  }

  private makeNoise(brown: boolean) {
    const ctx = this.ctx!
    const len = ctx.sampleRate * 3
    const buf = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch)
      let last = 0
      for (let i = 0; i < len; i++) {
        const w = Math.random() * 2 - 1
        if (brown) {
          last = (last + 0.02 * w) / 1.02
          d[i] = last * 3.5
        } else d[i] = w
      }
    }
    return buf
  }

  /** a looping noise source through a filter, with an optional slow swell */
  private loopNoise(buf: AudioBuffer, type: BiquadFilterType, freq: number, q: number, out: AudioNode, swellRate: number, swellDepth: number) {
    const ctx = this.ctx!
    const src = ctx.createBufferSource()
    src.buffer = buf
    src.loop = true
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = freq
    f.Q.value = q
    const g = ctx.createGain()
    g.gain.value = 1
    if (swellRate > 0) {
      const lfo = ctx.createOscillator()
      lfo.frequency.value = swellRate
      const amt = ctx.createGain()
      amt.gain.value = swellDepth * 4
      lfo.connect(amt).connect(g.gain)
      lfo.start()
      const fl = ctx.createOscillator()
      fl.frequency.value = swellRate * 0.7
      const famt = ctx.createGain()
      famt.gain.value = freq * 0.35
      fl.connect(famt).connect(f.frequency)
      fl.start()
    }
    src.connect(f).connect(g).connect(out)
    src.start(0, Math.random() * buf.duration)
  }

  private scheduleBirds() {
    window.clearTimeout(this.birdsTimer)
    this.birdsTimer = window.setTimeout(() => {
      if (this.enabled && this.localness > 0.4 && document.visibilityState === 'visible') this.bird()
      this.scheduleBirds()
    }, 2500 + Math.random() * 6000)
  }

  private bird() {
    const ctx = this.ctx!
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.random() * 1.6 - 0.8
    const out = ctx.createGain()
    out.gain.value = 0.05 * this.localness
    out.connect(pan)
    pan.connect(this.master)
    pan.connect(this.fx)
    const t0 = ctx.currentTime + 0.05
    const kind = Math.random()
    const note = (t: number, f0: number, f1: number, dur: number) => {
      const o = ctx.createOscillator()
      o.type = 'sine'
      o.frequency.setValueAtTime(f0, t)
      o.frequency.exponentialRampToValueAtTime(f1, t + dur)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(1, t + dur * 0.2)
      g.gain.exponentialRampToValueAtTime(0.001, t + dur)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + dur + 0.02)
    }
    if (kind < 0.5) {
      // a quick trill
      const n = 3 + Math.floor(Math.random() * 4)
      const base = 2800 + Math.random() * 1400
      for (let i = 0; i < n; i++) note(t0 + i * 0.085, base, base * 1.25, 0.06)
    } else {
      // a two-note "fee-bee"
      const base = 3000 + Math.random() * 800
      note(t0, base * 1.12, base * 1.08, 0.26)
      note(t0 + 0.34, base * 0.9, base * 0.86, 0.3)
    }
  }

  /** called every frame by the map */
  frame({ near, localness, zoomSpeed, plane }: Frame) {
    this.localness = localness * near
    const ctx = this.ctx
    if (!ctx || !this.enabled) return
    const t = ctx.currentTime
    this.town.gain.setTargetAtTime(0.16 * localness * near, t, 0.3)
    this.sky.gain.setTargetAtTime(0.22 * (1 - localness) * near, t, 0.6)
    this.whoosh.gain.setTargetAtTime(Math.min(0.1, zoomSpeed * 25) * near, t, 0.12)
    this.planeGain.gain.setTargetAtTime(plane.on ? 0.035 : 0, t, plane.on ? 0.25 : 0.5)
    this.planePan.pan.setTargetAtTime(Math.max(-0.9, Math.min(0.9, plane.pan)), t, 0.1)
    const pitch = 1 + Math.min(0.25, plane.speed * 0.02)
    this.planeOsc[0].frequency.setTargetAtTime(96 * pitch, t, 0.2)
    this.planeOsc[1].frequency.setTargetAtTime(193 * pitch, t, 0.2)
  }

  ui(kind: Ui, delay = 0) {
    const ctx = this.ctx
    if (!ctx || !this.enabled || ctx.state !== 'running') return
    const t = ctx.currentTime + delay
    const tone = (f: number, dur: number, vol: number, type: OscillatorType = 'sine', f1?: number, echo = false) => {
      const o = ctx.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(f, t)
      if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
      o.connect(g).connect(this.master)
      if (echo) g.connect(this.fx)
      o.start(t)
      o.stop(t + dur + 0.05)
    }
    const rustle = (f0: number, f1: number, dur: number, vol: number) => {
      const src = ctx.createBufferSource()
      src.buffer = this.noise
      const f = ctx.createBiquadFilter()
      f.type = 'bandpass'
      f.Q.value = 1.2
      f.frequency.setValueAtTime(f0, t)
      f.frequency.exponentialRampToValueAtTime(f1, t + dur)
      const g = ctx.createGain()
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(vol, t + dur * 0.3)
      g.gain.exponentialRampToValueAtTime(0.0008, t + dur)
      src.connect(f).connect(g).connect(this.master)
      src.start(t, Math.random() * 2)
      src.stop(t + dur + 0.05)
    }
    switch (kind) {
      case 'tick': // a soft paper tap
        rustle(3200, 2400, 0.05, 0.05)
        tone(1800, 0.04, 0.012, 'triangle')
        break
      case 'click':
        tone(880, 0.09, 0.05, 'triangle', 660)
        break
      case 'pop': // a pin going in
        tone(900, 0.1, 0.07, 'sine', 320)
        break
      case 'open': // unpinned and lifted off the board
        tone(620, 0.09, 0.05, 'sine', 1100)
        rustle(700, 2600, 0.38, 0.12)
        break
      case 'flip':
        rustle(1400, 3600, 0.28, 0.09)
        break
      case 'close':
        rustle(2600, 700, 0.34, 0.1)
        tone(1000, 0.09, 0.04, 'sine', 560)
        break
      case 'chime': // the plane arrives: two warm marimba-ish notes
        tone(784, 0.5, 0.045, 'sine', undefined, true)
        tone(1568, 0.25, 0.012, 'sine')
        {
          const t2 = delay + 0.12
          this.ui2(1047, t2)
        }
        break
    }
  }

  private ui2(f: number, delay: number) {
    const ctx = this.ctx!
    const t = ctx.currentTime + delay
    const o = ctx.createOscillator()
    o.frequency.value = f
    const g = ctx.createGain()
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(0.04, t + 0.008)
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.6)
    o.connect(g)
    g.connect(this.master)
    g.connect(this.fx)
    o.start(t)
    o.stop(t + 0.65)
  }
}

export const sound = new Sound()
