import { Vec2 } from '../math/math';

export interface StrokeFillOptions {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
}

/**
 * Thin Canvas2D wrapper: frame lifecycle, screen shake and a few shape
 * helpers. Games can always draw with the raw context inside frame().
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private shakeAmount = 0;
  /** How fast screen shake decays, in intensity units per second. */
  shakeDecay = 35;

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas;
  }

  get ctx(): CanvasRenderingContext2D | null {
    return this.canvas?.getContext('2d') ?? null;
  }

  /** Add screen shake; it decays automatically over the next frames. */
  shake(intensity: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, intensity);
  }

  /** Clear the canvas, apply shake, run the draw callback, restore. */
  frame(dt: number, draw: (ctx: CanvasRenderingContext2D) => void): void {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    if (this.shakeAmount > 0) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeAmount,
        (Math.random() - 0.5) * this.shakeAmount
      );
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * this.shakeDecay);
    }
    draw(ctx);
    ctx.restore();
  }

  // --- Shape helpers -------------------------------------------------------

  circle(x: number, y: number, radius: number, opts: StrokeFillOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    this.paint(ctx, opts);
  }

  rect(x: number, y: number, w: number, h: number, opts: StrokeFillOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    this.paint(ctx, opts);
  }

  polygon(points: Vec2[], opts: StrokeFillOptions): void {
    const ctx = this.ctx;
    if (!ctx || points.length < 2) return;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.closePath();
    this.paint(ctx, opts);
  }

  polyline(points: Vec2[], opts: StrokeFillOptions & { dash?: number[] }): void {
    const ctx = this.ctx;
    if (!ctx || points.length < 2) return;
    if (opts.dash) ctx.setLineDash(opts.dash);
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    this.paint(ctx, { ...opts, fill: undefined });
    if (opts.dash) ctx.setLineDash([]);
  }

  /** Horizontal progress bar (health bars, cooldowns, ...). ratio in [0, 1]. */
  bar(x: number, y: number, w: number, h: number, ratio: number, background: string, fill: string): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.fillStyle = background;
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = fill;
    ctx.fillRect(x, y, Math.max(0, Math.min(1, ratio)) * w, h);
  }

  private paint(ctx: CanvasRenderingContext2D, opts: StrokeFillOptions): void {
    if (opts.fill) {
      ctx.fillStyle = opts.fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.lineWidth ?? 1;
      ctx.stroke();
    }
  }
}
