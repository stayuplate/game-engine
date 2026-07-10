import { clamp, distance, EventEmitter, uid } from '../../engine';

export type AsteroidsSound = 'fire' | 'explodeBig' | 'explodeSmall' | 'die' | 'wave';

export type AsteroidsEvents = {
  sound: AsteroidsSound;
  shake: number;
};

export type AsteroidSize = 1 | 2 | 3;

export interface Asteroid {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: AsteroidSize;
  radius: number;
  rotation: number;
  spin: number;
  /** Radius multipliers per vertex — gives each rock its jagged outline. */
  shape: number[];
}

interface Bullet {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
}

const SIZE_RADIUS: Record<AsteroidSize, number> = { 1: 12, 2: 22, 3: 38 };
const SIZE_SCORE: Record<AsteroidSize, number> = { 1: 100, 2: 50, 3: 20 };

const TURN_RATE = 3.6; // rad/s
const THRUST = 260; // px/s²
const FRICTION = 0.35; // fraction of velocity lost per second
const MAX_SPEED = 320;
const BULLET_SPEED = 440;
const BULLET_LIFE = 1.0; // seconds
const MAX_BULLETS = 4;
const FIRE_COOLDOWN = 0.22;
const INVULN_TIME = 2.0;

/**
 * Asteroids-style space shooter: inertia physics, screen wrapping and
 * rocks that split — a continuous-physics contrast to the grid games.
 */
export class AsteroidsSim {
  readonly events = new EventEmitter<AsteroidsEvents>();
  readonly width = 644;
  readonly height = 420;

  status: 'running' | 'lost' = 'running';
  score = 0;
  lives = 3;
  wave = 0;

  ship = { x: this.width / 2, y: this.height / 2, angle: -Math.PI / 2, vx: 0, vy: 0, radius: 10 };
  invulnTimer = INVULN_TIME;

  /** Continuous controls, set by the UI each frame from held keys. */
  input = { left: false, right: false, thrust: false, fire: false };

  bullets: Bullet[] = [];
  asteroids: Asteroid[] = [];

  private fireCooldown = 0;

  constructor() {
    this.spawnWave();
  }

  update(dt: number): void {
    if (this.status !== 'running') return;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    this.updateShip(dt);
    this.updateBullets(dt);
    this.updateAsteroids(dt);
    this.handleCollisions();

    if (this.asteroids.length === 0 && this.status === 'running') {
      this.spawnWave();
    }
  }

  private updateShip(dt: number): void {
    const ship = this.ship;

    if (this.input.left) ship.angle -= TURN_RATE * dt;
    if (this.input.right) ship.angle += TURN_RATE * dt;

    if (this.input.thrust) {
      ship.vx += Math.cos(ship.angle) * THRUST * dt;
      ship.vy += Math.sin(ship.angle) * THRUST * dt;
    }

    // Drag + speed cap keep the ship controllable.
    ship.vx *= 1 - FRICTION * dt;
    ship.vy *= 1 - FRICTION * dt;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }

    ship.x = this.wrapX(ship.x + ship.vx * dt);
    ship.y = this.wrapY(ship.y + ship.vy * dt);

    if (this.input.fire && this.fireCooldown <= 0 && this.bullets.length < MAX_BULLETS) {
      this.fireCooldown = FIRE_COOLDOWN;
      this.bullets.push({
        id: uid('bullet'),
        x: ship.x + Math.cos(ship.angle) * 12,
        y: ship.y + Math.sin(ship.angle) * 12,
        vx: ship.vx * 0.3 + Math.cos(ship.angle) * BULLET_SPEED,
        vy: ship.vy * 0.3 + Math.sin(ship.angle) * BULLET_SPEED,
        life: BULLET_LIFE
      });
      this.events.emit('sound', 'fire');
    }
  }

  private updateBullets(dt: number): void {
    this.bullets = this.bullets.filter(b => {
      b.life -= dt;
      if (b.life <= 0) return false;
      b.x = this.wrapX(b.x + b.vx * dt);
      b.y = this.wrapY(b.y + b.vy * dt);
      return true;
    });
  }

  private updateAsteroids(dt: number): void {
    this.asteroids.forEach(a => {
      a.x = this.wrapX(a.x + a.vx * dt);
      a.y = this.wrapY(a.y + a.vy * dt);
      a.rotation += a.spin * dt;
    });
  }

  private handleCollisions(): void {
    // Bullets vs asteroids
    const deadBullets = new Set<string>();
    const spawned: Asteroid[] = [];
    this.asteroids = this.asteroids.filter(asteroid => {
      const hit = this.bullets.find(
        b => !deadBullets.has(b.id) && distance(b.x, b.y, asteroid.x, asteroid.y) <= asteroid.radius
      );
      if (!hit) return true;

      deadBullets.add(hit.id);
      this.score += SIZE_SCORE[asteroid.size];
      this.events.emit('sound', asteroid.size === 3 ? 'explodeBig' : 'explodeSmall');
      this.events.emit('shake', asteroid.size * 1.5);

      if (asteroid.size > 1) {
        const childSize = (asteroid.size - 1) as AsteroidSize;
        for (let i = 0; i < 2; i++) {
          spawned.push(this.makeAsteroid(childSize, asteroid.x, asteroid.y));
        }
      }
      return false;
    });
    this.asteroids.push(...spawned);
    this.bullets = this.bullets.filter(b => !deadBullets.has(b.id));

    // Ship vs asteroids
    if (this.invulnTimer > 0) return;
    const ship = this.ship;
    const crash = this.asteroids.find(a => distance(a.x, a.y, ship.x, ship.y) <= a.radius + ship.radius);
    if (!crash) return;

    this.lives--;
    this.events.emit('sound', 'die');
    this.events.emit('shake', 14);

    if (this.lives <= 0) {
      this.status = 'lost';
      return;
    }

    // Respawn in the center with a grace period.
    ship.x = this.width / 2;
    ship.y = this.height / 2;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    this.invulnTimer = INVULN_TIME;
  }

  private spawnWave(): void {
    this.wave++;
    const count = 2 + this.wave;
    for (let i = 0; i < count; i++) {
      this.asteroids.push(this.makeAsteroid(3));
    }
    this.invulnTimer = Math.max(this.invulnTimer, 1.0);
    if (this.wave > 1) this.events.emit('sound', 'wave');
  }

  private makeAsteroid(size: AsteroidSize, x?: number, y?: number): Asteroid {
    let px = x ?? 0;
    let py = y ?? 0;
    if (x === undefined || y === undefined) {
      // Spawn away from the ship so a new wave can't instantly kill it.
      do {
        px = Math.random() * this.width;
        py = Math.random() * this.height;
      } while (distance(px, py, this.ship.x, this.ship.y) < 140);
    }

    const angle = Math.random() * Math.PI * 2;
    const speed = clamp((30 + Math.random() * 40 + this.wave * 5) * (1.6 - size * 0.2), 20, 220);

    return {
      id: uid('rock'),
      x: px,
      y: py,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      size,
      radius: SIZE_RADIUS[size],
      rotation: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 2,
      shape: Array.from({ length: 10 }, () => 0.75 + Math.random() * 0.5)
    };
  }

  private wrapX(x: number): number {
    return ((x % this.width) + this.width) % this.width;
  }

  private wrapY(y: number): number {
    return ((y % this.height) + this.height) % this.height;
  }
}
