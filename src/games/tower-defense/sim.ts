import { distance, EventEmitter, FloatingTextSystem, Grid, GridPath, ParticleSystem, Scheduler, uid, Vec2 } from '../../engine';
import {
  ABILITIES,
  BOSS_INTERVAL,
  DEFAULT_PROJECTILE,
  DIFFICULTY,
  ECONOMY,
  ENEMY_DEFS,
  MAX_WAVES,
  PROJECTILE_STYLES,
  TOWER_DEFS,
  UPGRADE_GROWTH
} from './config';
import { TdSoundName } from './sfx';
import {
  DifficultyType,
  EffectVisual,
  Enemy,
  EnemyType,
  GroundLane,
  Projectile,
  SpawnLane,
  SpawnOrder,
  Tower,
  TowerType
} from './types';

export type SimStatus = 'running' | 'won' | 'lost';

export type TdSimEvents = {
  /** One-shot sound effects (mapped to the sfx module by the UI). */
  sound: TdSoundName;
  /** A tower fired — pitched per tower type. */
  towerFire: TowerType;
  /** Screen shake request with intensity in pixels. */
  shake: number;
};

export interface TdPaths {
  ground: Record<GroundLane, GridPath>;
  air: GridPath;
}

/**
 * Full tower-defense simulation, independent of React and rendering.
 * The UI drives it via update(dt) + action methods and listens to events.
 */
export class TdSim {
  readonly events = new EventEmitter<TdSimEvents>();
  private scheduler = new Scheduler();

  status: SimStatus = 'running';
  gold: number;
  lives: number;
  wave = 0;
  waveActive = false;

  towers: Tower[] = [];
  enemies: Enemy[] = [];
  projectiles: Projectile[] = [];
  effects: EffectVisual[] = [];
  particles = new ParticleSystem(450);
  floatingText = new FloatingTextSystem();

  /** Bumped whenever the tower list or tower stats change; lets the UI sync cheaply. */
  towersVersion = 0;

  airstrikeCooldown = 0;
  overclockCooldown = 0;
  overclockTimer = 0;

  private spawnQueue: SpawnOrder[] = [];
  private spawnTimer = 0;

  constructor(
    readonly difficulty: DifficultyType,
    readonly grid: Grid,
    readonly paths: TdPaths
  ) {
    const cfg = DIFFICULTY[difficulty];
    this.gold = cfg.startGold;
    this.lives = cfg.startLives;
  }

  // --- Player actions ------------------------------------------------------

  towerAt(col: number, row: number): Tower | undefined {
    return this.towers.find(t => t.col === col && t.row === row);
  }

  placeTower(type: TowerType, col: number, row: number): boolean {
    const def = TOWER_DEFS[type];
    if (this.gold < def.cost) {
      this.events.emit('sound', 'insufficientFunds');
      return false;
    }

    this.towers.push({
      id: uid('tower'),
      col,
      row,
      type,
      level: 1,
      cooldownTimer: 0,
      totalInvested: def.cost,
      antiAir: def.antiAir,
      color: def.color,
      damage: def.damage,
      range: def.range,
      cooldown: def.cooldown,
      splash: def.splash,
      slowFactor: def.slowFactor,
      slowDuration: def.slowDuration,
      chainCount: def.chainCount,
      chainFalloff: def.chainFalloff,
      chainRange: def.chainRange,
      poisonDamage: def.poisonDamage,
      poisonTicks: def.poisonTicks,
      poisonTickInterval: def.poisonTickInterval,
      maxStacks: def.maxStacks,
      buffAuraDamageMult: def.buffDamageBase,
      buffAuraCooldownMult: def.buffCooldownBase,
      buffDamageMult: 1.0,
      buffCooldownMult: 1.0
    });

    this.gold -= def.cost;
    this.updateBeaconBuffs();
    const placedPos = this.grid.center(col, row);
    this.particles.ring(placedPos.x, placedPos.y, def.color, 6, this.grid.cellSize * 0.75, 0.3);
    this.events.emit('sound', 'place');
    this.towersVersion++;
    return true;
  }

