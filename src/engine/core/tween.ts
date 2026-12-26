export type EaseFn = (t: number) => number;

export const Easing = {
  linear: (t: number): number => t,
  easeInQuad: (t: number): number => t * t,
  easeOutQuad: (t: number): number => t * (2 - t),
  easeInOutQuad: (t: number): number => (t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t),
  easeOutCubic: (t: number): number => 1 - Math.pow(1 - t, 3),
  easeInCubic: (t: number): number => t * t * t,
  easeInOutSine: (t: number): number => -(Math.cos(Math.PI * t) - 1) / 2,
  easeOutBack: (t: number): number => {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  easeOutElastic: (t: number): number => {
    if (t === 0 || t === 1) return t;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * t) * Math.sin((t * 10 - 0.75) * c4) + 1;
  }
} as const;

interface ActiveTween {
  from: number;
  to: number;
  duration: number;
  elapsed: number;
  delay: number;
  ease: EaseFn;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
  cancelled: boolean;
}

export interface TweenOptions {
  from: number;
  to: number;
  duration: number;
  delay?: number;
  ease?: EaseFn;
  onUpdate: (value: number) => void;
  onComplete?: () => void;
}

/**
 * Simulation-time tweening manager. Advances strictly on update(dt) so
 * animations pause cleanly with the simulation.
 */
export class TweenManager {
  private tweens: ActiveTween[] = [];

  add(opts: TweenOptions): () => void {
    const tween: ActiveTween = {
      from: opts.from,
      to: opts.to,
      duration: Math.max(0.0001, opts.duration),
      elapsed: 0,
      delay: opts.delay ?? 0,
      ease: opts.ease ?? Easing.easeOutQuad,
      onUpdate: opts.onUpdate,
      onComplete: opts.onComplete,
      cancelled: false
    };
    this.tweens.push(tween);
    return () => {
      tween.cancelled = true;
    };
  }

  update(dt: number): void {
    const completed: ActiveTween[] = [];
    this.tweens = this.tweens.filter(tw => {
      if (tw.cancelled) return false;
      if (tw.delay > 0) {
        tw.delay -= dt;
        return true;
      }
      tw.elapsed += dt;
      const raw = Math.min(1, tw.elapsed / tw.duration);
      const eased = tw.ease(raw);
      tw.onUpdate(tw.from + (tw.to - tw.from) * eased);
      if (raw >= 1) {
        completed.push(tw);
        return false;
      }
      return true;
    });
    completed.forEach(tw => {
      if (!tw.cancelled) tw.onComplete?.();
    });
  }

  get activeCount(): number {
    return this.tweens.filter(t => !t.cancelled).length;
  }

  clear(): void {
    this.tweens.forEach(t => {
      t.cancelled = true;
    });
    this.tweens = [];
  }
}
