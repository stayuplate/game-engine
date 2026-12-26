export interface FloatingTextItem {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export interface FloatingTextOptions {
  x: number;
  y: number;
  text: string;
  color?: string;
  size?: number;
  duration?: number;
  riseSpeed?: number;
}

/**
 * Floating combat/score popups ("+20", "CRIT 84!", "COMBO x3") that rise
 * and fade in simulation time. Headless-safe.
 */
export class FloatingTextSystem {
  items: FloatingTextItem[] = [];

  spawn(opts: FloatingTextOptions): void {
    const duration = opts.duration ?? 0.75;
    this.items.push({
      x: opts.x,
      y: opts.y,
      vy: -(opts.riseSpeed ?? 36),
      text: opts.text,
      color: opts.color ?? '#ffb454',
      life: duration,
      maxLife: duration,
      size: opts.size ?? 12
    });
  }

  get count(): number {
    return this.items.length;
  }

  update(dt: number): void {
    this.items = this.items.filter(item => {
      item.life -= dt;
      if (item.life <= 0) return false;
      item.y += item.vy * dt;
      item.vy *= Math.max(0, 1 - 1.8 * dt);
      return true;
    });
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.items.length === 0) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const item of this.items) {
      const progress = 1 - item.life / item.maxLife;
      const alpha = progress < 0.65 ? 1 : Math.max(0, 1 - (progress - 0.65) / 0.35);
      const popScale = progress < 0.15 ? 0.8 + (progress / 0.15) * 0.3 : 1.0;

      ctx.globalAlpha = alpha;
      ctx.font = `700 ${Math.round(item.size * popScale)}px "Share Tech Mono", monospace`;
      ctx.fillStyle = '#0a0f0d';
      ctx.fillText(item.text, item.x + 1, item.y + 1);
      ctx.fillStyle = item.color;
      ctx.fillText(item.text, item.x, item.y);
    }

    ctx.restore();
  }

  clear(): void {
    this.items = [];
  }
}
