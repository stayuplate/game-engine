import { clamp, distance, EventEmitter, FloatingTextSystem, ParticleSystem, SeededRng, uid } from '../../engine';

export type AsteroidsSound = 'fire' | 'explodeBig' | 'explodeSmall' | 'die' | 'wave' | 'dash' | 'saucerFire';

export type AsteroidsEvents = {
  sound: AsteroidsSound;
  shake: number;
  hitstop: number;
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

export interface Bullet {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  fromEnemy?: boolean;
}

export interface Saucer {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  fireTimer: number;
}

export interface Star {
  x: number;
  y: number;
  size: number;
  alpha: number;
}

const SIZE_RADIUS: Record<AsteroidSize, number> = { 1: 12, 2: 22, 3: 38 };
const SIZE_SCORE: Record<AsteroidSize, number> = { 1: 100, 2: 50, 3: 20 };

const TURN_RATE = 3.7;
const THRUST = 270;
const FRICTION = 0.35;
const MAX_SPEED = 330;
const BULLET_SPEED = 460;
const BULLET_LIFE = 1.0;
const MAX_BULLETS = 5;
const FIRE_COOLDOWN = 0.2;
const INVULN_TIME = 2.0;
const DASH_COOLDOWN = 3.5;

/**
 * Void Drifter: continuous inertia space shooter with ParticleSystem thrusters,
 * rock shatter debris, Hunter Saucers on wave 2+, Phase Dash (Shift),
 * hitstop impact freezes, and a procedural starfield.
 */
export class AsteroidsSim {
  readonly events = new EventEmitter<AsteroidsEvents>();
  readonly particles = new ParticleSystem(450);
  readonly floatingText = new FloatingTextSystem();
  readonly width = 644;
  readonly height = 420;
  readonly stars: Star[];

  status: 'running' | 'lost' = 'running';
  score = 0;
  lives = 3;
  wave = 0;

  ship = { x: this.width / 2, y: this.height / 2, angle: -Math.PI / 2, vx: 0, vy: 0, radius: 10 };
  invulnTimer = INVULN_TIME;
  dashCooldown = 0;

  /** Continuous controls, set by the UI each frame from held keys. */
  input = { left: false, right: false, thrust: false, fire: false, dash: false };

  bullets: Bullet[] = [];
  asteroids: Asteroid[] = [];
  saucer: Saucer | null = null;

  private fireCooldown = 0;
  private thrusterAccum = 0;
  private saucerSpawnTimer = 10;

  constructor() {
    const starRng = new SeededRng(4242);
    this.stars = Array.from({ length: 60 }, () => ({
      x: starRng.range(0, this.width),
      y: starRng.range(0, this.height),
      size: starRng.range(0.7, 1.9),
      alpha: starRng.range(0.18, 0.7)
    }));
    this.spawnWave();
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);
    if (this.status !== 'running') return;

    this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);

    this.updateShip(dt);
    this.updateBullets(dt);
    this.updateAsteroids(dt);
    this.updateSaucer(dt);
    this.handleCollisions();

    if (this.asteroids.length === 0 && !this.saucer && this.status === 'running') {
      this.spawnWave();
    }
  }

  private updateShip(dt: number): void {
    const ship = this.ship;

    if (this.input.left) ship.angle -= TURN_RATE * dt;
    if (this.input.right) ship.angle += TURN_RATE * dt;

    if (this.input.dash && this.dashCooldown <= 0) {
      this.dashCooldown = DASH_COOLDOWN;
      this.invulnTimer = Math.max(this.invulnTimer, 0.55);
      ship.vx = Math.cos(ship.angle) * MAX_SPEED * 1.15;
      ship.vy = Math.sin(ship.angle) * MAX_SPEED * 1.15;
      this.particles.ring(ship.x, ship.y, '#5fe3a6', 6, 36, 0.28);
      this.particles.burst({
        x: ship.x,
        y: ship.y,
        count: 12,
        color: '#5fe3a6',
        angleMin: ship.angle + Math.PI - 0.5,
        angleMax: ship.angle + Math.PI + 0.5,
        speedMin: 60,
        speedMax: 160,
        shape: 'spark'
      });
      this.events.emit('sound', 'dash');
    }

    if (this.input.thrust) {
      ship.vx += Math.cos(ship.angle) * THRUST * dt;
      ship.vy += Math.sin(ship.angle) * THRUST * dt;
      this.thrusterAccum += dt;
      if (this.thrusterAccum >= 0.03) {
        this.thrusterAccum = 0;
        const backX = ship.x - Math.cos(ship.angle) * 10;
        const backY = ship.y - Math.sin(ship.angle) * 10;
        this.particles.burst({
          x: backX,
          y: backY,
          count: 2,
          color: ['#ffb454', '#ff5f5a'],
          angleMin: ship.angle + Math.PI - 0.35,
          angleMax: ship.angle + Math.PI + 0.35,
          speedMin: 40,
          speedMax: 110,
          sizeMin: 1.5,
          sizeMax: 3,
          lifeMin: 0.14,
          lifeMax: 0.28
        });
      }
    }

    ship.vx *= 1 - FRICTION * dt;
    ship.vy *= 1 - FRICTION * dt;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > MAX_SPEED) {
      ship.vx = (ship.vx / speed) * MAX_SPEED;
      ship.vy = (ship.vy / speed) * MAX_SPEED;
    }

    ship.x = this.wrapX(ship.x + ship.vx * dt);
    ship.y = this.wrapY(ship.y + ship.vy * dt);

    const playerBullets = this.bullets.filter(b => !b.fromEnemy).length;
    if (this.input.fire && this.fireCooldown <= 0 && playerBullets < MAX_BULLETS) {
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

  private updateSaucer(dt: number): void {
    if (this.wave < 2) return;

    if (!this.saucer) {
      this.saucerSpawnTimer -= dt;
      if (this.saucerSpawnTimer <= 0 && this.asteroids.length > 0) {
        const fromLeft = Math.random() < 0.5;
        this.saucer = {
          id: uid('saucer'),
          x: fromLeft ? 10 : this.width - 10,
          y: 40 + Math.random() * (this.height - 80),
          vx: (fromLeft ? 1 : -1) * (80 + this.wave * 6),
          vy: (Math.random() - 0.5) * 45,
          radius: 13,
          fireTimer: 1.4
        };
      }
      return;
    }

    const s = this.saucer;
    s.x += s.vx * dt;
    s.y = this.wrapY(s.y + s.vy * dt);
    s.fireTimer -= dt;

    if (s.fireTimer <= 0) {
      s.fireTimer = Math.max(1.0, 2.0 - this.wave * 0.1);
      const aim = Math.atan2(this.ship.y - s.y, this.ship.x - s.x) + (Math.random() - 0.5) * 0.25;
      this.bullets.push({
        id: uid('ebullet'),
        x: s.x,
        y: s.y,
        vx: Math.cos(aim) * 260,
        vy: Math.sin(aim) * 260,
        life: 1.8,
        fromEnemy: true
      });
      this.events.emit('sound', 'saucerFire');
    }

    if (s.x < -24 || s.x > this.width + 24) {
      this.saucer = null;
      this.saucerSpawnTimer = 11;
    }
  }

  private handleCollisions(): void {
    const deadBullets = new Set<string>();
    const spawned: Asteroid[] = [];

    // Player bullets vs asteroids
    this.asteroids = this.asteroids.filter(asteroid => {
      const hit = this.bullets.find(
        b => !b.fromEnemy && !deadBullets.has(b.id) && distance(b.x, b.y, asteroid.x, asteroid.y) <= asteroid.radius
      );
      if (!hit) return true;

      deadBullets.add(hit.id);
      const pts = SIZE_SCORE[asteroid.size];
      this.score += pts;
      this.particles.burst({
        x: asteroid.x,
        y: asteroid.y,
        count: asteroid.size * 7,
        color: ['#9aa3ad', '#ffb454', '#e6ece9'],
        speedMin: 35,
        speedMax: 150,
        shape: 'spark'
      });
      this.floatingText.spawn({ x: asteroid.x, y: asteroid.y - 6, text: `+${pts}`, color: '#ffb454', size: 11 });
      this.events.emit('sound', asteroid.size === 3 ? 'explodeBig' : 'explodeSmall');
      this.events.emit('shake', asteroid.size * 1.8);
      if (asteroid.size === 3) this.events.emit('hitstop', 0.03);

      if (asteroid.size > 1) {
        const childSize = (asteroid.size - 1) as AsteroidSize;
        for (let i = 0; i < 2; i++) {
          spawned.push(this.makeAsteroid(childSize, asteroid.x, asteroid.y));
        }
      }
      return false;
    });

    // Player bullets vs saucer
    if (this.saucer) {
      const s = this.saucer;
      const hit = this.bullets.find(
        b => !b.fromEnemy && !deadBullets.has(b.id) && distance(b.x, b.y, s.x, s.y) <= s.radius + 3
      );
      if (hit) {
        deadBullets.add(hit.id);
        this.score += 250;
        this.particles.burst({ x: s.x, y: s.y, count: 24, color: ['#ff5fa8', '#ffb454'], speedMin: 50, speedMax: 190, shape: 'spark' });
        this.particles.ring(s.x, s.y, '#ff5fa8', 6, 48, 0.35);
        this.floatingText.spawn({ x: s.x, y: s.y - 10, text: '+250 HUNTER', color: '#ff5fa8', size: 12 });
        this.events.emit('sound', 'explodeBig');
        this.events.emit('shake', 8);
        this.events.emit('hitstop', 0.04);
        this.saucer = null;
        this.saucerSpawnTimer = 12;
      }
    }

    this.asteroids.push(...spawned);
    this.bullets = this.bullets.filter(b => !deadBullets.has(b.id));

    // Ship vs asteroids / enemy bullets / saucer
    if (this.invulnTimer > 0) return;
    const ship = this.ship;
    const hitRock = this.asteroids.some(a => distance(a.x, a.y, ship.x, ship.y) <= a.radius + ship.radius);
    const hitEnemyBullet = this.bullets.some(b => b.fromEnemy && distance(b.x, b.y, ship.x, ship.y) <= ship.radius + 3);
    const hitSaucer = this.saucer ? distance(this.saucer.x, this.saucer.y, ship.x, ship.y) <= this.saucer.radius + ship.radius : false;

    if (!hitRock && !hitEnemyBullet && !hitSaucer) return;

    this.particles.burst({ x: ship.x, y: ship.y, count: 28, color: ['#5fe3a6', '#ffb454', '#ff5f5a'], speedMin: 40, speedMax: 200, shape: 'spark' });
    this.particles.ring(ship.x, ship.y, '#ff5f5a', 6, 52, 0.4);
    this.lives--;
    this.events.emit('sound', 'die');
    this.events.emit('shake', 14);
    this.events.emit('hitstop', 0.06);

    if (this.lives <= 0) {
      this.status = 'lost';
      return;
    }

    ship.x = this.width / 2;
    ship.y = this.height / 2;
    ship.vx = 0;
    ship.vy = 0;
    ship.angle = -Math.PI / 2;
    this.invulnTimer = INVULN_TIME;
    this.bullets = this.bullets.filter(b => !b.fromEnemy);
  }

  private spawnWave(): void {
    this.wave++;
    const count = 2 + this.wave;
    for (let i = 0; i < count; i++) {
      this.asteroids.push(this.makeAsteroid(3));
    }
    this.invulnTimer = Math.max(this.invulnTimer, 1.0);
    this.saucerSpawnTimer = 7;
    if (this.wave > 1) {
      this.floatingText.spawn({ x: this.width / 2, y: 60, text: `SECTOR WAVE ${this.wave}`, color: '#5fe3a6', size: 15, duration: 1.2 });
      this.events.emit('sound', 'wave');
    }
  }

  private makeAsteroid(size: AsteroidSize, x?: number, y?: number): Asteroid {
    let px = x ?? 0;
    let py = y ?? 0;
    if (x === undefined || y === undefined) {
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
