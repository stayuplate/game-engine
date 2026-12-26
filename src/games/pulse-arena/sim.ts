import {
  Camera2D,
  clamp,
  distance,
  EventEmitter,
  FloatingTextSystem,
  ParticleSystem,
  SeededRng,
  SpatialHash,
  uid,
  Vec2
} from '../../engine';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  ArenaEnemyKind,
  ENEMY_TYPES,
  UPGRADE_POOL,
  UpgradeDef,
  UpgradeId,
  VIEW_HEIGHT,
  VIEW_WIDTH
} from './config';

export type PulseSound =
  | 'fire'
  | 'hit'
  | 'crit'
  | 'kill'
  | 'xp'
  | 'levelUp'
  | 'dash'
  | 'nova'
  | 'hurt'
  | 'boss'
  | 'die';

export type PulseEvents = {
  sound: PulseSound;
  hitstop: number;
  flash: string;
};

export interface ArenaEnemy {
  id: string;
  kind: ArenaEnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  hp: number;
  maxHp: number;
  radius: number;
  speed: number;
  damage: number;
  xp: number;
  score: number;
  color: string;
  hitFlash: number;
  chillTimer: number;
  aiTimer: number;
  dashVx: number;
  dashVy: number;
  dashTimer: number;
}

export interface ArenaBullet {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  pierce: number;
  life: number;
  fromEnemy: boolean;
  color: string;
  hitIds: Set<string>;
}

export interface XpOrb {
  id: string;
  x: number;
  y: number;
  value: number;
  life: number;
}

export interface Afterimage {
  x: number;
  y: number;
  angle: number;
  alpha: number;
}

/**
 * Pulse Arena: twin-stick roguelike survivor showcasing Camera2D,
 * SpatialHash broad-phase collision, ParticleSystem, FloatingTextSystem,
 * SeededRng upgrade drafts, and headless simulation architecture.
 */
export class PulseArenaSim {
  readonly events = new EventEmitter<PulseEvents>();
  readonly camera = new Camera2D(VIEW_WIDTH, VIEW_HEIGHT);
  readonly particles = new ParticleSystem(600);
  readonly floatingText = new FloatingTextSystem();
  readonly enemyHash = new SpatialHash<ArenaEnemy>(80);
  readonly rng: SeededRng;

  readonly width = ARENA_WIDTH;
  readonly height = ARENA_HEIGHT;

  status: 'running' | 'levelup' | 'lost' = 'running';
  score = 0;
  kills = 0;
  elapsed = 0;
  level = 1;
  xp = 0;
  xpToNext = 50;

  player = {
    x: ARENA_WIDTH / 2,
    y: ARENA_HEIGHT / 2,
    vx: 0,
    vy: 0,
    angle: 0,
    radius: 13,
    hp: 100,
    maxHp: 100,
    moveSpeed: 220,
    invuln: 0,
    dashTimer: 0,
    dashCooldown: 0,
    dashMaxCooldown: 2.4,
    dashDirX: 1,
    dashDirY: 0,
    fireRate: 4.5,
    damage: 14,
    critChance: 0.1,
    bulletCount: 1,
    bulletSpeed: 560,
    pierce: 0,
    orbitals: 0,
    orbitalAngle: 0,
    novaLevel: 0,
    novaTimer: 0
  };

  input = {
    up: false,
    down: false,
    left: false,
    right: false,
    fire: false,
    dash: false,
    aimWorldX: ARENA_WIDTH / 2 + 100,
    aimWorldY: ARENA_HEIGHT / 2
  };

  autoFire = true;
  enemies: ArenaEnemy[] = [];
  bullets: ArenaBullet[] = [];
  orbs: XpOrb[] = [];
  afterimages: Afterimage[] = [];
  pendingUpgrades: UpgradeDef[] = [];
  upgradeCounts: Partial<Record<UpgradeId, number>> = {};

  private fireCooldown = 0;
  private spawnTimer = 0.6;
  private bossTimer = 42;
  private orbitalHitCooldowns = new Map<string, number>();