  upgradeCost(tower: Tower): number {
    return Math.round(TOWER_DEFS[tower.type].cost * ECONOMY.upgradeCostFactor * tower.level);
  }

  sellRefund(tower: Tower): number {
    return Math.round(tower.totalInvested * ECONOMY.sellRefundRate);
  }

  upgradeTower(towerId: string): boolean {
    const tower = this.towers.find(t => t.id === towerId);
    if (!tower) return false;

    const cost = this.upgradeCost(tower);
    if (this.gold < cost) {
      this.events.emit('sound', 'insufficientFunds');
      return false;
    }

    this.gold -= cost;
    tower.level++;
    tower.totalInvested += cost;

    const def = TOWER_DEFS[tower.type];
    const dmgMult = Math.pow(UPGRADE_GROWTH.damage, tower.level - 1);
    const rangeMult = Math.pow(UPGRADE_GROWTH.range, tower.level - 1);

    tower.damage = Math.round(def.damage * dmgMult);
    tower.range = def.range * rangeMult;

    if (tower.splash) tower.splash = def.splash * Math.pow(UPGRADE_GROWTH.splash, tower.level - 1);
    if (tower.chainCount !== undefined && def.chainCount !== undefined) tower.chainCount = def.chainCount + (tower.level - 1);
    if (tower.chainRange !== undefined && def.chainRange !== undefined) tower.chainRange = def.chainRange * rangeMult;
    if (tower.poisonDamage !== undefined && def.poisonDamage !== undefined) {
      tower.poisonDamage = Math.round(def.poisonDamage * dmgMult);
    }

    if (tower.type === 'beacon') {
      tower.buffAuraDamageMult = (def.buffDamageBase ?? 1.2) + UPGRADE_GROWTH.beaconDamagePerLevel * (tower.level - 1);
      tower.buffAuraCooldownMult = Math.max(
        UPGRADE_GROWTH.beaconCooldownFloor,
        (def.buffCooldownBase ?? 0.88) - UPGRADE_GROWTH.beaconCooldownPerLevel * (tower.level - 1)
      );
    }

    this.updateBeaconBuffs();
    const upPos = this.grid.center(tower.col, tower.row);
    this.particles.burst({ x: upPos.x, y: upPos.y, count: 10, color: ['#ffb454', tower.color], speedMin: 30, speedMax: 90, shape: 'spark' });
    this.floatingText.spawn({ x: upPos.x, y: upPos.y - 12, text: `LVL ${tower.level}`, color: '#ffb454', size: 11 });
    this.events.emit('sound', 'upgrade');
    this.towersVersion++;
    return true;
  }

  sellTower(towerId: string): void {
    const tower = this.towers.find(t => t.id === towerId);
    if (!tower) return;

    this.gold += this.sellRefund(tower);
    this.towers = this.towers.filter(t => t.id !== towerId);
    this.updateBeaconBuffs();
    this.events.emit('sound', 'sell');
    this.towersVersion++;
  }

