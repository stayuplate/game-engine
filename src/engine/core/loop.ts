export type TickFn = (dt: number) => void;

/**
 * requestAnimationFrame loop that reports delta time in seconds.
 * dt is clamped so a backgrounded tab does not produce huge physics jumps.
 */
export class GameLoop {
  private rafId: number | null = null;
  private lastTime = 0;

  constructor(
    private tick: TickFn,
    private maxDt = 0.15
  ) {}

  start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const frame = (now: number) => {
      const dt = Math.min((now - this.lastTime) / 1000, this.maxDt);
      this.lastTime = now;
      this.tick(dt);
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