  constructor(seed: number | string = Date.now()) {
    this.rng = new SeededRng(seed);
    this.camera.setBounds({ x: 0, y: 0, w: this.width, h: this.height });
    this.camera.centerOn(this.player.x, this.player.y);
    // Initial small cluster so action starts immediately.
    for (let i = 0; i < 4; i++) {
      this.spawnEnemy('swarmer');
    }
  }

  chooseUpgrade(id: UpgradeId): void {
    if (this.status !== 'levelup') return;
    const p = this.player;
    this.upgradeCounts[id] = (this.upgradeCounts[id] ?? 0) + 1;

    switch (id) {
      case 'multishot':
        p.bulletCount = Math.min(7, p.bulletCount + 1);
        break;
      case 'pierce':
        p.pierce += 1;
        p.bulletSpeed = Math.min(860, p.bulletSpeed * 1.18);
        break;
      case 'firerate':
        p.fireRate *= 1.22;
        break;
      case 'damage':
        p.damage = Math.round(p.damage * 1.3);
        p.critChance = Math.min(0.65, p.critChance + 0.08);
        break;
      case 'orbitals':
        p.orbitals = Math.min(6, p.orbitals + 1);
        break;
      case 'nova':
        p.novaLevel += 1;
        p.novaTimer = 0.4;
        break;
      case 'nanites':
        p.maxHp += 15;
        p.hp = Math.min(p.maxHp, p.hp + 35);
        break;
      case 'thrusters':
        p.dashMaxCooldown = Math.max(0.8, p.dashMaxCooldown * 0.75);
        p.moveSpeed = Math.min(340, p.moveSpeed * 1.12);
        break;
    }

    this.pendingUpgrades = [];
    this.status = 'running';
    p.invuln = Math.max(p.invuln, 0.8);
    this.particles.ring(p.x, p.y, '#5fe3a6', 10, 90, 0.38);
    this.floatingText.spawn({ x: p.x, y: p.y - 24, text: 'MODULE INSTALLED', color: '#5fe3a6', size: 12 });
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);
    this.camera.update(dt);
    if (this.status !== 'running') return;

    this.elapsed += dt;
    this.fireCooldown = Math.max(0, this.fireCooldown - dt);

    this.updatePlayer(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.rebuildSpatialHash();
    this.updateOrbitals(dt);
    this.updateNova(dt);
    this.updateBullets(dt);
    this.updateOrbs(dt);
    this.updateAfterimages(dt);

    // Smooth camera follow with subtle aim lookahead
    const lookX = clamp((this.input.aimWorldX - this.player.x) * 0.14, -75, 75);
    const lookY = clamp((this.input.aimWorldY - this.player.y) * 0.14, -55, 55);
    this.camera.follow({ x: this.player.x + lookX, y: this.player.y + lookY }, dt, 8);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.invuln = Math.max(0, p.invuln - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);

    const mx = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const my = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
    const mLen = Math.hypot(mx, my);
    const nx = mLen > 0 ? mx / mLen : 0;
    const ny = mLen > 0 ? my / mLen : 0;

    p.angle = Math.atan2(this.input.aimWorldY - p.y, this.input.aimWorldX - p.x);

    // Trigger Phase Dash
    if (this.input.dash && p.dashCooldown <= 0) {
      p.dashCooldown = p.dashMaxCooldown;
      p.dashTimer = 0.18;
      p.invuln = Math.max(p.invuln, 0.34);
      p.dashDirX = mLen > 0 ? nx : Math.cos(p.angle);
      p.dashDirY = mLen > 0 ? ny : Math.sin(p.angle);
      this.particles.ring(p.x, p.y, '#5fe3a6', 8, 42, 0.25);
      this.events.emit('sound', 'dash');
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashDirX * p.moveSpeed * 2.9;
      p.vy = p.dashDirY * p.moveSpeed * 2.9;
      this.afterimages.push({ x: p.x, y: p.y, angle: p.angle, alpha: 0.55 });
    } else {
      p.vx = nx * p.moveSpeed;
      p.vy = ny * p.moveSpeed;
    }

    p.x = clamp(p.x + p.vx * dt, p.radius + 12, this.width - p.radius - 12);
    p.y = clamp(p.y + p.vy * dt, p.radius + 12, this.height - p.radius - 12);

    // Weapon fire
    if ((this.input.fire || this.autoFire) && this.fireCooldown <= 0 && this.enemies.length > 0) {
      this.fireCooldown = 1 / p.fireRate;
      const count = p.bulletCount;
      const spread = count > 1 ? Math.min(0.42, (count - 1) * 0.1) : 0;
      for (let i = 0; i < count; i++) {
        const frac = count === 1 ? 0 : i / (count - 1) - 0.5;
        const a = p.angle + frac * spread;
        this.bullets.push({
          id: uid('pb'),
          x: p.x + Math.cos(a) * 16,
          y: p.y + Math.sin(a) * 16,
          vx: Math.cos(a) * p.bulletSpeed,
          vy: Math.sin(a) * p.bulletSpeed,
          radius: 4,
          damage: p.damage,
          pierce: p.pierce,
          life: 1.4,
          fromEnemy: false,
          color: '#ffb454',
          hitIds: new Set()
        });
      }
      this.camera.kick(-Math.cos(p.angle) * 2.2, -Math.sin(p.angle) * 2.2);
      this.events.emit('sound', 'fire');
    }
  }

