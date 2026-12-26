export type TickFn = (dt: number) => void;

export interface LoopStats {
  fps: number;
  frameMs: number;
  elapsed: number;
  timeScale: number;
  paused: boolean;
}

export interface GameLoopOptions {
  /** Clamp incoming delta time so backgrounded tabs don't cause giant physics jumps. */
  maxDt?: number;
  /** Optional fixed timestep in seconds (e.g. 1/60). If omitted, runs variable-dt. */
  fixedStep?: number;
  /** Max fixed steps per animation frame to prevent spiral-of-death. */
  maxSubSteps?: number;
  /** Initial simulation speed multiplier (1 = normal, 0.5 = slow-mo, 2 = fast-forward). */
  timeScale?: number;
  /** Optional periodic telemetry callback (~4 times/sec). */
  onStats?: (stats: LoopStats) => void;
}

/**
 * requestAnimationFrame loop reporting delta time in seconds.
 * Supports clamped dt, timeScale (slow-mo / fast-forward), hitstop freezes,
 * pause/step debugging, optional fixed-timestep stepping, and live FPS stats.
 */
export class GameLoop {
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private hitstopRemaining = 0;

  private fpsFrames = 0;
  private fpsAccum = 0;
  private statsAccum = 0;

  private _fps = 60;
  private _frameMs = 16.67;
  private _elapsed = 0;

  timeScale: number;
  paused = false;

  private maxDt: number;
  private fixedStep: number | null;
  private maxSubSteps: number;
  private onStats?: (stats: LoopStats) => void;

  constructor(
    private tick: TickFn,
    options: number | GameLoopOptions = 0.15
  ) {
    if (typeof options === 'number') {
      this.maxDt = options;
      this.fixedStep = null;
      this.maxSubSteps = 5;
      this.timeScale = 1;
    } else {
      this.maxDt = options.maxDt ?? 0.15;
      this.fixedStep = options.fixedStep ?? null;
      this.maxSubSteps = options.maxSubSteps ?? 5;
      this.timeScale = options.timeScale ?? 1;
      this.onStats = options.onStats;
    }
  }

  /** Freeze simulation updates briefly for impact emphasis (real-time seconds). */
  hitstop(seconds: number): void {
    this.hitstopRemaining = Math.max(this.hitstopRemaining, seconds);
  }

  /** Advance exactly one frame while paused (useful for frame-by-frame debugging). */
  stepOnce(dt = 1 / 60): void {
    this._elapsed += dt;
    this.tick(dt);
  }

  get stats(): LoopStats {
    return {
      fps: this._fps,
      frameMs: this._frameMs,
      elapsed: this._elapsed,
      timeScale: this.timeScale,
      paused: this.paused
    };
  }

  start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const frame = (now: number) => {
      const rawDt = Math.min((now - this.lastTime) / 1000, this.maxDt);
      this.lastTime = now;

      this.fpsFrames++;
      this.fpsAccum += rawDt;
      this.statsAccum += rawDt;
      if (this.fpsAccum >= 0.25) {
        this._fps = Math.round(this.fpsFrames / this.fpsAccum);
        this._frameMs = Number(((this.fpsAccum / this.fpsFrames) * 1000).toFixed(1));
        this.fpsFrames = 0;
        this.fpsAccum = 0;
      }

      if (this.hitstopRemaining > 0) {
        this.hitstopRemaining = Math.max(0, this.hitstopRemaining - rawDt);
      } else if (!this.paused) {
        const scaledDt = rawDt * Math.max(0, this.timeScale);
        if (this.fixedStep && this.fixedStep > 0) {
          this.accumulator += scaledDt;
          let steps = 0;
          while (this.accumulator >= this.fixedStep && steps < this.maxSubSteps) {
            this._elapsed += this.fixedStep;
            this.tick(this.fixedStep);
            this.accumulator -= this.fixedStep;
            steps++;
          }
          if (steps === this.maxSubSteps) {
            this.accumulator = 0;
          }
        } else {
          this._elapsed += scaledDt;
          this.tick(scaledDt);
        }
      }

      if (this.onStats && this.statsAccum >= 0.25) {
        this.statsAccum = 0;
        this.onStats(this.stats);
      }

      this.rafId = requestAnimationFrame(frame);
    };
    this.rafId = requestAnimationFrame(frame);
  }

  stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  get running(): boolean {
    return this.rafId !== null;
  }
}
