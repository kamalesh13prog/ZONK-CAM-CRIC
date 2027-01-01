import type { CrowdReaction } from '@/core/types';

export interface CrowdAudioState {
  enabled: boolean;
  muted: boolean;
  volume: number; // 0..1
  unlocked: boolean;
}

/**
 * Procedural Web Audio API International Stadium Crowd Soundscape.
 * Generates layered stereo crowd murmur, open-air bowl rumble, rhythmic applause,
 * formant-shaped cheer swells, boundary roar horns, and joyful crowd whistles —
 * with zero external audio asset downloads required.
 */
export class CrowdAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private cheerGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private brownBuffer: AudioBuffer | null = null;
  private ambientTimer: number | null = null;
  private clapInterval: number | null = null;
  private clapIntensity = 0;

  private enabled = false;
  private muted = false;
  private volume = 0.65;
  private reactionEnergy = 0;
  private disposed = false;

  getState(): CrowdAudioState {
    return {
      enabled: this.enabled,
      muted: this.muted,
      volume: this.volume,
      unlocked: Boolean(this.ctx && this.ctx.state === 'running'),
    };
  }

  /**
   * Lazily creates and unlocks AudioContext on a user gesture (click / keypress).
   */
  async enable(): Promise<boolean> {
    if (this.disposed) return false;
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.buildAudioGraph(this.ctx);
      }
      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }
      this.enabled = this.ctx.state === 'running';
      this.applyMasterVolume(0.25);
      return this.enabled;
    } catch {
      return false;
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterVolume(0.08);
  }

  setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyMasterVolume(0.06);
  }

  private applyMasterVolume(rampSec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const target = this.enabled && !this.muted ? this.volume : 0;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(target, now, rampSec);
  }

  private createPinkNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);

    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0,
        b1 = 0,
        b2 = 0,
        b3 = 0,
        b4 = 0,
        b5 = 0,
        b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.05;
        b6 = white * 0.115926;
      }
      // Gentle loop crossfade on edges so seams are inaudible
      const fade = Math.min(4096, Math.floor(length * 0.05));
      for (let i = 0; i < fade; i++) {
        const t = i / fade;
        const end = length - fade + i;
        const blended = data[i] * t + data[end] * (1 - t);
        data[i] = blended;
        data[end] = blended;
      }
    }
    return buffer;
  }

  private createBrownNoiseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = Math.floor(sampleRate * durationSec);
    const buffer = ctx.createBuffer(2, length, sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let lastOut = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        lastOut = (lastOut + 0.02 * white) / 1.02;
        data[i] = lastOut * 2.2;
      }
    }
    return buffer;
  }

  private buildAudioGraph(ctx: AudioContext): void {
    this.noiseBuffer = this.createPinkNoiseBuffer(ctx, 6.0);
    this.brownBuffer = this.createBrownNoiseBuffer(ctx, 6.0);

    // Master bus with soft compressor so loud cheers never clip
    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -14;
    compressor.knee.value = 18;
    compressor.ratio.value = 4;
    compressor.attack.value = 0.015;
    compressor.release.value = 0.22;

    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;
    this.masterGain.connect(compressor);
    compressor.connect(ctx.destination);

    // 1. Open-air stadium ambience bed (layered murmur + bowl rumble)
    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.42;
    this.ambienceGain.connect(this.masterGain);

    // Stereo mid-murmur (human voice crowd chatter band ~450-1100 Hz)
    const murmurSrc = ctx.createBufferSource();
    murmurSrc.buffer = this.noiseBuffer;
    murmurSrc.loop = true;

    const murmurFilter = ctx.createBiquadFilter();
    murmurFilter.type = 'bandpass';
    murmurFilter.frequency.value = 640;
    murmurFilter.Q.value = 0.65;

    const murmurLfo = ctx.createOscillator();
    murmurLfo.frequency.value = 0.14;
    const murmurLfoGain = ctx.createGain();
    murmurLfoGain.gain.value = 140;
    murmurLfo.connect(murmurLfoGain);
    murmurLfoGain.connect(murmurFilter.frequency);

    const murmurSwellLfo = ctx.createOscillator();
    murmurSwellLfo.frequency.value = 0.09;
    const murmurSwellGain = ctx.createGain();
    murmurSwellGain.gain.value = 0.12;
    const murmurLevel = ctx.createGain();
    murmurLevel.gain.value = 0.82;
    murmurSwellLfo.connect(murmurSwellGain);
    murmurSwellGain.connect(murmurLevel.gain);

    murmurSrc.connect(murmurFilter);
    murmurFilter.connect(murmurLevel);
    murmurLevel.connect(this.ambienceGain);
    murmurSrc.start();
    murmurLfo.start();
    murmurSwellLfo.start();

    // Low-frequency stadium bowl rumble (distant crowd & wind ambience)
    const rumbleSrc = ctx.createBufferSource();
    rumbleSrc.buffer = this.brownBuffer;
    rumbleSrc.loop = true;

    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = 'lowpass';
    rumbleFilter.frequency.value = 210;

    const rumbleGain = ctx.createGain();
    rumbleGain.gain.value = 0.36;

    rumbleSrc.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(this.ambienceGain);
    rumbleSrc.start();

    // Higher airy crowd whisper band
    const airSrc = ctx.createBufferSource();
    airSrc.buffer = this.noiseBuffer;
    airSrc.loop = true;

    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 1850;
    airFilter.Q.value = 0.9;

    const airGain = ctx.createGain();
    airGain.gain.value = 0.2;

    airSrc.connect(airFilter);
    airFilter.connect(airGain);
    airGain.connect(this.ambienceGain);
    airSrc.start();

    // 2. Dynamic cheer roar bus (modulated by reaction events)
    this.cheerGain = ctx.createGain();
    this.cheerGain.gain.value = 0;
    this.cheerGain.connect(this.masterGain);

    // Three formant-tuned layers make the noise sound like roaring human voices
    const cheerBands = [
      { freq: 480, q: 0.9, gain: 0.65 },
      { freq: 980, q: 1.1, gain: 0.8 },
      { freq: 1850, q: 1.3, gain: 0.45 },
    ];
    for (const band of cheerBands) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      src.playbackRate.value = 0.92 + Math.random() * 0.16;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = band.freq;
      filter.Q.value = band.q;

      const g = ctx.createGain();
      g.gain.value = band.gain;

      src.connect(filter);
      filter.connect(g);
      g.connect(this.cheerGain);
      src.start();
    }

    // Periodic ambient light claps & murmurs
    this.ambientTimer = window.setInterval(() => {
      if (!this.enabled || this.muted || this.disposed) return;
      if (Math.random() < 0.42 && this.clapIntensity < 0.15) {
        this.spawnClapBurst(2 + Math.floor(Math.random() * 3), 0.08);
      }
    }, 1800);

    // Fast applause burst driver during cheers & celebrations
    this.clapInterval = window.setInterval(() => {
      if (!this.enabled || this.muted || this.disposed || this.clapIntensity < 0.05) return;
      const bursts = Math.max(1, Math.floor(this.clapIntensity * 7));
      this.spawnClapBurst(bursts, 0.12 + this.clapIntensity * 0.24);
      this.clapIntensity = Math.max(0, this.clapIntensity - 0.03);
    }, 95);
  }

  private spawnClapBurst(count: number, level: number): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    for (let i = 0; i < count; i++) {
      const t = now + Math.random() * 0.085;
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const offset = Math.random() * 4.5;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1100 + Math.random() * 1600;
      bp.Q.value = 1.6 + Math.random() * 1.4;

      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.random() * 1.8 - 0.9;

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, t);
      env.gain.linearRampToValueAtTime(level * (0.45 + Math.random() * 0.55), t + 0.005);
      env.gain.exponentialRampToValueAtTime(0.0001, t + 0.045 + Math.random() * 0.035);

      src.connect(bp);
      bp.connect(env);
      env.connect(panner);
      panner.connect(this.masterGain);

      src.start(t, offset, 0.11);
    }
  }

  private spawnCrowdWhistle(delaySec: number): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const start = ctx.currentTime + delaySec;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = 2150 + Math.random() * 750;
    osc.frequency.setValueAtTime(baseFreq * 0.86, start);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.16, start + 0.09);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.94, start + 0.24);

    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.random() * 1.6 - 0.8;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(0.06, start + 0.03);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 0.26);

    osc.connect(env);
    env.connect(panner);
    panner.connect(this.masterGain);

    osc.start(start);
    osc.stop(start + 0.28);
  }

  private spawnStadiumHorn(): void {
    if (!this.ctx || !this.masterGain) return;
    const ctx = this.ctx;
    const now = ctx.currentTime + 0.08;

    // Warm distant brass stadium horn triad (subtle, broadcast-authentic)
    const freqs = [293.66, 369.99, 440.0]; // D4 major triad
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(950, now);
      lp.frequency.linearRampToValueAtTime(1400, now + 0.22);
      lp.frequency.exponentialRampToValueAtTime(600, now + 1.05);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(0.032, now + 0.08);
      env.gain.setValueAtTime(0.028, now + 0.6);
      env.gain.exponentialRampToValueAtTime(0.0001, now + 1.15);

      osc.connect(lp);
      lp.connect(env);
      env.connect(this.masterGain);

      osc.start(now);
      osc.stop(now + 1.2);
    }
  }

  /**
   * Triggers a synchronized stadium audio reaction matching the visual crowd wave.
   */
  triggerReaction(reaction: CrowdReaction): void {
    if (!this.ctx || !this.cheerGain || !this.ambienceGain || !this.enabled || this.muted) {
      return;
    }
    const now = this.ctx.currentTime;
    const cheerParam = this.cheerGain.gain;

    if (reaction === 'ambient') {
      cheerParam.cancelScheduledValues(now);
      cheerParam.setTargetAtTime(0.0, now, 0.45);
      this.reactionEnergy = 0;
      return;
    }

    const isBig = reaction === 'celebration';
    this.reactionEnergy = isBig ? 1.0 : 0.72;
    this.clapIntensity = isBig ? 1.0 : 0.65;

    cheerParam.cancelScheduledValues(now);
    cheerParam.setValueAtTime(Math.max(0.02, cheerParam.value), now);
    // Rapid stadium swell into surging roar
    cheerParam.linearRampToValueAtTime(isBig ? 1.35 : 0.88, now + 0.28);
    // Secondary wave crest for huge boundary / wicket celebration
    if (isBig) {
      cheerParam.linearRampToValueAtTime(1.05, now + 1.6);
      cheerParam.linearRampToValueAtTime(1.28, now + 2.45);
      cheerParam.exponentialRampToValueAtTime(0.001, now + 5.6);
      this.spawnStadiumHorn();
      this.spawnCrowdWhistle(0.18);
      this.spawnCrowdWhistle(0.62);
      this.spawnCrowdWhistle(1.35);
      this.spawnCrowdWhistle(2.25);
    } else {
      cheerParam.exponentialRampToValueAtTime(0.001, now + 3.2);
      this.spawnCrowdWhistle(0.24);
      this.spawnCrowdWhistle(0.82);
    }
  }

  getEnergy(): number {
    return this.reactionEnergy;
  }

  update(dt: number): void {
    if (this.reactionEnergy > 0) {
      this.reactionEnergy = Math.max(0, this.reactionEnergy - dt * 0.22);
    }
  }

  dispose(): void {
    this.disposed = true;
    if (this.ambientTimer !== null) {
      window.clearInterval(this.ambientTimer);
      this.ambientTimer = null;
    }
    if (this.clapInterval !== null) {
      window.clearInterval(this.clapInterval);
      this.clapInterval = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