  private updateSpawning(dt: number): void {
    this.spawnTimer -= dt;
    this.bossTimer -= dt;

    if (this.bossTimer <= 0) {
      this.bossTimer = 50;
      this.spawnEnemy('boss');
      this.floatingText.spawn({ x: this.player.x, y: this.player.y - 45, text: '⚠ SENTINEL CORE DETECTED', color: '#f43f5e', size: 15, duration: 1.4 });
      this.events.emit('sound', 'boss');
      this.camera.addShake(0.45);
    }

    if (this.spawnTimer > 0 || this.enemies.length >= 75) return;

    const difficulty = 1 + this.elapsed / 35;
    this.spawnTimer = Math.max(0.28, 1.15 / difficulty);

    const roll = this.rng.next();
    let kind: ArenaEnemyKind = 'swarmer';
    if (this.elapsed > 10 && roll > 0.72) kind = 'charger';
    if (this.elapsed > 20 && roll > 0.84) kind = 'splitter';
    if (this.elapsed > 30 && roll > 0.91) kind = 'turret';

    const batch = kind === 'swarmer' ? this.rng.int(1, 2) : 1;
    for (let i = 0; i < batch; i++) {
      this.spawnEnemy(kind);
    }
  }

  private spawnEnemy(kind: ArenaEnemyKind, customX?: number, customY?: number): void {
    const def = ENEMY_TYPES[kind];
    const hpScale = 1 + this.elapsed * 0.015;
    let x = customX ?? 0;
    let y = customY ?? 0;

    if (customX === undefined || customY === undefined) {
      const angle = this.rng.range(0, Math.PI * 2);
      const dist = this.rng.range(360, 480);
      x = clamp(this.player.x + Math.cos(angle) * dist, 36, this.width - 36);
      y = clamp(this.player.y + Math.sin(angle) * dist, 36, this.height - 36);
    }

    const hp = Math.round(def.hp * hpScale);
    this.enemies.push({
      id: uid('ae'),
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      hp,
      maxHp: hp,
      radius: def.radius,
      speed: def.speed,
      damage: def.damage,
      xp: def.xp,
      score: def.score,
      color: def.color,
      hitFlash: 0,
      chillTimer: 0,
      aiTimer: this.rng.range(1.2, 2.5),
      dashVx: 0,
      dashVy: 0,
      dashTimer: 0
    });
  }

