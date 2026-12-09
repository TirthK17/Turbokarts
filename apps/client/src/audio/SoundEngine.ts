import type { GameSettings, KartStateSnapshot, MatchSnapshot, WeaponId } from '@tka/shared';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
  private sharedNoiseBuffer: AudioBuffer | null = null;
  private travelTimerAcc: Record<string, number> = {};
  private musicTimer: number | null = null;
  private musicStep = 0;
  private settings: GameSettings;
  private unlocked = false;

  constructor(initialSettings: GameSettings) {
    this.settings = initialSettings;
  }

  updateSettings(s: GameSettings): void {
    this.settings = s;
    if (!this.ctx || !this.masterGain) return;
    const vol = s.muted ? 0 : s.masterVolume;
    this.masterGain.gain.setTargetAtTime(vol, this.ctx.currentTime, 0.04);
  }

  unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.settings.muted ? 0 : this.settings.masterVolume;
        this.masterGain.connect(this.ctx.destination);
        this.setupContinuousLoops();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.unlocked = true;
    this.syncMusicLoop();
  }

  private setupContinuousLoops(): void {
    if (!this.ctx || !this.masterGain) return;
    // Kart engine synth oscillator
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 65;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 320;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(lp);
    lp.connect(this.engineGain);
    this.engineGain.connect(this.masterGain);
    this.engineOsc.start();

    // Drift tire hiss & shared noise buffer
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    this.sharedNoiseBuffer = buffer;
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    this.driftFilter = this.ctx.createBiquadFilter();
    this.driftFilter.type = 'bandpass';
    this.driftFilter.frequency.value = 1400;
    this.driftFilter.Q.value = 3.2;

    this.driftGain = this.ctx.createGain();
    this.driftGain.gain.value = 0;

    noise.connect(this.driftFilter);
    this.driftFilter.connect(this.driftGain);
    this.driftGain.connect(this.masterGain);
    noise.start();
  }

  private syncMusicLoop(): void {
    if (!this.unlocked || this.musicTimer !== null) return;
    const scale = [130.81, 164.81, 196.0, 246.94, 261.63, 196.0, 164.81, 220.0];
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
      if (this.settings.muted || this.settings.musicVolume <= 0.01) return;
      const note = scale[this.musicStep % scale.length]!;
      this.musicStep += 1;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.value = note;
      const now = this.ctx.currentTime;
      const vol = this.settings.musicVolume * 0.08;
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(vol, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.25);
    }, 260);
  }

  updateKartAudio(active: boolean, speed: number, boosting: boolean, drifting: boolean): void {
    if (!this.ctx || !this.engineOsc || !this.engineGain || !this.driftGain) return;
    const now = this.ctx.currentTime;
    if (!active || this.settings.muted) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.05);
      this.driftGain.gain.setTargetAtTime(0, now, 0.05);
      return;
    }
    const baseFreq = 58 + speed * 4.1 + (boosting ? 35 : 0);
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.06);
    this.engineGain.gain.setTargetAtTime(this.settings.engineVolume * 0.14, now, 0.06);
    const driftVol = drifting ? this.settings.sfxVolume * 0.12 : 0;
    this.driftGain.gain.setTargetAtTime(driftVol, now, 0.05);
  }

  private spatialGain(
    listenerPos?: { x: number; y: number; z: number; yaw: number },
    sourcePos?: { x: number; y: number; z: number }
  ): { gainScale: number; pan: number } {
    if (!listenerPos || !sourcePos) return { gainScale: 1, pan: 0 };
    const dx = sourcePos.x - listenerPos.x;
    const dy = sourcePos.y - listenerPos.y;
    const dz = sourcePos.z - listenerPos.z;
    const dist = Math.hypot(dx, dy, dz);
    if (dist > 65) return { gainScale: 0, pan: 0 };
    const gainScale = Math.max(0.05, 1 - dist / 65);
    const rightX = Math.cos(listenerPos.yaw);
    const rightZ = -Math.sin(listenerPos.yaw);
    const pan = Math.max(-1, Math.min(1, (dx * rightX + dz * rightZ) / Math.max(8, dist)));
    return { gainScale, pan };
  }

  private playTone(
    freqStart: number,
    freqEnd: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    pan = 0
  ): void {
    if (!this.ctx || !this.masterGain || this.settings.muted || volume <= 0.002) return;
    if (this.ctx.state === 'suspended') return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(30, freqStart), now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + duration);

    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      osc.connect(gain);
      gain.connect(panner);
      panner.connect(this.masterGain);
    } else {
      osc.connect(gain);
      gain.connect(this.masterGain);
    }
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    volume: number,
    pan = 0,
    q = 1.4
  ): void {
    if (!this.ctx || !this.masterGain || !this.sharedNoiseBuffer || this.settings.muted || volume <= 0.002) return;
    if (this.ctx.state === 'suspended') return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.sharedNoiseBuffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(40, freqStart), now);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + duration);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    if (this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = pan;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(panner);
      panner.connect(this.masterGain);
    } else {
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.masterGain);
    }
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  playUiClick(): void {
    this.playTone(540, 760, 0.07, 'sine', this.settings.uiVolume * 0.16);
  }

  playPickup(): void {
    this.playTone(520, 1040, 0.14, 'triangle', this.settings.sfxVolume * 0.22);
    setTimeout(() => this.playTone(780, 1320, 0.14, 'sine', this.settings.sfxVolume * 0.2), 70);
  }

  playRouletteTick(): void {
    this.playTone(620, 700, 0.04, 'square', this.settings.uiVolume * 0.08);
  }

  playWeaponFire(
    weaponId: WeaponId,
    listener?: { x: number; y: number; z: number; yaw: number },
    source?: { x: number; y: number; z: number }
  ): void {
    const { gainScale, pan } = this.spatialGain(listener, source);
    const v = this.settings.weaponVolume * 0.24 * gainScale;
    if (v <= 0.003) return;

    switch (weaponId) {
      case 'pulse_blaster':
        this.playTone(1080, 320, 0.08, 'triangle', v * 0.72, pan);
        this.playTone(760, 260, 0.06, 'sine', v * 0.45, pan);
        break;
      case 'turbo_rocket':
        this.playTone(195, 68, 0.26, 'sawtooth', v * 0.85, pan);
        this.playNoise(0.24, 'bandpass', 480, 1100, v * 0.65, pan, 1.2);
        break;
      case 'seeker_orb':
        this.playTone(520, 890, 0.14, 'sine', v * 0.7, pan);
        setTimeout(() => this.playTone(880, 620, 0.12, 'triangle', v * 0.6, pan), 55);
        break;
      case 'scatter_burst':
        this.playTone(640, 150, 0.11, 'square', v * 0.75, pan);
        this.playNoise(0.11, 'highpass', 900, 380, v * 0.8, pan, 0.9);
        break;
      case 'bubble_bomb':
        this.playTone(260, 680, 0.16, 'sine', v * 0.85, pan);
        this.playTone(520, 860, 0.1, 'triangle', v * 0.45, pan);
        break;
      case 'pop_mine':
        this.playTone(220, 95, 0.12, 'triangle', v * 0.7, pan);
        setTimeout(() => this.playTone(1150, 1150, 0.05, 'sine', v * 0.42, pan), 65);
        break;
      case 'frost_pulse':
        this.playTone(1650, 820, 0.2, 'sine', v * 0.75, pan);
        this.playNoise(0.18, 'bandpass', 2600, 1500, v * 0.45, pan, 2.5);
        break;
      case 'shock_ring':
        this.playTone(300, 72, 0.32, 'square', v * 0.85, pan);
        this.playNoise(0.28, 'highpass', 1800, 700, v * 0.65, pan, 2.0);
        break;
      case 'spinning_shield':
        this.playTone(310, 780, 0.22, 'sawtooth', v * 0.68, pan);
        this.playTone(1120, 980, 0.12, 'triangle', v * 0.4, pan);
        break;
      case 'meteor_orb':
        this.playTone(125, 42, 0.36, 'sawtooth', v * 0.95, pan);
        this.playNoise(0.32, 'lowpass', 720, 220, v * 0.75, pan, 1.0);
        break;
      case 'protective_bubble':
        this.playTone(440, 880, 0.24, 'sine', v * 0.75, pan);
        this.playTone(660, 990, 0.22, 'triangle', v * 0.5, pan);
        break;
      case 'turbo_rush':
        this.playTone(240, 920, 0.28, 'sawtooth', v * 0.7, pan);
        this.playNoise(0.26, 'bandpass', 500, 2200, v * 0.6, pan, 1.5);
        break;
      case 'repair_kit':
        this.playTone(523.25, 659.25, 0.14, 'triangle', v * 0.75, pan);
        setTimeout(() => this.playTone(659.25, 783.99, 0.16, 'sine', v * 0.7, pan), 75);
        break;
      case 'ghost_drive':
        this.playTone(680, 320, 0.26, 'sine', v * 0.7, pan);
        this.playTone(695, 340, 0.26, 'sine', v * 0.5, pan);
        break;
    }
  }

  updateWeaponTravelAudio(snapshot: MatchSnapshot, localKart: KartStateSnapshot | null, dt: number): void {
    if (!this.ctx || this.ctx.state !== 'running' || this.settings.muted || this.settings.weaponVolume <= 0.01) {
      return;
    }
    for (const key of Object.keys(this.travelTimerAcc)) {
      this.travelTimerAcc[key] = Math.max(0, (this.travelTimerAcc[key] ?? 0) - dt);
    }

    const listener = localKart ?? { x: 0, y: 0, z: 0, yaw: 0 };
    // Proximity sound triggers per active weapon category (throttled for crisp low overhead)
    let closestMineDist = 99;
    let closestMine: { x: number; y: number; z: number } | null = null;
    let closestRocket: { x: number; y: number; z: number; d: number } | null = null;
    let closestSeeker: { x: number; y: number; z: number; d: number } | null = null;
    let closestFrost: { x: number; y: number; z: number; d: number } | null = null;
    let closestMeteor: { x: number; y: number; z: number; d: number } | null = null;

    for (const p of snapshot.projectiles) {
      const d = Math.hypot(p.x - listener.x, p.z - listener.z);
      if (p.weaponId === 'pop_mine' && p.armed && d < closestMineDist) {
        closestMineDist = d;
        closestMine = p;
      } else if (p.weaponId === 'turbo_rocket' && d < 36 && (!closestRocket || d < closestRocket.d)) {
        closestRocket = { ...p, d };
      } else if (p.weaponId === 'seeker_orb' && d < 42 && (!closestSeeker || d < closestSeeker.d)) {
        closestSeeker = { ...p, d };
      } else if (p.weaponId === 'frost_pulse' && d < 28 && (!closestFrost || d < closestFrost.d)) {
        closestFrost = { ...p, d };
      } else if (p.weaponId === 'meteor_orb' && d < 42 && (!closestMeteor || d < closestMeteor.d)) {
        closestMeteor = { ...p, d };
      }
    }

    const volBase = this.settings.weaponVolume;
    if (closestMine && closestMineDist < 13 && (this.travelTimerAcc.mine ?? 0) <= 0) {
      this.travelTimerAcc.mine = closestMineDist < 6 ? 0.16 : 0.36;
      const { gainScale, pan } = this.spatialGain(listener, closestMine);
      this.playTone(closestMineDist < 6 ? 1320 : 1080, 960, 0.045, 'sine', volBase * 0.11 * gainScale, pan);
    }
    if (closestRocket && (this.travelTimerAcc.rocket ?? 0) <= 0) {
      this.travelTimerAcc.rocket = 0.14;
      const { gainScale, pan } = this.spatialGain(listener, closestRocket);
      this.playNoise(0.12, 'bandpass', 520, 420, volBase * 0.08 * gainScale, pan, 1.4);
    }
    if (closestSeeker && (this.travelTimerAcc.seeker ?? 0) <= 0) {
      this.travelTimerAcc.seeker = closestSeeker.d < 16 ? 0.15 : 0.24;
      const { gainScale, pan } = this.spatialGain(listener, closestSeeker);
      this.playTone(760, 920, 0.06, 'sine', volBase * 0.09 * gainScale, pan);
    }
    if (closestFrost && (this.travelTimerAcc.frost ?? 0) <= 0) {
      this.travelTimerAcc.frost = 0.18;
      const { gainScale, pan } = this.spatialGain(listener, closestFrost);
      this.playNoise(0.12, 'highpass', 2800, 2200, volBase * 0.06 * gainScale, pan, 2.2);
    }
    if (closestMeteor && (this.travelTimerAcc.meteor ?? 0) <= 0) {
      this.travelTimerAcc.meteor = 0.16;
      const { gainScale, pan } = this.spatialGain(listener, closestMeteor);
      this.playNoise(0.14, 'lowpass', 360, 220, volBase * 0.12 * gainScale, pan, 1.1);
    }
    if (localKart?.alive && localKart.spinShieldTimer > 0 && (this.travelTimerAcc.spin ?? 0) <= 0) {
      this.travelTimerAcc.spin = 0.2;
      this.playTone(280, 340, 0.08, 'sawtooth', volBase * 0.06, 0);
    }
  }

  playWeaponHit(
    weaponId: WeaponId | 'hazard' | undefined,
    listener?: { x: number; y: number; z: number; yaw: number },
    source?: { x: number; y: number; z: number }
  ): void {
    const { gainScale, pan } = this.spatialGain(listener, source);
    const v = Math.max(this.settings.sfxVolume, this.settings.weaponVolume) * 0.22 * gainScale;
    if (v <= 0.003) return;

    if (weaponId === 'frost_pulse') {
      // Brittle ice crack + crystalline ping
      this.playNoise(0.12, 'highpass', 2600, 1200, v * 0.85, pan, 2.2);
      this.playTone(2650, 1380, 0.1, 'triangle', v * 0.72, pan);
    } else if (weaponId === 'pulse_blaster') {
      this.playTone(920, 440, 0.06, 'sine', v * 0.55, pan);
    } else if (weaponId === 'scatter_burst') {
      this.playNoise(0.06, 'bandpass', 1400, 800, v * 0.65, pan, 1.4);
      this.playTone(540, 240, 0.05, 'triangle', v * 0.5, pan);
    } else if (weaponId === 'spinning_shield') {
      this.playTone(1320, 680, 0.1, 'triangle', v * 0.72, pan);
    } else if (weaponId === 'bubble_bomb') {
      this.playTone(460, 210, 0.11, 'sine', v * 0.75, pan);
    } else {
      this.playTone(240, 75, 0.12, 'triangle', v * 0.72, pan);
    }
  }

  playExplosion(
    listener?: { x: number; y: number; z: number; yaw: number },
    source?: { x: number; y: number; z: number },
    heavy = false,
    weaponId?: WeaponId | 'hazard'
  ): void {
    const { gainScale, pan } = this.spatialGain(listener, source);
    const baseVol = Math.max(this.settings.sfxVolume, this.settings.weaponVolume * 0.85);
    const v = baseVol * (heavy ? 0.34 : 0.24) * gainScale;
    if (v <= 0.003) return;

    if (weaponId === 'bubble_bomb') {
      this.playTone(520, 190, 0.12, 'sine', v * 0.8, pan);
      this.playTone(165, 48, 0.24, 'triangle', v * 0.75, pan);
      this.playNoise(0.18, 'bandpass', 900, 320, v * 0.55, pan, 1.5);
    } else if (weaponId === 'pop_mine') {
      this.playTone(640, 140, 0.08, 'sine', v * 0.8, pan);
      this.playTone(185, 42, 0.26, 'sawtooth', v * 0.85, pan);
      this.playNoise(0.22, 'lowpass', 1200, 240, v * 0.7, pan);
    } else if (weaponId === 'frost_pulse') {
      this.playNoise(0.2, 'highpass', 2800, 900, v * 0.85, pan, 2.4);
      this.playTone(2400, 1120, 0.18, 'triangle', v * 0.65, pan);
      this.playTone(220, 58, 0.22, 'sine', v * 0.7, pan);
    } else if (weaponId === 'shock_ring') {
      this.playNoise(0.32, 'highpass', 1800, 480, v * 0.9, pan, 2.2);
      this.playTone(280, 62, 0.3, 'square', v * 0.75, pan);
    } else if (weaponId === 'meteor_orb') {
      this.playTone(110, 28, 0.52, 'sawtooth', v * 1.05, pan);
      this.playNoise(0.48, 'lowpass', 820, 140, v * 0.95, pan, 0.8);
    } else if (weaponId === 'turbo_rocket') {
      this.playTone(165, 36, 0.38, 'sawtooth', v * 0.95, pan);
      this.playNoise(0.34, 'bandpass', 950, 210, v * 0.85, pan, 1.0);
    } else {
      this.playTone(heavy ? 140 : 180, 38, heavy ? 0.42 : 0.26, 'sawtooth', v, pan);
      this.playNoise(heavy ? 0.3 : 0.18, 'lowpass', 900, 200, v * 0.65, pan);
    }
  }

  playCollision(intensity = 0.6): void {
    this.playTone(160, 55, 0.12, 'triangle', this.settings.sfxVolume * 0.18 * intensity);
  }

  playCountdown(go = false): void {
    this.playTone(go ? 880 : 440, go ? 1180 : 440, go ? 0.28 : 0.12, 'triangle', this.settings.uiVolume * 0.24);
  }

  playRespawn(): void {
    this.playTone(360, 720, 0.22, 'sine', this.settings.sfxVolume * 0.22);
  }

  playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => {
      setTimeout(() => this.playTone(n, n * 1.02, 0.26, 'triangle', this.settings.uiVolume * 0.25), idx * 120);
    });
  }

  dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