  startWave(): void {
    if (this.waveActive || this.status !== 'running') return;

    this.wave++;
    this.waveActive = true;
    this.events.emit('sound', 'waveStart');

    const diffCfg = DIFFICULTY[this.difficulty];
    const queue: SpawnOrder[] = [];
    const count = 6 + this.wave * 2;
    const spawnDelay = Math.max(0.4, (1.2 - this.wave * 0.04) * diffCfg.spawnIntervalMult);

    if (this.wave % BOSS_INTERVAL === 0) {
      queue.push({ type: 'boss', delay: 0.2, lane: 'A' });
      // Fast escorts accompany the boss.
      for (let i = 0; i < Math.floor(this.wave / 2); i++) {
        queue.push({ type: 'fast', delay: 0.8, lane: i % 2 === 0 ? 'A' : 'B' });
      }
    } else {
      for (let i = 0; i < count; i++) {
        let type: EnemyType = 'basic';
        let lane: SpawnLane = i % 2 === 0 ? 'A' : 'B';

        if (this.wave >= 3 && i % 3 === 0) type = 'fast';
        if (this.wave >= 5 && i % 4 === 0) type = 'tank';
        if (this.wave >= 7 && i % 5 === 0) {
          type = 'flying';
          lane = 'F';
        }
        if (this.wave >= 9 && i % 4 === 2) type = 'shielded';
        if (this.wave >= 11 && i % 6 === 0) type = 'splitter';

        queue.push({ type, delay: spawnDelay, lane });
      }
    }

    this.spawnQueue = queue;
    this.spawnTimer = 0;
  }

  triggerAirstrike(col: number, row: number): void {
    if (this.airstrikeCooldown > 0 || this.status !== 'running') return;

    const cfg = ABILITIES.airstrike;
    this.airstrikeCooldown = cfg.cooldown;
    this.events.emit('sound', 'ability');

    const target = this.grid.center(col, row);

    this.effects.push({
      id: uid('fx'),
      type: 'airstrike_marker',
      x: target.x,
      y: target.y,
      color: '#ff5f5a',
      size: 0,
      maxSize: this.grid.cellSize * 2,
      duration: 1.0,
      age: 0
    });

    for (let i = 0; i < cfg.bombs; i++) {
      const offsetX = (i - Math.floor(cfg.bombs / 2)) * cfg.bombSpacingPx;
      this.scheduler.schedule(i * cfg.bombIntervalSec, () => {
        this.effects.push({
          id: uid('fx'),
          type: 'airstrike_bomb',
          x: target.x + offsetX,
          y: target.y,
          color: '#ffb454',
          size: 4,
          maxSize: this.grid.cellSize * 1.8,
          duration: 0.8,
          age: 0
        });
        this.particles.burst({
          x: target.x + offsetX,
          y: target.y,
          count: 18,
          color: ['#ffb454', '#ff5f5a', '#fff066'],
          speedMin: 40,
          speedMax: 160,
          shape: 'spark'
        });
        this.events.emit('shake', 12);

        const blastRadiusPx = this.grid.cellSize * cfg.blastRadiusCells;
        this.enemies.forEach(enemy => {
          if (enemy.flies) return; // air units are immune to airstrikes
          if (distance(enemy.x, enemy.y, target.x + offsetX, target.y) <= blastRadiusPx) {
            this.dealDamage(enemy, cfg.damage);
          }
        });
      });
    }
  }

  triggerOverclock(): void {
    if (this.overclockCooldown > 0 || this.status !== 'running') return;

    const cfg = ABILITIES.overclock;
    this.overclockCooldown = cfg.cooldown;
    this.overclockTimer = cfg.duration;
    this.events.emit('sound', 'ability');

    this.towers.forEach(tower => {
      const center = this.grid.center(tower.col, tower.row);
      this.effects.push({
        id: uid('fx'),
        type: 'impact',
        x: center.x,
        y: center.y,
        color: '#ff5fa8',
        size: 10,
        maxSize: this.grid.cellSize * 1.3,
        duration: 0.5,
        age: 0
      });
    });
  }

  // --- Simulation ----------------------------------------------------------

  update(dt: number): void {
    if (this.status !== 'running') return;

    this.airstrikeCooldown = Math.max(0, this.airstrikeCooldown - dt);
    this.overclockCooldown = Math.max(0, this.overclockCooldown - dt);
    this.overclockTimer = Math.max(0, this.overclockTimer - dt);

    this.scheduler.update(dt);
    this.updateSpawning(dt);
    this.updateEnemies(dt);
    this.updateProjectiles(dt);
    this.updateTowers(dt);
    this.updateEffects(dt);
    this.particles.update(dt);
    this.floatingText.update(dt);
    this.checkWaveCleared();
  }