  private updateEnemies(dt: number): void {
    const p = this.player;
    const spawned: { kind: ArenaEnemyKind; x: number; y: number }[] = [];

    this.enemies = this.enemies.filter(e => {
      if (e.hp <= 0) {
        this.onEnemyKilled(e, spawned);
        return false;
      }

      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.chillTimer = Math.max(0, e.chillTimer - dt);
      const speedMult = e.chillTimer > 0 ? 0.45 : 1;
      const toPlayerAngle = Math.atan2(p.y - e.y, p.x - e.x);
      const distToPlayer = distance(e.x, e.y, p.x, p.y);

      if (e.kind === 'charger') {
        if (e.dashTimer > 0) {
          e.dashTimer -= dt;
          e.vx = e.dashVx * speedMult;
          e.vy = e.dashVy * speedMult;
        } else {
          e.vx = Math.cos(toPlayerAngle) * e.speed * speedMult;
          e.vy = Math.sin(toPlayerAngle) * e.speed * speedMult;
          e.aiTimer -= dt;
          if (e.aiTimer <= 0 && distToPlayer < 260) {
            e.aiTimer = 2.6;
            e.dashTimer = 0.42;
            e.dashVx = Math.cos(toPlayerAngle) * e.speed * 3.1;
            e.dashVy = Math.sin(toPlayerAngle) * e.speed * 3.1;
          }
        }
      } else if (e.kind === 'turret') {
        const desired = distToPlayer > 220 ? 1 : distToPlayer < 140 ? -0.6 : 0;
        e.vx = Math.cos(toPlayerAngle) * e.speed * desired * speedMult;
        e.vy = Math.sin(toPlayerAngle) * e.speed * desired * speedMult;
        e.aiTimer -= dt;
        if (e.aiTimer <= 0 && distToPlayer < 380) {
          e.aiTimer = 2.2;
          this.bullets.push({
            id: uid('eb'),
            x: e.x,
            y: e.y,
            vx: Math.cos(toPlayerAngle) * 230,
            vy: Math.sin(toPlayerAngle) * 230,
            radius: 5,
            damage: e.damage,
            pierce: 0,
            life: 2.2,
            fromEnemy: true,
            color: '#c77dff',
            hitIds: new Set()
          });
        }
      } else if (e.kind === 'boss') {
        e.vx = Math.cos(toPlayerAngle) * e.speed * speedMult;
        e.vy = Math.sin(toPlayerAngle) * e.speed * speedMult;
        e.aiTimer -= dt;
        if (e.aiTimer <= 0) {
          e.aiTimer = 2.5;
          const petals = 10;
          for (let i = 0; i < petals; i++) {
            const a = toPlayerAngle + (i / petals) * Math.PI * 2;
            this.bullets.push({
              id: uid('bb'),
              x: e.x,
              y: e.y,
              vx: Math.cos(a) * 195,
              vy: Math.sin(a) * 195,
              radius: 5.5,
              damage: 14,
              pierce: 0,
              life: 2.6,
              fromEnemy: true,
              color: '#f43f5e',
              hitIds: new Set()
            });
          }
        }
      } else {
        e.vx = Math.cos(toPlayerAngle) * e.speed * speedMult;
        e.vy = Math.sin(toPlayerAngle) * e.speed * speedMult;
      }

      e.x = clamp(e.x + e.vx * dt, e.radius + 8, this.width - e.radius - 8);
      e.y = clamp(e.y + e.vy * dt, e.radius + 8, this.height - e.radius - 8);

      // Contact damage with player
      if (distance(e.x, e.y, p.x, p.y) <= e.radius + p.radius) {
        this.hurtPlayer(e.damage);
      }

      return true;
    });

    for (const s of spawned) {
      this.spawnEnemy(s.kind, s.x, s.y);
    }
  }

  private rebuildSpatialHash(): void {
    this.enemyHash.clear();
    for (const e of this.enemies) {
      this.enemyHash.insertCircle(e, e.x, e.y, e.radius);
    }
  }

