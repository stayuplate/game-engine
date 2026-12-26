import { clamp, damp, Vec2 } from '../math/math';
import { Rect } from '../physics/collision';

/**
 * 2D world camera with smooth exponential follow, zoom, world-bounds
 * clamping, directional recoil kicks, trauma screen shake, and
 * world <-> screen coordinate conversion.
 */
export class Camera2D {
  x = 0;
  y = 0;
  zoom = 1;

  private shakeTrauma = 0;
  private kickX = 0;
  private kickY = 0;

  shakeDecay = 2.6;
  maxShakeOffset = 14;
  bounds: Rect | null = null;

  constructor(
    public viewportWidth: number,
    public viewportHeight: number
  ) {
    this.x = viewportWidth / 2;
    this.y = viewportHeight / 2;
  }

  setBounds(bounds: Rect | null): void {
    this.bounds = bounds;
    this.clampToBounds();
  }

  /** Jump camera immediately to world coordinate (x, y). */
  centerOn(x: number, y: number): void {
    this.x = x;
    this.y = y;
    this.clampToBounds();
  }

  /** Smoothly damp camera center toward target world coordinate. */
  follow(target: Vec2, dt: number, damping = 8): void {
    this.x = damp(this.x, target.x, damping, dt);
    this.y = damp(this.y, target.y, damping, dt);
    this.clampToBounds();
  }

  /** Add camera trauma in [0, 1] for quadratic screen shake. */
  addShake(trauma: number): void {
    this.shakeTrauma = clamp(this.shakeTrauma + trauma, 0, 1);
  }

  /** Apply an instant directional recoil kick (decays smoothly). */
  kick(dx: number, dy: number): void {
    this.kickX += dx;
    this.kickY += dy;
  }

  update(dt: number): void {
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * this.shakeDecay);
    }
    this.kickX = damp(this.kickX, 0, 16, dt);
    this.kickY = damp(this.kickY, 0, 16, dt);
  }

  /** Convert a viewport/canvas pixel coordinate to world space. */
  screenToWorld(sx: number, sy: number): Vec2 {
    return {
      x: (sx - this.viewportWidth / 2) / this.zoom + this.x,
      y: (sy - this.viewportHeight / 2) / this.zoom + this.y
    };
  }

  /** Convert a world coordinate to viewport/canvas pixel space. */
  worldToScreen(wx: number, wy: number): Vec2 {
    return {
      x: (wx - this.x) * this.zoom + this.viewportWidth / 2,
      y: (wy - this.y) * this.zoom + this.viewportHeight / 2
    };
  }

  /** Check if a world-space point (with margin) is inside the visible viewport. */
  isVisible(wx: number, wy: number, margin = 40): boolean {
    const halfW = this.viewportWidth / (2 * this.zoom) + margin;
    const halfH = this.viewportHeight / (2 * this.zoom) + margin;
    return Math.abs(wx - this.x) <= halfW && Math.abs(wy - this.y) <= halfH;
  }

  /** Push camera transform onto a CanvasRenderingContext2D. Pair with restore(ctx). */
  apply(ctx: CanvasRenderingContext2D): void {
    const shakeSq = this.shakeTrauma * this.shakeTrauma;
    const ox = (Math.random() * 2 - 1) * this.maxShakeOffset * shakeSq + this.kickX;
    const oy = (Math.random() * 2 - 1) * this.maxShakeOffset * shakeSq + this.kickY;

    ctx.save();
    ctx.translate(this.viewportWidth / 2 + ox, this.viewportHeight / 2 + oy);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.x, -this.y);
  }

  restore(ctx: CanvasRenderingContext2D): void {
    ctx.restore();
  }

  private clampToBounds(): void {
    if (!this.bounds) return;
    const halfW = this.viewportWidth / (2 * this.zoom);
    const halfH = this.viewportHeight / (2 * this.zoom);

    if (this.bounds.w <= halfW * 2) {
      this.x = this.bounds.x + this.bounds.w / 2;
    } else {
      this.x = clamp(this.x, this.bounds.x + halfW, this.bounds.x + this.bounds.w - halfW);
    }

    if (this.bounds.h <= halfH * 2) {
      this.y = this.bounds.y + this.bounds.h / 2;
    } else {
      this.y = clamp(this.y, this.bounds.y + halfH, this.bounds.y + this.bounds.h - halfH);
    }
  }
}