  pathFor(enemy: Enemy): GridPath {
    return enemy.flies ? this.paths.air : this.paths.ground[enemy.lane];
  }

  private updateSpawning(dt: number): void {
    if (!this.waveActive || this.spawnQueue.length === 0) return;

    this.spawnTimer += dt;
    const next = this.spawnQueue[0];
    if (this.spawnTimer < next.delay) return;

    this.spawnTimer = 0;
    this.spawnQueue.shift();

    const def = ENEMY_DEFS[next.type];
    const diffCfg = DIFFICULTY[this.difficulty];
    const hpScale = 1 + diffCfg.hpScaleRate * (this.wave - 1);
    const rewardScale = 1 + diffCfg.rewardScaleRate * (this.wave - 1);

    const hp = Math.round(def.hp * hpScale);
    const shield = def.shield ? Math.round(def.shield * hpScale) : 0;

    const enemy: Enemy = {
      id: uid('enemy'),
      type: next.type,
      lane: next.lane === 'F' ? 'A' : next.lane,
      flies: !!def.flies,
      hp,
      maxHp: hp,
      shield,
      maxShield: shield,
      speed: def.speed,
      reward: Math.round(def.reward * rewardScale),
      leak: def.leak,
      color: def.color,
      progress: 0,
      x: 0,
      y: 0,
      slowTimer: 0,
      slowFactor: 0,
      poisonEffects: [],
      shieldRegenTimer: 0,
      enraged: false,
      splitsInto: def.splitsInto,
      splitCount: def.splitCount
    };

    const start = this.pathFor(enemy).positionAlong(0);
    enemy.x = start.x;
    enemy.y = start.y;
    this.enemies.push(enemy);
  }

  private updateEnemies(dt: number): void {
    const remaining: Enemy[] = [];
    const splitters: Enemy[] = [];

    this.enemies.forEach(enemy => {
      // Poison ticks bypass shields.
      if (enemy.poisonEffects.length > 0) {
        enemy.poisonEffects.forEach(poison => {
          poison.timer += dt;
          if (poison.timer >= poison.tickInterval) {
            poison.timer = 0;
            poison.ticksRemaining--;
            this.dealDamage(enemy, poison.damagePerTick, true);
          }
        });
        enemy.poisonEffects = enemy.poisonEffects.filter(p => p.ticksRemaining > 0);
      }

      if (enemy.slowTimer > 0) {
        enemy.slowTimer -= dt;
        if (enemy.slowTimer <= 0) enemy.slowFactor = 0;
      }

      // Shield regeneration after a hit-free delay.
      if (enemy.shield < enemy.maxShield) {
        if (enemy.shieldRegenTimer > 0) {
          enemy.shieldRegenTimer -= dt;
        } else {
          const regenRate = ENEMY_DEFS[enemy.type].shieldRegenRate ?? 10;
          enemy.shield = Math.min(enemy.maxShield, enemy.shield + regenRate * dt);
        }
      }

      if (enemy.hp <= 0) {
        this.gold += enemy.reward;
        this.particles.burst({
          x: enemy.x,
          y: enemy.y,
          count: enemy.type === 'boss' ? 32 : 10,
          color: [enemy.color, '#ffb454'],
          speedMin: 35,
          speedMax: enemy.type === 'boss' ? 180 : 105,
          shape: 'spark'
        });
        this.floatingText.spawn({
          x: enemy.x,
          y: enemy.y - 8,
          text: `+${enemy.reward}g`,
          color: '#ffb454',
          size: enemy.type === 'boss' ? 14 : 11
        });
        this.events.emit('sound', 'enemyDeath');
        if (enemy.splitsInto && enemy.splitCount) splitters.push(enemy);
        return;
      }

      const path = this.pathFor(enemy);
      const def = ENEMY_DEFS[enemy.type];
      const speedFactor = 1 - enemy.slowFactor;
      const enrageMult = enemy.enraged ? (def.enrageSpeedMult ?? 1) : 1;
      const speedPxPerSec = enemy.speed * enrageMult * speedFactor;
      enemy.progress += (speedPxPerSec / this.grid.cellSize) * dt;

      if (enemy.progress >= path.length - 0.5) {
        this.leak(enemy);
        return;
      }

      const pos = path.positionAlong(enemy.progress);
      enemy.x = pos.x;
      enemy.y = pos.y;
      remaining.push(enemy);
    });

    splitters.forEach(parent => this.spawnSplitlings(parent, remaining));
    this.enemies = remaining;
  }

