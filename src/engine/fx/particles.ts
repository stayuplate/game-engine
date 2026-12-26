import { ObjectPool } from '../core/pool';

export type ParticleShape = 'circle' | 'square' | 'spark' | 'ring';

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  endSize: number;
  life: number;
  maxLife: number;
  color: string;
  gravity: number;
  drag: number;
  shape: ParticleShape;
  alpha: number;
}

export interface BurstOptions {
  x: number;
  y: number;
  count?: number;
  color?: string | string[];
  speedMin?: number;
  speedMax?: number;
  angleMin?: number;
  angleMax?: number;
  sizeMin?: number;
  sizeMax?: number;
  endSize?: number;
  lifeMin?: number;
  lifeMax?: number;
  gravity?: number;
  drag?: number;
  shape?: ParticleShape;
  alpha?: number;
}

function createEmptyParticle(): Particle {
  return {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    size: 3,
    endSize: 0,
    life: 0,
    maxLife: 0.4,
    color: '#ffb454',
    gravity: 0,
    drag: 0,
    shape: 'circle',
    alpha: 1
  };
}

/**
 * Pooled 2D particle system for explosions, hit sparks, thruster trails,
 * dust puffs, and shockwave rings. Headless-safe for simulations and tests.
 */
export class ParticleSystem {
  private pool: ObjectPool<Particle>;
  readonly maxParticles: number;

  constructor(maxParticles = 600) {
    this.maxParticles = maxParticles;
    this.pool = new ObjectPool(createEmptyParticle, undefined, 64);
  }

  get count(): number {
    return this.pool.activeCount;
  }

  /** Emit a burst of particles with randomized angle, speed, size, and lifetime. */
  burst(opts: BurstOptions): void {
    const count = opts.count ?? 12;
    const speedMin = opts.speedMin ?? 40;
    const speedMax = opts.speedMax ?? 160;
    const angleMin = opts.angleMin ?? 0;
    const angleMax = opts.angleMax ?? Math.PI * 2;
    const sizeMin = opts.sizeMin ?? 2;
    const sizeMax = opts.sizeMax ?? 4.5;
    const lifeMin = opts.lifeMin ?? 0.25;
    const lifeMax = opts.lifeMax ?? 0.6;
    const gravity = opts.gravity ?? 0;
    const drag = opts.drag ?? 2.2;
    const shape = opts.shape ?? 'circle';
    const alpha = opts.alpha ?? 1;
    const colors = Array.isArray(opts.color) ? opts.color : [opts.color ?? '#ffb454'];

    for (let i = 0; i < count; i++) {
      if (this.pool.activeCount >= this.maxParticles) break;
      const p = this.pool.acquire();
      const angle = angleMin + Math.random() * (angleMax - angleMin);
      const speed = speedMin + Math.random() * (speedMax - speedMin);
      const maxLife = lifeMin + Math.random() * (lifeMax - lifeMin);

      p.x = opts.x;
      p.y = opts.y;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.size = sizeMin + Math.random() * (sizeMax - sizeMin);
      p.endSize = opts.endSize ?? (shape === 'ring' ? p.size * 5 : 0);
      p.life = maxLife;
      p.maxLife = maxLife;
      p.color = colors[i % colors.length];
      p.gravity = gravity;
      p.drag = drag;
      p.shape = shape;
      p.alpha = alpha;
    }
  }

  /** Emit an expanding shockwave ring at (x, y). */
  ring(x: number, y: number, color: string, startRadius = 4, endRadius = 42, duration = 0.35): void {
    this.burst({
      x,
      y,
      count: 1,
      color,
      speedMin: 0,
      speedMax: 0,
      sizeMin: startRadius,
      sizeMax: startRadius,
      endSize: endRadius,
      lifeMin: duration,
      lifeMax: duration,
      drag: 0,
      shape: 'ring'
    });
  }

  update(dt: number): void {
    this.pool.forEachActive(p => {
      p.life -= dt;
      if (p.life <= 0) return false;

      if (p.drag > 0) {
        const dampFactor = Math.max(0, 1 - p.drag * dt);
        p.vx *= dampFactor;
        p.vy *= dampFactor;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      return true;
    });
  }

  draw(ctx: CanvasRenderingContext2D): void {
    if (this.pool.activeCount === 0) return;
    ctx.save();
    for (const p of this.pool.active) {
      const t = 1 - p.life / p.maxLife;
      const radius = Math.max(0.2, p.size + (p.endSize - p.size) * t);
      const a = Math.max(0, (1 - t) * p.alpha);
      ctx.globalAlpha = a;

      if (p.shape === 'ring') {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, 2.5 * (1 - t));
        ctx.stroke();
      } else if (p.shape === 'square') {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - radius, p.y - radius, radius * 2, radius * 2);
      } else if (p.shape === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, radius * 0.6);
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.04, p.y - p.vy * 0.04);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
    }
    ctx.restore();
  }

  clear(): void {
    this.pool.releaseAll();
  }
}
