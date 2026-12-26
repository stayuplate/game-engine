import { Vec2 } from '../math/math';

/**
 * Unified mouse + touch pointer tracker mapped to logical canvas coordinates.
 * Call `endFrame()` at the end of each tick to clear per-frame edge states.
 */
export class PointerTracker {
  x = 0;
  y = 0;
  dx = 0;
  dy = 0;
  inside = false;
  down = false;
  justPressed = false;
  justReleased = false;
  button = 0;
  wheelDelta = 0;

  private canvas: HTMLCanvasElement | null = null;
  private logicalW = 0;
  private logicalH = 0;

  attach(canvas: HTMLCanvasElement, logicalWidth: number, logicalHeight: number): () => void {
    this.canvas = canvas;
    this.logicalW = logicalWidth;
    this.logicalH = logicalHeight;

    canvas.addEventListener('pointermove', this.onMove);
    canvas.addEventListener('pointerdown', this.onDown);
    window.addEventListener('pointerup', this.onUp);
    canvas.addEventListener('pointerleave', this.onLeave);
    canvas.addEventListener('wheel', this.onWheel, { passive: true });

    return () => this.detach();
  }

  detach(): void {
    if (this.canvas) {
      this.canvas.removeEventListener('pointermove', this.onMove);
      this.canvas.removeEventListener('pointerdown', this.onDown);
      this.canvas.removeEventListener('pointerleave', this.onLeave);
      this.canvas.removeEventListener('wheel', this.onWheel);
      this.canvas = null;
    }
    window.removeEventListener('pointerup', this.onUp);
    this.down = false;
    this.inside = false;
    this.endFrame();
  }

  get position(): Vec2 {
    return { x: this.x, y: this.y };
  }

  endFrame(): void {
    this.dx = 0;
    this.dy = 0;
    this.justPressed = false;
    this.justReleased = false;
    this.wheelDelta = 0;
  }

  private updatePos(event: PointerEvent): void {
    if (!this.canvas) return;
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;
    const nx = ((event.clientX - rect.left) / rect.width) * this.logicalW;
    const ny = ((event.clientY - rect.top) / rect.height) * this.logicalH;
    this.dx += nx - this.x;
    this.dy += ny - this.y;
    this.x = nx;
    this.y = ny;
  }

  private onMove = (event: PointerEvent) => {
    this.inside = true;
    this.updatePos(event);
  };

  private onDown = (event: PointerEvent) => {
    this.inside = true;
    this.updatePos(event);
    this.down = true;
    this.justPressed = true;
    this.button = event.button;
  };

  private onUp = (event: PointerEvent) => {
    if (this.down) {
      this.updatePos(event);
      this.down = false;
      this.justReleased = true;
    }
  };

  private onLeave = () => {
    this.inside = false;
  };

  private onWheel = (event: WheelEvent) => {
    this.wheelDelta += event.deltaY;
  };
}