  private leak(enemy: Enemy): void {
    this.lives = Math.max(0, this.lives - enemy.leak);
    this.events.emit('sound', 'leak');
    if (this.lives <= 0) {
      this.status = 'lost';
      this.waveActive = false;
      this.events.emit('sound', 'gameOver');
    }
  }

  private spawnSplitlings(parent: Enemy, into: Enemy[]): void {
    this.events.emit('sound', 'splitterSplit');
    const type = parent.splitsInto!;
    const count = parent.splitCount!;
    const def = ENEMY_DEFS[type];

    for (let i = 0; i < count; i++) {
      into.push({
        id: uid('enemy'),
        type,
        lane: parent.lane,
        flies: !!def.flies,
        hp: def.hp,
        maxHp: def.hp,
        shield: 0,
        maxShield: 0,
        speed: def.speed,
        reward: def.reward,
        leak: def.leak,
        color: def.color,
        // Stagger splitlings slightly behind the parent.
        progress: Math.max(0, parent.progress - i * 0.15 - 0.1),
        x: parent.x,
        y: parent.y,
        slowTimer: 0,
        slowFactor: 0,
        poisonEffects: [],
        shieldRegenTimer: 0,
        enraged: false
      });
    }
  }

  private updateProjectiles(dt: number): void {
    const remaining: Projectile[] = [];

    this.projectiles.forEach(proj => {
      // Home in on the target while it is alive.
      const target = this.enemies.find(e => e.id === proj.targetEnemyId);
      if (target) {
        proj.targetX = target.x;
        proj.targetY = target.y;
      }

      const dist = distance(proj.x, proj.y, proj.targetX, proj.targetY);
      const step = proj.speed * dt;

      if (step < dist) {
        proj.x += ((proj.targetX - proj.x) / dist) * step;
        proj.y += ((proj.targetY - proj.y) / dist) * step;
        remaining.push(proj);
        return;
      }

      // Impact.
      proj.x = proj.targetX;
      proj.y = proj.targetY;

      if (proj.splash > 0) {
        const splashRadiusPx = proj.splash * this.grid.cellSize;

        this.effects.push({
          id: uid('fx'),
          type: 'explosion',
          x: proj.x,
          y: proj.y,
          color: proj.color,
          size: 5,
          maxSize: splashRadiusPx,
          duration: 0.4,
          age: 0
        });

        this.enemies.forEach(enemy => {
          if (enemy.flies) return; // splash damage is ground-only
          if (distance(enemy.x, enemy.y, proj.x, proj.y) <= splashRadiusPx) {
            this.dealDamage(enemy, proj.damage);
            if (proj.slowFactor && proj.slowDuration) {
              enemy.slowTimer = proj.slowDuration;
              enemy.slowFactor = Math.max(enemy.slowFactor, proj.slowFactor);
            }
          }
        });
      } else if (target) {
        this.dealDamage(target, proj.damage);

        if (proj.type === 'poison_dart' && proj.poisonDamage && proj.poisonTicks && proj.poisonTickInterval) {
          const maxStacks = TOWER_DEFS.poison.maxStacks ?? 4;
          if (target.poisonEffects.length < maxStacks) {
            target.poisonEffects.push({
              damagePerTick: proj.poisonDamage,
              ticksRemaining: proj.poisonTicks,
              tickInterval: proj.poisonTickInterval,
              timer: 0
            });
          }
        }
      }
    });

    this.projectiles = remaining;
  }

