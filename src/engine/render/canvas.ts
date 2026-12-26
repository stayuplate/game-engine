import { Vec2 } from '../math/math';
import { Camera2D } from './camera';

export interface StrokeFillOptions {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  glow?: string;
  glowBlur?: number;
}

/**
 * Canvas2D wrapper providing frame lifecycle, optional HiDPI scaling,
 * screen shake & flash effects, optional Camera2D transforms, and drawing helpers.
 */
export class CanvasRenderer {
  private canvas: HTMLCanvasElement | null = null;
  private shakeAmount = 0;
  private flashColor: string | null = null;
  private flashTimer = 0;
  private flashDuration = 0;
  private logicalW = 0;
  private logicalH = 0;
  private dpr = 1;

  /** How fast screen shake decays, in intensity units per second. */
  shakeDecay = 35;

  /**
   * Attach to a canvas element. Optionally pass logical dimensions to
   * automatically configure crisp HiDPI (devicePixelRatio) backing buffers.
   */
  attach(canvas: HTMLCanvasElement, logicalWidth?: number, logicalHeight?: number): void {
    this.canvas = canvas;
    if (logicalWidth && logicalHeight) {
      const dpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
      this.dpr = dpr;
      this.logicalW = logicalWidth;
      this.logicalH = logicalHeight;
      const targetW = Math.round(logicalWidth * dpr);
      const targetH = Math.round(logicalHeight * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      canvas.style.width = `${logicalWidth}px`;
      canvas.style.height = `${logicalHeight}px`;
    } else {
      this.dpr = 1;
      this.logicalW = canvas.width;
      this.logicalH = canvas.height;
    }
  }

  get ctx(): CanvasRenderingContext2D | null {
    return this.canvas?.getContext('2d') ?? null;
  }

  get width(): number {
    return this.logicalW || this.canvas?.width || 0;
  }

  get height(): number {
    return this.logicalH || this.canvas?.height || 0;
  }

  /** Add screen shake; it decays automatically over the next frames. */
  shake(intensity: number): void {
    this.shakeAmount = Math.max(this.shakeAmount, intensity);
  }

  /** Brief translucent screen flash (hits, explosions, level-ups). */
  flash(color: string, duration = 0.16): void {
    this.flashColor = color;
    this.flashDuration = duration;
    this.flashTimer = duration;
  }

  /**
   * Clear the canvas, apply DPR scale + shake (+ optional Camera2D),
   * invoke `draw(ctx)`, render screen flash overlay, and restore.
   */
  frame(dt: number, draw: (ctx: CanvasRenderingContext2D) => void, camera?: Camera2D): void {
    const canvas = this.canvas;
    const ctx = this.ctx;
    if (!canvas || !ctx) return;

    const w = this.width;
    const h = this.height;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    if (this.shakeAmount > 0) {
      ctx.translate(
        (Math.random() - 0.5) * this.shakeAmount,
        (Math.random() - 0.5) * this.shakeAmount
      );
      this.shakeAmount = Math.max(0, this.shakeAmount - dt * this.shakeDecay);
    }

    if (camera) {
      camera.apply(ctx);
      draw(ctx);
      camera.restore(ctx);
    } else {
      draw(ctx);
    }

    if (this.flashTimer > 0 && this.flashColor) {
      const alpha = (this.flashTimer / Math.max(0.0001, this.flashDuration)) * 0.35;
      ctx.fillStyle = this.flashColor;
      ctx.globalAlpha = alpha;
      ctx.fillRect(0, 0, w, h);
      ctx.globalAlpha = 1;
      this.flashTimer = Math.max(0, this.flashTimer - dt);
    }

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

  roundedRect(x: number, y: number, w: number, h: number, radius: number, opts: StrokeFillOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, radius);
    this.paint(ctx, opts);
  }

  line(x1: number, y1: number, x2: number, y2: number, opts: StrokeFillOptions): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    this.paint(ctx, { ...opts, fill: undefined });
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

  text(
    str: string,
    x: number,
    y: number,
    opts: { color?: string; font?: string; align?: CanvasTextAlign; baseline?: CanvasTextBaseline } = {}
  ): void {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.fillStyle = opts.color ?? '#e6ece9';
    ctx.font = opts.font ?? '12px monospace';
    ctx.textAlign = opts.align ?? 'left';
    ctx.textBaseline = opts.baseline ?? 'alphabetic';
    ctx.fillText(str, x, y);
  }

  private paint(ctx: CanvasRenderingContext2D, opts: StrokeFillOptions): void {
    if (opts.glow) {
      ctx.shadowColor = opts.glow;
      ctx.shadowBlur = opts.glowBlur ?? 10;
    }
    if (opts.fill) {
      ctx.fillStyle = opts.fill;
      ctx.fill();
    }
    if (opts.stroke) {
      ctx.strokeStyle = opts.stroke;
      ctx.lineWidth = opts.lineWidth ?? 1;
      ctx.stroke();
    }
    if (opts.glow) {
      ctx.shadowBlur = 0;
    }
  }
}
