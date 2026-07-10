export interface ToneStep {
  freq: number;
  dur: number;
  vol: number;
  type?: OscillatorType;
  /** Start offset in milliseconds relative to the play() call. */
  delayMs?: number;
}

/**
 * Tiny Web-Audio synthesizer for retro sound effects. No assets needed —
 * every sound is an oscillator tone with an exponential fade-out.
 */
export class Synth {
  private ctx: AudioContext | null = null;
  private _muted = false;

  /** Create/resume the AudioContext. Call from a user gesture handler. */
  ensure(): void {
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
      this.ctx.resume();
    }
  }

  get muted(): boolean {
    return this._muted;
  }

  set muted(value: boolean) {
    this._muted = value;
  }

  /** Play a single tone. Silently does nothing if audio is unavailable. */
  tone(freq: number, dur: number, vol: number, type: OscillatorType = 'sine'): void {
    if (this._muted) return;
    this.ensure();
    if (!this.ctx) return;

    try {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = type;
      osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

      gain.gain.setValueAtTime(vol, this.ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, this.ctx.currentTime + dur);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start();
      osc.stop(this.ctx.currentTime + dur);
    } catch {
      // Suppress Web Audio exceptions (autoplay policies, teardown races).
    }
  }

  /** Play a short tone sequence, e.g. a two-note jingle. */
  play(steps: ToneStep[]): void {
    steps.forEach(step => {
      const fire = () => this.tone(step.freq, step.dur, step.vol, step.type ?? 'sine');
      if (step.delayMs) {
        setTimeout(fire, step.delayMs);
      } else {
        fire();
      }
    });
  }
}