  private updateTowers(dt: number): void {
    const overclockMult = this.overclockTimer > 0 ? ABILITIES.overclock.fireRateMult : 1;

    this.towers.forEach(tower => {
      if (tower.type === 'beacon') return; // beacons don't attack

      if (tower.cooldownTimer > 0) tower.cooldownTimer -= dt;
      if (tower.cooldownTimer > 0) return;

      const rangePx = tower.range * this.grid.cellSize;
      const center = this.grid.center(tower.col, tower.row);

      // Target priority: furthest along its path.
      let bestTarget: Enemy | null = null;
      let bestProgress = -1;
      this.enemies.forEach(enemy => {
        if (enemy.flies && !tower.antiAir) return;
        if (distance(center.x, center.y, enemy.x, enemy.y) > rangePx) return;
        if (enemy.progress > bestProgress) {
          bestProgress = enemy.progress;
          bestTarget = enemy;
        }
      });
      if (!bestTarget) return;

      tower.cooldownTimer = tower.cooldown * tower.buffCooldownMult * overclockMult;
      const damage = Math.round(tower.damage * tower.buffDamageMult);
      this.events.emit('towerFire', tower.type);

      if (tower.type === 'chain') {
        this.fireChain(tower, bestTarget, damage, center);
      } else {
        const style = PROJECTILE_STYLES[tower.type] ?? DEFAULT_PROJECTILE;
        this.projectiles.push({
          id: uid('proj'),
          type: style.kind,
          x: center.x,
          y: center.y,
          targetX: (bestTarget as Enemy).x,
          targetY: (bestTarget as Enemy).y,
          speed: style.speed,
          color: tower.color,
          damage,
          splash: tower.splash ?? 0,
          targetEnemyId: (bestTarget as Enemy).id,
          slowFactor: tower.slowFactor,
          slowDuration: tower.slowDuration,
          poisonDamage: tower.poisonDamage ? Math.round(tower.poisonDamage * tower.buffDamageMult) : undefined,
          poisonTicks: tower.poisonTicks,
          poisonTickInterval: tower.poisonTickInterval
        });
      }
    });
  }

  private fireChain(tower: Tower, firstTarget: Enemy, damage: number, origin: Vec2): void {
    const hitIds = [firstTarget.id];
    this.dealDamage(firstTarget, damage);

    const points: Vec2[] = [
      { x: origin.x, y: origin.y },
      { x: firstTarget.x, y: firstTarget.y }
    ];

    let source = firstTarget;
    let jumpsRemaining = (tower.chainCount ?? 2) - 1;
    let jumpDamage = damage * (tower.chainFalloff ?? 0.7);
    const jumpRangePx = (tower.chainRange ?? tower.range) * this.grid.cellSize;

    while (jumpsRemaining > 0) {
      let next: Enemy | null = null;
      let nextDist = Infinity;

      this.enemies.forEach(enemy => {
        if (hitIds.includes(enemy.id)) return;
        if (enemy.flies && !tower.antiAir) return;
        const d = distance(source.x, source.y, enemy.x, enemy.y);
        if (d <= jumpRangePx && d < nextDist) {
          next = enemy;
          nextDist = d;
        }
      });

      if (!next) break;
      const hit = next as Enemy;

      hitIds.push(hit.id);
      this.dealDamage(hit, Math.round(jumpDamage));
      points.push({ x: hit.x, y: hit.y });
      jumpDamage *= tower.chainFalloff ?? 0.7;
      source = hit;
      jumpsRemaining--;
    }

    this.effects.push({
      id: uid('fx'),
      type: 'lightning',
      x: origin.x,
      y: origin.y,
      color: tower.color,
      size: 3,
      maxSize: 3,
      duration: 0.15,
      age: 0,
      points
    });
  }

