export type EngineKind = 'auto' | 'bike' | 'car' | 'bus'

class SoundEngine {
  private ctx: AudioContext | null = null
  private masterGain: GainNode | null = null
  private engineGain: GainNode | null = null
  private roadGain: GainNode | null = null
  private osc1: OscillatorNode | null = null
  private osc2: OscillatorNode | null = null
  private lfo: OscillatorNode | null = null
  private lfoGain: GainNode | null = null
  private filter: BiquadFilterNode | null = null
  private noiseSource: AudioBufferSourceNode | null = null
  private activeKind: EngineKind | null = null
  private muted = false
  private soundVolume = 0.75
  private musicVolume = 0.35
  private musicGain: GainNode | null = null
  private musicTimer: number | null = null
  private running = false
  private lastTickTime = 0
  private lastCrashTime = 0
  private crashNoiseBuf: AudioBuffer | null = null
  private lastGear = 1

  private getCrashNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.crashNoiseBuf && this.crashNoiseBuf.sampleRate === ctx.sampleRate) return this.crashNoiseBuf
    const len = Math.floor(ctx.sampleRate * 1.1)
    const buf = ctx.createBuffer(1, len, ctx.sampleRate)
    const data = buf.getChannelData(0)
    for (let i = 0; i < len; i++) {
      // Slightly metallic jagged noise distribution
      const r = Math.random() * 2 - 1
      data[i] = r * (0.65 + 0.35 * Math.sin(i * 0.19))
    }
    this.crashNoiseBuf = buf
    return buf
  }

  /**
   * Realistic layered procedural crash sound (thud + crumpled metal crunch + glass shatter + scrape).
   * Tuned distinctly for scooter, auto-rickshaw, taxi/car, and bus/truck. Zero external downloads.
   */
  public playCrash(
    kind: EngineKind = 'car',
    severity01 = 0.5,
    surface: 'vehicle' | 'wall' | 'scrape' = 'vehicle',
    pan = 0,
  ) {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    if (now - this.lastCrashTime < 0.11) return
    this.lastCrashTime = now

    const sev = Math.max(0.12, Math.min(1, severity01))
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, pan))
    panner.connect(this.masterGain)

    // 1. Low-frequency body thud (scaled by vehicle mass/structure)
    const thud = ctx.createOscillator()
    const thudGain = ctx.createGain()
    thud.type = kind === 'bike' ? 'triangle' : 'sine'
    const baseHz =
      surface === 'wall'
        ? kind === 'bus' ? 88 : kind === 'bike' ? 185 : kind === 'auto' ? 140 : 112
        : kind === 'bus' ? 82 : kind === 'bike' ? 215 : kind === 'auto' ? 158 : 118
    thud.frequency.setValueAtTime(baseHz, now)
    thud.frequency.exponentialRampToValueAtTime(Math.max(24, baseHz * 0.28), now + 0.16 + sev * 0.14)
    thudGain.gain.setValueAtTime(0.001, now)
    thudGain.gain.linearRampToValueAtTime((surface === 'scrape' ? 0.14 : 0.36) * sev, now + 0.008)
    thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22 + sev * 0.18)
    thud.connect(thudGain)
    thudGain.connect(panner)
    thud.start(now)
    thud.stop(now + 0.44)

    // 2. Bandpass-filtered metal crunch / crumple noise burst
    const noise = ctx.createBufferSource()
    noise.buffer = this.getCrashNoiseBuffer(ctx)
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(
      surface === 'wall' ? 520 : kind === 'bike' ? 1850 : kind === 'auto' ? 1320 : 880,
      now,
    )
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.24 + sev * 0.28)
    filter.Q.value = kind === 'auto' || kind === 'bike' ? 1.85 : 1.15
    const nGain = ctx.createGain()
    nGain.gain.setValueAtTime(0.001, now)
    nGain.gain.linearRampToValueAtTime((surface === 'scrape' ? 0.18 : 0.34) * sev, now + 0.012)
    nGain.gain.exponentialRampToValueAtTime(0.001, now + (surface === 'scrape' ? 0.26 : 0.28 + sev * 0.34))
    noise.connect(filter)
    filter.connect(nGain)
    nGain.connect(panner)
    noise.start(now)
    noise.stop(now + 0.72)

    // 3. Secondary hollow metallic rattle / fender clatter for auto & scooter
    if ((kind === 'auto' || kind === 'bike') && sev >= 0.28) {
      const clank = ctx.createOscillator()
      const cGain = ctx.createGain()
      clank.type = 'square'
      clank.frequency.setValueAtTime(kind === 'bike' ? 620 : 410, now + 0.03)
      clank.frequency.exponentialRampToValueAtTime(140, now + 0.19)
      cGain.gain.setValueAtTime(0.09 * sev, now + 0.03)
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
      clank.connect(cGain)
      cGain.connect(panner)
      clank.start(now + 0.03)
      clank.stop(now + 0.24)
    }

    // 4. High-frequency glass shatter / headlight pop on strong vehicle impacts
    if (surface === 'vehicle' && sev >= 0.48) {
      const shardNoise = ctx.createBufferSource()
      shardNoise.buffer = this.getCrashNoiseBuffer(ctx)
      const hp = ctx.createBiquadFilter()
      hp.type = 'highpass'
      hp.frequency.setValueAtTime(3400, now + 0.04)
      const sGain = ctx.createGain()
      sGain.gain.setValueAtTime(0.001, now + 0.04)
      sGain.gain.linearRampToValueAtTime(0.14 * sev, now + 0.055)
      sGain.gain.exponentialRampToValueAtTime(0.001, now + 0.36 + sev * 0.18)
      shardNoise.connect(hp)
      hp.connect(sGain)
      sGain.connect(panner)
      shardNoise.start(now + 0.04)
      shardNoise.stop(now + 0.62)
    }
  }

  public isMuted(): boolean {
    return this.muted
  }

  public getSoundVolume(): number {
    return this.soundVolume
  }

  public getMusicVolume(): number {
    return this.musicVolume
  }

  public setSoundVolume(vol: number) {
    this.soundVolume = Math.max(0, Math.min(1, vol))
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.soundVolume * 0.6, this.ctx.currentTime, 0.04)
    }
  }

  public setMusicVolume(vol: number) {
    this.musicVolume = Math.max(0, Math.min(1, vol))
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(this.muted ? 0 : this.musicVolume * 0.14, this.ctx.currentTime, 0.06)
    }
  }

  public setMuted(m: boolean) {
    this.muted = m
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(m ? 0 : this.soundVolume * 0.6, this.ctx.currentTime, 0.04)
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(m ? 0 : this.musicVolume * 0.14, this.ctx.currentTime, 0.05)
    }
  }

  private ensureContext(): AudioContext | null {
    try {
      if (!this.ctx || this.ctx.state === 'closed') {
        const Ctx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
        this.ctx = new Ctx()
        this.masterGain = this.ctx.createGain()
        this.masterGain.gain.value = this.muted ? 0 : this.soundVolume * 0.6
        this.masterGain.connect(this.ctx.destination)

        this.musicGain = this.ctx.createGain()
        this.musicGain.gain.value = this.muted ? 0 : this.musicVolume * 0.14
        this.musicGain.connect(this.ctx.destination)
        this.startAmbientLoop()
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {})
      }
      return this.ctx
    } catch {
      return null
    }
  }

  /** Lightweight warm ambient city chord loop (pure Web Audio, zero external audio downloads). */
  private startAmbientLoop() {
    if (this.musicTimer !== null || typeof window === 'undefined') return
    const chords = [
      [261.63, 329.63, 392.0], // C major
      [220.0, 261.63, 329.63], // A minor
      [174.61, 220.0, 261.63], // F major
      [196.0, 246.94, 293.66], // G major
    ]
    let step = 0
    const playChord = () => {
      if (!this.ctx || !this.musicGain || this.muted || this.musicVolume <= 0.01) return
      const now = this.ctx.currentTime
      const notes = chords[step % chords.length]
      step += 1
      for (const freq of notes) {
        const osc = this.ctx.createOscillator()
        const g = this.ctx.createGain()
        osc.type = 'sine'
        osc.frequency.value = freq
        g.gain.setValueAtTime(0.0001, now)
        g.gain.linearRampToValueAtTime(0.18, now + 0.9)
        g.gain.exponentialRampToValueAtTime(0.0001, now + 4.4)
        osc.connect(g)
        g.connect(this.musicGain)
        osc.start(now)
        osc.stop(now + 4.5)
      }
    }
    this.musicTimer = window.setInterval(playChord, 4600)
  }

  public startEngine(kind: EngineKind) {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain) return
    if (this.running && this.activeKind === kind) return
    this.stopEngine()

    this.activeKind = kind
    this.running = true
    this.lastGear = 1

    const engGain = ctx.createGain()
    engGain.gain.value = 0.001

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'

    const osc1 = ctx.createOscillator()
    const osc2 = ctx.createOscillator()
    const osc2Gain = ctx.createGain()

    // Pulsing LFO creates iconic Indian auto-rickshaw chug / diesel idle rumble
    const lfo = ctx.createOscillator()
    const lfoGain = ctx.createGain()

    if (kind === 'auto') {
      osc1.type = 'sawtooth'
      osc2.type = 'square'
      osc1.frequency.value = 54
      osc2.frequency.value = 27
      osc2Gain.gain.value = 0.25
      filter.frequency.value = 420
      filter.Q.value = 2.6
      lfo.frequency.value = 9
      lfoGain.gain.value = 12
    } else if (kind === 'bike') {
      osc1.type = 'sawtooth'
      osc2.type = 'triangle'
      osc1.frequency.value = 82
      osc2.frequency.value = 164
      osc2Gain.gain.value = 0.18
      filter.frequency.value = 780
      filter.Q.value = 1.8
      lfo.frequency.value = 14
      lfoGain.gain.value = 6
    } else if (kind === 'bus') {
      osc1.type = 'sawtooth'
      osc2.type = 'sine'
      osc1.frequency.value = 34
      osc2.frequency.value = 68
      osc2Gain.gain.value = 0.35
      filter.frequency.value = 260
      filter.Q.value = 1.4
      lfo.frequency.value = 7
      lfoGain.gain.value = 5
    } else {
      osc1.type = 'triangle'
      osc2.type = 'sawtooth'
      osc1.frequency.value = 58
      osc2.frequency.value = 116
      osc2Gain.gain.value = 0.14
      filter.frequency.value = 480
      filter.Q.value = 1.0
      lfo.frequency.value = 6
      lfoGain.gain.value = 2
    }

    osc1.connect(filter)
    osc2.connect(osc2Gain)
    osc2Gain.connect(filter)
    filter.connect(engGain)
    engGain.connect(this.masterGain)

    lfo.connect(lfoGain)
    lfoGain.connect(osc1.frequency)

    osc1.start()
    osc2.start()
    lfo.start()

    // Subtle filtered pink/white noise bed for road hum & wind
    const bufLen = ctx.sampleRate * 2
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate)
    const data = buf.getChannelData(0)
    let b0 = 0
    for (let i = 0; i < bufLen; i++) {
      const white = Math.random() * 2 - 1
      b0 = 0.96 * b0 + white * 0.08
      data[i] = b0 * 2.2
    }
    const noise = ctx.createBufferSource()
    noise.buffer = buf
    noise.loop = true
    const roadFilter = ctx.createBiquadFilter()
    roadFilter.type = 'bandpass'
    roadFilter.frequency.value = 320
    roadFilter.Q.value = 0.7
    const roadGain = ctx.createGain()
    roadGain.gain.value = 0.001
    noise.connect(roadFilter)
    roadFilter.connect(roadGain)
    roadGain.connect(this.masterGain)
    noise.start()

    this.osc1 = osc1
    this.osc2 = osc2
    this.lfo = lfo
    this.lfoGain = lfoGain
    this.filter = filter
    this.engineGain = engGain
    this.noiseSource = noise
    this.roadGain = roadGain

    // Engine starter crank burst
    this.playStarter(kind)
  }

  private playStarter(kind: EngineKind) {
    const ctx = this.ctx
    if (!ctx || !this.masterGain) return
    const now = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sawtooth'
    const base = kind === 'bus' ? 95 : kind === 'bike' ? 210 : 140
    o.frequency.setValueAtTime(base, now)
    o.frequency.exponentialRampToValueAtTime(base * 1.4, now + 0.16)
    o.frequency.exponentialRampToValueAtTime(base * 0.85, now + 0.28)
    g.gain.setValueAtTime(0.08, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.34)
    o.connect(g)
    g.connect(this.masterGain)
    o.start(now)
    o.stop(now + 0.35)
  }

  public updateEngine(
    speedMs: number,
    throttle: number,
    braking: boolean,
    paused: boolean,
    kind: EngineKind,
  ): number {
    if (!this.running || !this.ctx || !this.osc1 || !this.osc2 || !this.engineGain || !this.filter) {
      return 1
    }
    const now = this.ctx.currentTime
    const absSpeed = Math.abs(speedMs)
    const speedKmh = absSpeed * 3.6
    // Simulated automatic gear ratios (1..5)
    const maxKmh = kind === 'bus' ? 68 : kind === 'auto' ? 58 : kind === 'bike' ? 92 : 102
    const ratio = Math.min(1, speedKmh / maxKmh)
    const numGears = kind === 'auto' ? 4 : 5
    const gear = Math.max(1, Math.min(numGears, 1 + Math.floor(ratio * numGears)))
    const gearProgress = (ratio * numGears) % 1
    const rpmNorm = absSpeed < 0.5 ? 0.08 : Math.min(1, 0.22 + gearProgress * 0.68 + throttle * 0.22)

    if (gear !== this.lastGear && absSpeed > 2) {
      this.lastGear = gear
      // Brief soft shift dip for authentic gear-change feel
      this.engineGain.gain.setTargetAtTime(0.03, now, 0.02)
    }

    if (paused) {
      this.engineGain.gain.setTargetAtTime(0.0001, now, 0.08)
      this.roadGain?.gain.setTargetAtTime(0.0001, now, 0.08)
      return gear
    }

    let baseF = 54
    let spanF = 115
    let filterBase = 360
    let targetVol = 0.085

    if (kind === 'auto') {
      baseF = 52
      spanF = 118
      filterBase = 420
      targetVol = 0.085 + throttle * 0.06
    } else if (kind === 'bike') {
      baseF = 85
      spanF = 240
      filterBase = 720
      targetVol = 0.065 + throttle * 0.055
    } else if (kind === 'bus') {
      baseF = 32
      spanF = 68
      filterBase = 240
      targetVol = 0.11 + throttle * 0.075
    } else {
      baseF = 55
      spanF = 125
      filterBase = 460
      targetVol = 0.06 + throttle * 0.048
    }

    const freq = baseF + rpmNorm * spanF
    this.osc1.frequency.setTargetAtTime(freq, now, 0.04)
    this.osc2.frequency.setTargetAtTime(kind === 'auto' ? freq * 0.5 : freq * 2, now, 0.04)
    this.filter.frequency.setTargetAtTime(filterBase + rpmNorm * 950, now, 0.05)
    if (this.lfo && this.lfoGain) {
      this.lfo.frequency.setTargetAtTime(kind === 'auto' ? 8 + rpmNorm * 20 : 6 + rpmNorm * 14, now, 0.06)
      this.lfoGain.gain.setTargetAtTime(kind === 'auto' ? 14 - rpmNorm * 6 : 4, now, 0.06)
    }

    this.engineGain.gain.setTargetAtTime(targetVol, now, 0.06)
    this.roadGain?.gain.setTargetAtTime(Math.min(0.28, (absSpeed / 22) * 0.22 + (braking && absSpeed > 4 ? 0.12 : 0)), now, 0.08)

    return gear
  }

  public stopEngine() {
    this.running = false
    this.activeKind = null
    try {
      this.osc1?.stop()
      this.osc2?.stop()
      this.lfo?.stop()
      this.noiseSource?.stop()
    } catch {
      /* already stopped */
    }
    this.osc1?.disconnect()
    this.osc2?.disconnect()
    this.lfo?.disconnect()
    this.noiseSource?.disconnect()
    this.engineGain?.disconnect()
    this.roadGain?.disconnect()
    this.filter?.disconnect()
    this.osc1 = null
    this.osc2 = null
    this.lfo = null
    this.noiseSource = null
    this.engineGain = null
    this.roadGain = null
    this.filter = null
  }

  public playHorn(kind: EngineKind = 'auto', pan = 0, distance = 0) {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    const atten = Math.max(0.05, 1 / (1 + distance * 0.06))

    const o1 = ctx.createOscillator()
    const o2 = ctx.createOscillator()
    const g = ctx.createGain()
    const panner = ctx.createStereoPanner()
    panner.pan.value = Math.max(-1, Math.min(1, pan))

    if (kind === 'bus') {
      // Deep Indian air horn!
      o1.type = 'sawtooth'
      o2.type = 'sawtooth'
      o1.frequency.value = 185
      o2.frequency.value = 232
      g.gain.setValueAtTime(0.22 * atten, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.55)
    } else if (kind === 'bike') {
      o1.type = 'square'
      o2.type = 'triangle'
      o1.frequency.value = 620
      o2.frequency.value = 840
      g.gain.setValueAtTime(0.11 * atten, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.22)
    } else if (kind === 'car') {
      o1.type = 'sawtooth'
      o2.type = 'triangle'
      o1.frequency.value = 415
      o2.frequency.value = 523
      g.gain.setValueAtTime(0.14 * atten, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.36)
    } else {
      // Iconic Bengaluru auto horn
      o1.type = 'sawtooth'
      o2.type = 'square'
      o1.frequency.value = 390
      o2.frequency.value = 490
      g.gain.setValueAtTime(0.13 * atten, now)
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.32)
    }

    o1.connect(g)
    o2.connect(g)
    g.connect(panner)
    panner.connect(this.masterGain)

    const dur = kind === 'bus' ? 0.56 : kind === 'bike' ? 0.24 : 0.37
    o1.start(now)
    o2.start(now)
    o1.stop(now + dur)
    o2.stop(now + dur)
  }

  /** Subtle 3D positional ambient traffic honk / whoosh from nearby AI vehicles. */
  public playPositionalHonk(relX: number, relZ: number, kind: EngineKind) {
    const dist = Math.hypot(relX, relZ)
    if (dist > 45) return
    const pan = Math.max(-1, Math.min(1, relX / Math.max(4, dist)))
    this.playHorn(kind, pan, dist)
  }

  /** Indicator relay click tick-tock. */
  public playIndicatorTick(onPhase: boolean) {
    const ctx = this.ctx
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    if (now - this.lastTickTime < 0.25) return
    this.lastTickTime = now
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.value = onPhase ? 880 : 660
    g.gain.setValueAtTime(0.035, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.035)
    o.connect(g)
    g.connect(this.masterGain)
    o.start(now)
    o.stop(now + 0.04)
  }

  public playCashChime() {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    const notes = [587.33, 880, 1174.66]
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'triangle'
      o.frequency.value = freq
      g.gain.setValueAtTime(0.001, now + i * 0.07)
      g.gain.linearRampToValueAtTime(0.11, now + i * 0.07 + 0.02)
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.28)
      o.connect(g)
      g.connect(this.masterGain!)
      o.start(now + i * 0.07)
      o.stop(now + i * 0.07 + 0.3)
    })
  }

  /** Distinct procedural gunshot SFX for M416, AKM, and AWM (no external audio files needed). */
  public playGunshot(weaponId: 'm416' | 'akm' | 'awm') {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime

    // Sharp supersonic crack via high-passed noise burst
    const noise = ctx.createBufferSource()
    noise.buffer = this.getCrashNoiseBuffer(ctx)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.setValueAtTime(weaponId === 'awm' ? 680 : weaponId === 'akm' ? 980 : 1450, now)
    bp.Q.value = weaponId === 'awm' ? 0.7 : 1.05
    const nGain = ctx.createGain()
    const dur = weaponId === 'awm' ? 0.42 : weaponId === 'akm' ? 0.16 : 0.11
    nGain.gain.setValueAtTime(0.001, now)
    nGain.gain.linearRampToValueAtTime(weaponId === 'awm' ? 0.55 : weaponId === 'akm' ? 0.36 : 0.28, now + 0.004)
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur)
    noise.connect(bp)
    bp.connect(nGain)
    nGain.connect(this.masterGain)
    noise.start(now)
    noise.stop(now + dur + 0.02)

    // Low muzzle punch thump
    const thump = ctx.createOscillator()
    const tGain = ctx.createGain()
    thump.type = 'sine'
    const baseHz = weaponId === 'awm' ? 140 : weaponId === 'akm' ? 175 : 210
    thump.frequency.setValueAtTime(baseHz, now)
    thump.frequency.exponentialRampToValueAtTime(34, now + (weaponId === 'awm' ? 0.24 : 0.09))
    tGain.gain.setValueAtTime(0.001, now)
    tGain.gain.linearRampToValueAtTime(weaponId === 'awm' ? 0.48 : 0.26, now + 0.005)
    tGain.gain.exponentialRampToValueAtTime(0.001, now + (weaponId === 'awm' ? 0.28 : 0.11))
    thump.connect(tGain)
    tGain.connect(this.masterGain)
    thump.start(now)
    thump.stop(now + (weaponId === 'awm' ? 0.3 : 0.12))
  }

  public playReload() {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    ;[0, 0.22].forEach((offset, idx) => {
      const o = ctx.createOscillator()
      const g = ctx.createGain()
      o.type = 'square'
      o.frequency.setValueAtTime(idx === 0 ? 320 : 540, now + offset)
      o.frequency.exponentialRampToValueAtTime(idx === 0 ? 180 : 390, now + offset + 0.05)
      g.gain.setValueAtTime(0.001, now + offset)
      g.gain.linearRampToValueAtTime(0.06, now + offset + 0.008)
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.065)
      o.connect(g)
      g.connect(this.masterGain!)
      o.start(now + offset)
      o.stop(now + offset + 0.07)
    })
  }

  public playEmptyClick() {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'triangle'
    o.frequency.setValueAtTime(980, now)
    o.frequency.exponentialRampToValueAtTime(420, now + 0.025)
    g.gain.setValueAtTime(0.05, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03)
    o.connect(g)
    g.connect(this.masterGain)
    o.start(now)
    o.stop(now + 0.035)
  }

  public playHitMarker() {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sine'
    o.frequency.setValueAtTime(1650, now)
    o.frequency.exponentialRampToValueAtTime(1180, now + 0.045)
    g.gain.setValueAtTime(0.09, now)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055)
    o.connect(g)
    g.connect(this.masterGain)
    o.start(now)
    o.stop(now + 0.06)
  }

  public playPoliceAlertChirp() {
    const ctx = this.ensureContext()
    if (!ctx || !this.masterGain || this.muted) return
    const now = ctx.currentTime
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.type = 'sawtooth'
    o.frequency.setValueAtTime(640, now)
    o.frequency.linearRampToValueAtTime(920, now + 0.14)
    o.frequency.linearRampToValueAtTime(640, now + 0.28)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1800
    g.gain.setValueAtTime(0.001, now)
    g.gain.linearRampToValueAtTime(0.045, now + 0.02)
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.3)
    o.connect(lp)
    lp.connect(g)
    g.connect(this.masterGain)
    o.start(now)
    o.stop(now + 0.32)
  }
}

export const soundEngine = new SoundEngine()