  private updateOrbitals(dt: number): void {
    const p = this.player;
    if (p.orbitals <= 0) return;

    p.orbitalAngle += dt * 3.8;
    for (const [id, cd] of this.orbitalHitCooldowns) {
      if (cd - dt <= 0) this.orbitalHitCooldowns.delete(id);
      else this.orbitalHitCooldowns.set(id, cd - dt);
    }

    const orbitR = 54;
    for (let i = 0; i < p.orbitals; i++) {
      const a = p.orbitalAngle + (i / p.orbitals) * Math.PI * 2;
      const ox = p.x + Math.cos(a) * orbitR;
      const oy = p.y + Math.sin(a) * orbitR;

      const nearby = this.enemyHash.queryRadius(ox, oy, 18);
      for (const e of nearby) {
        if (this.orbitalHitCooldowns.has(e.id)) continue;
        if (distance(ox, oy, e.x, e.y) <= e.radius + 10) {
          this.orbitalHitCooldowns.set(e.id, 0.35);
          this.damageEnemy(e, Math.round(p.damage * 1.15), false);
        }
      }
    }
  }

  private updateNova(dt: number): void {
    const p = this.player;
    if (p.novaLevel <= 0) return;

    p.novaTimer -= dt;
    if (p.novaTimer > 0) return;

    p.novaTimer = Math.max(2.0, 5.2 - p.novaLevel * 0.55);
    const radius = 125 + p.novaLevel * 22;
    this.particles.ring(p.x, p.y, '#7de8ff', 14, radius, 0.42);
    this.events.emit('sound', 'nova');

    const nearby = this.enemyHash.queryRadius(p.x, p.y, radius);
    for (const e of nearby) {
      if (distance(p.x, p.y, e.x, e.y) <= radius + e.radius) {
        e.chillTimer = 3.2;
        this.damageEnemy(e, 14 + p.novaLevel * 10, false);
      }
    }
  }