  private dealDamage(enemy: Enemy, amount: number, bypassesShield = false): void {
    if (!bypassesShield && enemy.shield > 0) {
      enemy.shield -= amount;
      enemy.shieldRegenTimer = ENEMY_DEFS[enemy.type].shieldRegenDelay ?? 3;
      if (enemy.shield < 0) {
        enemy.hp += enemy.shield; // leftover damage carries into hp
        enemy.shield = 0;
        this.particles.burst({ x: enemy.x, y: enemy.y, count: 10, color: '#38bdf8', speedMin: 40, speedMax: 110, shape: 'spark' });
        this.floatingText.spawn({ x: enemy.x, y: enemy.y - 14, text: 'SHIELD BREAK', color: '#38bdf8', size: 10 });
        this.events.emit('sound', 'shieldBreak');
      }
    } else {
      enemy.hp -= amount;
    }

    this.events.emit('sound', 'enemyHit');

    this.effects.push({
      id: uid('fx'),
      type: 'impact',
      x: enemy.x + (Math.random() - 0.5) * 12,
      y: enemy.y + (Math.random() - 0.5) * 12,
      color: enemy.color,
      size: 2,
      maxSize: 10,
      duration: 0.3,
      age: 0
    });

    const def = ENEMY_DEFS[enemy.type];
    if (def.enrageThreshold && !enemy.enraged && enemy.hp / enemy.maxHp <= def.enrageThreshold) {
      enemy.enraged = true;
      this.effects.push({
        id: uid('fx'),
        type: 'impact',
        x: enemy.x,
        y: enemy.y,
        color: '#f43f5e',
        size: 15,
        maxSize: 60,
        duration: 0.8,
        age: 0
      });
    }
  }

  private updateEffects(dt: number): void {
    const remaining: EffectVisual[] = [];

    this.effects.forEach(effect => {
      effect.age += dt;
      if (effect.age >= effect.duration) return;

      const progress = effect.age / effect.duration;
      if (effect.type === 'explosion' || effect.type === 'impact' || effect.type === 'airstrike_bomb') {
        effect.size = effect.maxSize * progress;
      } else if (effect.type === 'airstrike_marker') {
        effect.size = effect.maxSize * Math.sin(progress * Math.PI);
      }
      remaining.push(effect);
    });

    this.effects = remaining;
  }

  private checkWaveCleared(): void {
    if (!this.waveActive || this.spawnQueue.length > 0 || this.enemies.length > 0) return;

    this.waveActive = false;
    this.events.emit('sound', 'waveClear');
    this.gold += ECONOMY.waveBonusBase + this.wave * ECONOMY.waveBonusPerWave;

    if (this.wave >= MAX_WAVES) {
      this.status = 'won';
      this.events.emit('sound', 'victory');
    }
  }

  /** Recompute aura multipliers on all towers from the placed beacons. */
  private updateBeaconBuffs(): void {
    const beacons = this.towers.filter(t => t.type === 'beacon');

    this.towers.forEach(tower => {
      if (tower.type === 'beacon') {
        tower.buffDamageMult = 1.0;
        tower.buffCooldownMult = 1.0;
        return;
      }

      let damageBuff = 1.0;
      let cooldownBuff = 1.0;
      const center = this.grid.center(tower.col, tower.row);

      beacons.forEach(beacon => {
        const beaconCenter = this.grid.center(beacon.col, beacon.row);
        if (distance(center.x, center.y, beaconCenter.x, beaconCenter.y) <= beacon.range * this.grid.cellSize) {
          // Buffs from multiple beacons stack multiplicatively.
          damageBuff *= beacon.buffAuraDamageMult ?? 1.2;
          cooldownBuff *= beacon.buffAuraCooldownMult ?? 0.88;
        }
      });

      tower.buffDamageMult = damageBuff;
      tower.buffCooldownMult = cooldownBuff;
    });
  }
}
