import { AudioSettings, VehiclePerformance, WeatherType } from './types';

export class SolaraAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private osc1: OscillatorNode | null = null;
  private osc2: OscillatorNode | null = null;
  private oscSub: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;

  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;

  private tireGain: GainNode | null = null;
  private tireFilter: BiquadFilterNode | null = null;

  private windGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;

  private rainGain: GainNode | null = null;

  private musicTimer: number | null = null;
  private musicStep = 0;
  private lastThrottle = 0;
  private lastGear = 1;
  private unlocked = false;
  private settings: AudioSettings = {
    masterVolume: 0.72,
    engineVolume: 0.85,
    musicEnabled: false,
    sfxEnabled: true,
  };

  public unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.settings.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      // Engine multi-oscillator rig
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.value = 600;
      this.engineFilter.Q.value = 2.4;

      this.engineGain = this.ctx.createGain();
      this.engineGain.gain.value = 0.0;
      this.engineFilter.connect(this.engineGain);
      this.engineGain.connect(this.masterGain);

      this.osc1 = this.ctx.createOscillator();
      this.osc1.type = 'sawtooth';
      this.osc1.frequency.value = 65;
      this.osc1.connect(this.engineFilter);
      this.osc1.start();

      this.osc2 = this.ctx.createOscillator();
      this.osc2.type = 'triangle';
      this.osc2.frequency.value = 130;
      this.osc2.connect(this.engineFilter);
      this.osc2.start();

      this.oscSub = this.ctx.createOscillator();
      this.oscSub.type = 'sawtooth';
      this.oscSub.frequency.value = 32.5;
      const subGain = this.ctx.createGain();
      subGain.gain.value = 0.45;
      this.oscSub.connect(subGain);
      subGain.connect(this.engineFilter);
      this.oscSub.start();

      // Turbo whine oscillator
      this.turboOsc = this.ctx.createOscillator();
      this.turboOsc.type = 'sine';
      this.turboOsc.frequency.value = 950;
      this.turboGain = this.ctx.createGain();
      this.turboGain.gain.value = 0;
      this.turboOsc.connect(this.turboGain);
      this.turboGain.connect(this.masterGain);
      this.turboOsc.start();

      // Shared white noise buffer for tire screech, wind, and rain
      const bufSize = this.ctx.sampleRate * 2;
      const noiseBuf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }

      // Tire screech loop
      const tireNoise = this.ctx.createBufferSource();
      tireNoise.buffer = noiseBuf;
      tireNoise.loop = true;
      this.tireFilter = this.ctx.createBiquadFilter();
      this.tireFilter.type = 'bandpass';
      this.tireFilter.frequency.value = 1400;
      this.tireFilter.Q.value = 5.5;
      this.tireGain = this.ctx.createGain();
      this.tireGain.gain.value = 0;
      tireNoise.connect(this.tireFilter);
      this.tireFilter.connect(this.tireGain);
      this.tireGain.connect(this.masterGain);
      tireNoise.start();

      // Wind rush loop
      const windNoise = this.ctx.createBufferSource();
      windNoise.buffer = noiseBuf;
      windNoise.loop = true;
      this.windFilter = this.ctx.createBiquadFilter();
      this.windFilter.type = 'lowpass';
      this.windFilter.frequency.value = 320;
      this.windGain = this.ctx.createGain();
      this.windGain.gain.value = 0;
      windNoise.connect(this.windFilter);
      this.windFilter.connect(this.windGain);
      this.windGain.connect(this.masterGain);
      windNoise.start();

      // Rain ambience loop
      const rainNoise = this.ctx.createBufferSource();
      rainNoise.buffer = noiseBuf;
      rainNoise.loop = true;
      const rainFilter = this.ctx.createBiquadFilter();
      rainFilter.type = 'bandpass';
      rainFilter.frequency.value = 2400;
      rainFilter.Q.value = 0.6;
      this.rainGain = this.ctx.createGain();
      this.rainGain.gain.value = 0;
      rainNoise.connect(rainFilter);
      rainFilter.connect(this.rainGain);
      this.rainGain.connect(this.masterGain);
      rainNoise.start();

      this.unlocked = true;
      this.syncMusicLoop();
    } catch {
      // AudioContext unavailable
    }
  }

  public applySettings(settings: AudioSettings): void {
    this.settings = { ...settings };
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(settings.masterVolume, this.ctx.currentTime, 0.05);
    }
    this.syncMusicLoop();
  }

  private syncMusicLoop(): void {
    if (this.settings.musicEnabled && this.unlocked) {
      if (this.musicTimer === null) {
        const scale = [110, 130.81, 146.83, 164.81, 196, 220, 261.63, 293.66]; // A minor driving arp
        const bassSeq = [55, 55, 65.41, 65.41, 73.42, 73.42, 65.41, 49];
        this.musicTimer = window.setInterval(() => {
          if (!this.ctx || !this.masterGain || this.ctx.state !== 'running') return;
          const now = this.ctx.currentTime;
          const step = this.musicStep++;
          // Synth arp
          const arpOsc = this.ctx.createOscillator();
          const arpGain = this.ctx.createGain();
          const f = scale[(step * 3) % scale.length] * (step % 16 > 7 ? 2 : 1);
          arpOsc.type = 'sawtooth';
          arpOsc.frequency.setValueAtTime(f, now);
          const filt = this.ctx.createBiquadFilter();
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(1400, now);
          filt.frequency.exponentialRampToValueAtTime(320, now + 0.14);
          arpGain.gain.setValueAtTime(0.055, now);
          arpGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
          arpOsc.connect(filt);
          filt.connect(arpGain);
          arpGain.connect(this.masterGain);
          arpOsc.start(now);
          arpOsc.stop(now + 0.16);

          // Bassline + subtle kick on quarter notes
          if (step % 2 === 0) {
            const bOsc = this.ctx.createOscillator();
            const bGain = this.ctx.createGain();
            bOsc.type = 'triangle';
            bOsc.frequency.setValueAtTime(bassSeq[Math.floor(step / 4) % bassSeq.length], now);
            bGain.gain.setValueAtTime(0.09, now);
            bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
            bOsc.connect(bGain);
            bGain.connect(this.masterGain);
            bOsc.start(now);
            bOsc.stop(now + 0.25);
          }
          if (step % 4 === 0) {
            const kOsc = this.ctx.createOscillator();
            const kGain = this.ctx.createGain();
            kOsc.type = 'sine';
            kOsc.frequency.setValueAtTime(140, now);
            kOsc.frequency.exponentialRampToValueAtTime(42, now + 0.12);
            kGain.gain.setValueAtTime(0.16, now);
            kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
            kOsc.connect(kGain);
            kGain.connect(this.masterGain);
            kOsc.start(now);
            kOsc.stop(now + 0.2);
          }
        }, 125); // 120 BPM 16th/8th feel
      }
    } else if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public update(params: {
    rpm: number;
    redlineRpm: number;
    throttle: number;
    gear: number;
    speedKmh: number;
    slipRatio: number; // 0..1+
    isOffroad: boolean;
    isBoosting: boolean;
    weather: WeatherType;
    cylinderTone: VehiclePerformance['cylinderTone'];
    active: boolean;
  }): void {
    if (!this.unlocked || !this.ctx || !this.engineGain || !this.osc1 || !this.osc2 || !this.oscSub || !this.engineFilter) {
      return;
    }
    const now = this.ctx.currentTime;
    if (!params.active || !this.settings.sfxEnabled) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.08);
      this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      this.tireGain?.gain.setTargetAtTime(0, now, 0.08);
      this.windGain?.gain.setTargetAtTime(0, now, 0.08);
      this.rainGain?.gain.setTargetAtTime(0, now, 0.08);
      return;
    }

    const rpmNorm = Math.max(0.08, Math.min(1.15, params.rpm / params.redlineRpm));
    let pitchMult = 1.0;
    let harmonic2 = 1.5;
    if (params.cylinderTone === 'v8') {
      pitchMult = 0.72;
      harmonic2 = 1.5;
    } else if (params.cylinderTone === 'v10') {
      pitchMult = 1.18;
      harmonic2 = 1.25;
    } else if (params.cylinderTone === 'v12') {
      pitchMult = 1.32;
      harmonic2 = 1.5;
    } else if (params.cylinderTone === 'lmp') {
      pitchMult = 1.48;
      harmonic2 = 1.33;
    } else if (params.cylinderTone === 'turbo4') {
      pitchMult = 0.94;
      harmonic2 = 2.0;
    }

    const baseFreq = (48 + rpmNorm * 195) * pitchMult;
    this.osc1.frequency.setTargetAtTime(baseFreq, now, 0.03);
    this.osc2.frequency.setTargetAtTime(baseFreq * harmonic2, now, 0.03);
    this.oscSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.03);

    const cutoff = 280 + rpmNorm * 1850 + params.throttle * 750 + (params.isBoosting ? 900 : 0);
    this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.04);

    const engVol = (0.065 + params.throttle * 0.1 + rpmNorm * 0.06 + (params.isBoosting ? 0.05 : 0)) * this.settings.engineVolume;
    this.engineGain.gain.setTargetAtTime(engVol, now, 0.04);

    // Turbo spool
    if (this.turboOsc && this.turboGain) {
      const turboLevel = Math.max(0, (rpmNorm - 0.35) * params.throttle) + (params.isBoosting ? 0.65 : 0);
      this.turboOsc.frequency.setTargetAtTime(900 + turboLevel * 2200, now, 0.05);
      this.turboGain.gain.setTargetAtTime(turboLevel * 0.022 * this.settings.engineVolume, now, 0.05);
    }

    // Turbo blow-off hiss on upshift or sudden throttle lift
    if ((params.gear > this.lastGear && params.gear > 1) || (this.lastThrottle > 0.7 && params.throttle < 0.15 && rpmNorm > 0.55)) {
      this.playBlowOff();
    }
    this.lastThrottle = params.throttle;
    this.lastGear = params.gear;

    // Tire screech or gravel crunch
    if (this.tireGain && this.tireFilter) {
      const slip = Math.max(0, Math.min(1, (params.slipRatio - 0.12) * 1.6));
      this.tireFilter.frequency.setTargetAtTime(params.isOffroad ? 620 : 1480 + slip * 380, now, 0.04);
      this.tireFilter.Q.setTargetAtTime(params.isOffroad ? 1.2 : 6.2, now, 0.04);
      this.tireGain.gain.setTargetAtTime(slip * (params.isOffroad ? 0.09 : 0.065), now, 0.04);
    }

    // Speed-scaled wind rush
    if (this.windGain && this.windFilter) {
      const spdNorm = Math.min(1, params.speedKmh / 320);
      this.windFilter.frequency.setTargetAtTime(220 + spdNorm * 1100, now, 0.08);
      this.windGain.gain.setTargetAtTime(spdNorm * spdNorm * 0.09, now, 0.08);
    }

    // Weather rain ambience
    if (this.rainGain) {
      const rTarget = params.weather === 'storm' ? 0.09 : params.weather === 'rain' ? 0.05 : 0;
      this.rainGain.gain.setTargetAtTime(rTarget, now, 0.25);
    }
  }

  private playBlowOff(): void {
    if (!this.ctx || !this.masterGain || !this.settings.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2600, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.14);
    g.gain.setValueAtTime(0.025 * this.settings.engineVolume, now);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 0.15);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  public playCollision(intensity: number): void {
    if (!this.ctx || !this.masterGain || !this.settings.sfxEnabled) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    g.gain.setValueAtTime(Math.min(0.24, intensity * 0.2), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.22);
  }

  public playCheckpoint(): void {
    if (!this.ctx || !this.masterGain || !this.settings.sfxEnabled) return;
    const now = this.ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      if (!this.ctx || !this.masterGain) return;
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.06);
      g.gain.setValueAtTime(0.09, now + i * 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.06 + 0.24);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + i * 0.06);
      osc.stop(now + i * 0.06 + 0.26);
    });
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