  private updateBullets(dt: number): void {
    const p = this.player;
    this.bullets = this.bullets.filter(b => {
      b.life -= dt;
      if (b.life <= 0) return false;

      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.x < 0 || b.x > this.width || b.y < 0 || b.y > this.height) return false;

      if (b.fromEnemy) {
        if (distance(b.x, b.y, p.x, p.y) <= b.radius + p.radius) {
          this.hurtPlayer(b.damage);
          return false;
        }
        return true;
      }

      // Query SpatialHash for candidate enemies near this projectile
      const candidates = this.enemyHash.queryRadius(b.x, b.y, b.radius + 24);
      for (const e of candidates) {
        if (e.hp <= 0 || b.hitIds.has(e.id)) continue;
        if (distance(b.x, b.y, e.x, e.y) <= b.radius + e.radius) {
          b.hitIds.add(e.id);
          const isCrit = this.rng.chance(p.critChance);
          const dmg = isCrit ? Math.round(b.damage * 1.9) : b.damage;
          this.damageEnemy(e, dmg, isCrit);

          // Knockback
          const mag = Math.hypot(b.vx, b.vy) || 1;
          e.x = clamp(e.x + (b.vx / mag) * 6, e.radius + 8, this.width - e.radius - 8);
          e.y = clamp(e.y + (b.vy / mag) * 6, e.radius + 8, this.height - e.radius - 8);

          if (b.pierce > 0) {
            b.pierce--;
          } else {
            return false;
          }
        }
      }
      return true;
    });
  }

  private damageEnemy(e: ArenaEnemy, amount: number, isCrit: boolean): void {
    e.hp -= amount;
    e.hitFlash = 0.09;
    this.particles.burst({
      x: e.x,
      y: e.y,
      count: isCrit ? 8 : 4,
      color: isCrit ? '#fff066' : e.color,
      speedMin: 40,
      speedMax: 130,
      shape: 'spark',
      lifeMin: 0.14,
      lifeMax: 0.28
    });
    this.floatingText.spawn({
      x: e.x + (Math.random() - 0.5) * 12,
      y: e.y - e.radius,
      text: isCrit ? `${amount}!` : `${amount}`,
      color: isCrit ? '#fff066' : '#e6ece9',
      size: isCrit ? 14 : 11,
      duration: 0.5
    });
    this.events.emit('sound', isCrit ? 'crit' : 'hit');
  }

  private onEnemyKilled(e: ArenaEnemy, spawned: { kind: ArenaEnemyKind; x: number; y: number }[]): void {
    this.kills++;
    this.score += e.score;

    const isBoss = e.kind === 'boss';
    this.particles.burst({
      x: e.x,
      y: e.y,
      count: isBoss ? 40 : 12,
      color: [e.color, '#ffb454', '#e6ece9'],
      speedMin: 50,
      speedMax: isBoss ? 240 : 150,
      shape: 'spark'
    });
    if (isBoss) {
      this.particles.ring(e.x, e.y, '#f43f5e', 10, 110, 0.5);
      this.camera.addShake(0.65);
      this.events.emit('hitstop', 0.06);
      this.floatingText.spawn({ x: e.x, y: e.y - 20, text: '+500 CORE SHATTERED', color: '#ffb454', size: 15, duration: 1.2 });
    } else {
      this.camera.addShake(0.14);
    }

    this.events.emit('sound', 'kill');

    const orbCount = isBoss ? 6 : 1;
    for (let i = 0; i < orbCount; i++) {
      this.orbs.push({
        id: uid('xp'),
        x: e.x + (Math.random() - 0.5) * (isBoss ? 40 : 8),
        y: e.y + (Math.random() - 0.5) * (isBoss ? 40 : 8),
        value: Math.round(e.xp / orbCount),
        life: 18
      });
    }

    if (e.kind === 'splitter') {
      for (let i = 0; i < 2; i++) {
        spawned.push({
          kind: 'swarmer',
          x: clamp(e.x + (i === 0 ? -16 : 16), 24, this.width - 24),
          y: clamp(e.y + (i === 0 ? -10 : 10), 24, this.height - 24)
        });
      }
    }
  }

  private updateOrbs(dt: number): void {
    const p = this.player;
    const magnetRadius = 115;

    this.orbs = this.orbs.filter(orb => {
      orb.life -= dt;
      if (orb.life <= 0) return false;

      const d = distance(orb.x, orb.y, p.x, p.y);
      if (d < magnetRadius) {
        const pull = (1 - d / magnetRadius) * 420 + 120;
        orb.x += ((p.x - orb.x) / (d || 1)) * pull * dt;
        orb.y += ((p.y - orb.y) / (d || 1)) * pull * dt;
      }

      if (d <= p.radius + 9) {
        this.gainXp(orb.value);
        this.events.emit('sound', 'xp');
        return false;
      }
      return true;
    });
  }

  private gainXp(amount: number): void {
    this.xp += amount;
    if (this.xp >= this.xpToNext && this.status === 'running') {
      this.xp -= this.xpToNext;
      this.level++;
      this.xpToNext = Math.round(this.xpToNext * 1.38 + 20);
      this.pendingUpgrades = this.rng.shuffle(UPGRADE_POOL).slice(0, 3);
      this.status = 'levelup';
      this.events.emit('sound', 'levelUp');
      this.events.emit('flash', '#5fe3a6');
    }
  }

  private hurtPlayer(amount: number): void {
    const p = this.player;
    if (p.invuln > 0) return;

    p.hp = Math.max(0, p.hp - amount);
    p.invuln = 0.75;
    this.camera.addShake(0.5);
    this.events.emit('flash', '#ff5f5a');
    this.particles.burst({ x: p.x, y: p.y, count: 14, color: '#ff5f5a', speedMin: 40, speedMax: 150 });
    this.floatingText.spawn({ x: p.x, y: p.y - 18, text: `-${amount}`, color: '#ff5f5a', size: 13 });

    if (p.hp <= 0) {
      this.status = 'lost';
      this.events.emit('sound', 'die');
      this.events.emit('hitstop', 0.08);
    } else {
      this.events.emit('sound', 'hurt');
    }
  }

  private updateAfterimages(dt: number): void {
    this.afterimages = this.afterimages.filter(a => {
      a.alpha -= dt * 2.8;
      return a.alpha > 0;
    });
  }
}
