import type { GameSettings, WeaponId } from '@tka/shared';

export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineOsc: OscillatorNode | null = null;
  private engineGain: GainNode | null = null;
  private driftFilter: BiquadFilterNode | null = null;
  private driftGain: GainNode | null = null;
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

    // Drift tire hiss noise buffer
    const len = this.ctx.sampleRate;
    const buffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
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
    const v = this.settings.weaponVolume * 0.22 * gainScale;
    if (v <= 0.003) return;
    switch (weaponId) {
      case 'pulse_blaster':
      case 'scatter_burst':
        this.playTone(880, 310, 0.09, 'sawtooth', v * 0.8, pan);
        break;
      case 'turbo_rocket':
      case 'meteor_orb':
        this.playTone(260, 95, 0.28, 'sawtooth', v, pan);
        break;
      case 'bubble_bomb':
        this.playTone(340, 620, 0.16, 'sine', v, pan);
        break;
      case 'frost_pulse':
        this.playTone(1200, 560, 0.22, 'triangle', v, pan);
        break;
      case 'shock_ring':
        this.playTone(240, 65, 0.35, 'square', v, pan);
        break;
      case 'protective_bubble':
      case 'repair_kit':
      case 'ghost_drive':
      case 'turbo_rush':
      case 'spinning_shield':
        this.playTone(440, 880, 0.24, 'triangle', v * 0.9, pan);
        break;
      default:
        this.playTone(420, 210, 0.15, 'triangle', v, pan);
    }
  }

  playExplosion(
    listener?: { x: number; y: number; z: number; yaw: number },
    source?: { x: number; y: number; z: number },
    heavy = false
  ): void {
    const { gainScale, pan } = this.spatialGain(listener, source);
    const v = this.settings.sfxVolume * (heavy ? 0.32 : 0.22) * gainScale;
    this.playTone(heavy ? 140 : 180, 38, heavy ? 0.42 : 0.26, 'sawtooth', v, pan);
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
