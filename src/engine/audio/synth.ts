export interface ToneStep {
  freq: number;
  /** Optional end frequency for a pitch glide/sweep. */
  endFreq?: number;
  dur: number;
  vol: number;
  type?: OscillatorType | 'noise';
  /** Low-pass cutoff when type === 'noise'. */
  filterFreq?: number;
  /** Start offset in milliseconds relative to the play() call. */
  delayMs?: number;
}

/**
 * Web-Audio procedural synthesizer for retro sound effects.
 * Supports oscillator tones, pitch sweeps (lasers, jumps, sirens),
 * filtered white-noise bursts (explosions, impacts, percussion),
 * and multi-step sequences with zero audio asset files.
 */
export class Synth {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private _muted = false;
  private _volume = 1.0;

  /** Create/resume the AudioContext. Call from a user gesture handler. */
  ensure(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      try {
        type AudioContextCtor = typeof AudioContext;
        const Ctor: AudioContextCtor =
          window.AudioContext ?? (window as unknown as { webkitAudioContext: AudioContextCtor }).webkitAudioContext;
        this.ctx = new Ctor();
      } catch {
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
  }

  get masterVolume(): number {
    return this._volume;
  }

  set masterVolume(value: number) {
    this._volume = Math.max(0, Math.min(1, value));
  }

  /** Play a single constant-pitch tone. */
  tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
    this.sweep(freq, freq, dur, vol, type);
  }

  /** Play an oscillator with an exponential pitch glide from `startFreq` to `endFreq`. */
  sweep(startFreq: number, endFreq: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
    if (this._muted || this._volume <= 0) return;
    this.ensure();
    if (!this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const scaledVol = Math.max(0.0001, vol * this._volume);

      osc.type = type;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
      if (endFreq !== startFreq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + dur);
      }

      gain.gain.setValueAtTime(scaledVol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + dur);
    } catch {
      // Suppress Web Audio exceptions (autoplay policies, teardown races).
    }
  }

  /** Play a filtered white-noise burst (explosions, impacts, thrusters, hi-hats). */
  noise(dur: number, vol: number, filterFreq = 1200): void {
    if (this._muted || this._volume <= 0) return;
    this.ensure();
    if (!this.ctx) return;

    try {
      const now = this.ctx.currentTime;
      if (!this.noiseBuffer) {
        const sampleCount = Math.floor(this.ctx.sampleRate * 1.0);
        const buf = this.ctx.createBuffer(1, sampleCount, this.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < sampleCount; i++) {
          data[i] = Math.random() * 2 - 1;
        }
        this.noiseBuffer = buf;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(Math.max(80, filterFreq), now);
      filter.frequency.exponentialRampToValueAtTime(120, now + dur);

      const gain = this.ctx.createGain();
      const scaledVol = Math.max(0.0001, vol * this._volume);
      gain.gain.setValueAtTime(scaledVol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      src.start(now);
      src.stop(now + dur);
    } catch {
      // Suppress Web Audio exceptions.
    }
  }

  /** Play a multi-step tone/sweep/noise sequence (jingles, powerups, explosions). */
  play(steps: ToneStep[]): void {
    steps.forEach(step => {
      const fire = () => {
        if (step.type === 'noise') {
          this.noise(step.dur, step.vol, step.filterFreq ?? 1200);
        } else if (step.endFreq !== undefined) {
          this.sweep(step.freq, step.endFreq, step.dur, step.vol, step.type ?? 'sine');
        } else {
          this.tone(step.freq, step.dur, step.vol, step.type ?? 'sine');
        }
      };
      if (step.delayMs) {
        setTimeout(fire, step.delayMs);
      } else {
        fire();
      }
    });
  }
}
