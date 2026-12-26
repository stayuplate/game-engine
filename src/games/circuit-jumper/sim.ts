import {
  aabbOverlap,
  Camera2D,
  clamp,
  EventEmitter,
  FloatingTextSystem,
  Grid,
  ParticleSystem,
  Rect
} from '../../engine';
import { LEVELS, TILE_SIZE, VIEW_HEIGHT, VIEW_WIDTH } from './levels';

export type JumperSound = 'jump' | 'wallJump' | 'dash' | 'bounce' | 'crystal' | 'shard' | 'die' | 'stageClear' | 'win';

export type JumperEvents = {
  sound: JumperSound;
  flash: string;
  hitstop: number;
};

export interface DashCrystal {
  x: number;
  y: number;
  cooldown: number;
}

export interface DataShard {
  x: number;
  y: number;
  collected: boolean;
}

export interface JumperAfterimage {
  x: number;
  y: number;
  w: number;
  h: number;
  alpha: number;
}

const GRAVITY = 1220;
const MAX_FALL = 580;
const MOVE_ACCEL = 1850;
const AIR_ACCEL = 1250;
const MAX_RUN = 245;
const FRICTION = 1600;
const JUMP_VEL = -445;
const WALL_SLIDE_MAX = 115;
const WALL_JUMP_X = 280;
const WALL_JUMP_Y = -435;
const DASH_SPEED = 540;
const DASH_DURATION = 0.14;
const COYOTE_TIME = 0.11;
const JUMP_BUFFER = 0.12;

/**
 * Circuit Jumper: precision 2D tilemap platformer showcasing AABB tile collision,
 * coyote time, jump buffering, wall-slide/wall-jump, 8-way air-dash,
 * dash crystals, bounce pads, Camera2D clamping, and speedrun telemetry.
 */
export class CircuitJumperSim {
  readonly events = new EventEmitter<JumperEvents>();
  readonly camera = new Camera2D(VIEW_WIDTH, VIEW_HEIGHT);
  readonly particles = new ParticleSystem(380);
  readonly floatingText = new FloatingTextSystem();

  stageIndex = 0;
  grid!: Grid;
  tiles: string[][] = [];

  status: 'running' | 'won' = 'running';
  deaths = 0;
  shardsCollected = 0;
  totalShards = 0;
  runTime = 0;

  spawnPoint = { x: 64, y: 200 };
  exitRect: Rect = { x: 0, y: 0, w: TILE_SIZE, h: TILE_SIZE };
  crystals: DashCrystal[] = [];
  shards: DataShard[] = [];
  afterimages: JumperAfterimage[] = [];

  player = {
    x: 64,
    y: 200,
    w: 20,
    h: 24,
    vx: 0,
    vy: 0,
    facing: 1,
    grounded: false,
    wallDir: 0 as -1 | 0 | 1,
    coyoteTimer: 0,
    jumpBuffer: 0,
    canDash: true,
    dashTimer: 0,
    dashVx: 0,
    dashVy: 0,
    squashX: 1,
    squashY: 1
  };

  input = {
    left: false,
    right: false,
    up: false,
    down: false,
    jumpHeld: false,
    jumpJustPressed: false,
    dashJustPressed: false
  };

  constructor(startStage = 0) {
    this.loadStage(startStage);
  }

  get stageName(): string {
    return LEVELS[this.stageIndex]?.name ?? '';
  }

  get stageHint(): string {
    return LEVELS[this.stageIndex]?.hint ?? '';
  }

  loadStage(index: number): void {
    this.stageIndex = clamp(index, 0, LEVELS.length - 1);
    const def = LEVELS[this.stageIndex];
    const rows = def.rows.length;
    const cols = def.rows[0].length;
    this.grid = new Grid(cols, rows, TILE_SIZE);
    this.tiles = def.rows.map(r => r.split(''));

    this.crystals = [];
    this.shards = [];
    this.afterimages = [];
    this.particles.clear();

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const ch = this.tiles[r][c];
        const cx = (c + 0.5) * TILE_SIZE;
        const cy = (r + 0.5) * TILE_SIZE;
        if (ch === 'P') {
          this.spawnPoint = { x: cx - this.player.w / 2, y: (r + 1) * TILE_SIZE - this.player.h };
          this.tiles[r][c] = '.';
        } else if (ch === 'E') {
          this.exitRect = { x: c * TILE_SIZE + 4, y: r * TILE_SIZE + 2, w: TILE_SIZE - 8, h: TILE_SIZE - 2 };
          this.tiles[r][c] = '.';
        } else if (ch === 'C') {
          this.crystals.push({ x: cx, y: cy, cooldown: 0 });
          this.tiles[r][c] = '.';
        } else if (ch === '*') {
          this.shards.push({ x: cx, y: cy, collected: false });
          this.tiles[r][c] = '.';
        }
      }
    }

    this.totalShards = this.shards.length;
    this.respawnPlayer(false);
    this.camera.setBounds({ x: 0, y: 0, w: this.grid.pixelWidth, h: this.grid.pixelHeight });
    this.camera.centerOn(this.player.x + this.player.w / 2, this.player.y + this.player.h / 2);
  }

  respawnPlayer(countDeath = true): void {
    const p = this.player;
    if (countDeath) {
      this.deaths++;
      this.particles.burst({
        x: p.x + p.w / 2,
        y: p.y + p.h / 2,
        count: 22,
        color: ['#ff5f5a', '#ffb454', '#5fe3a6'],
        speedMin: 50,
        speedMax: 210,
        shape: 'square',
        gravity: 350
      });
      this.camera.addShake(0.5);
      this.events.emit('sound', 'die');
      this.events.emit('flash', '#ff5f5a');
      this.events.emit('hitstop', 0.045);
    }

    p.x = this.spawnPoint.x;
    p.y = this.spawnPoint.y;
    p.vx = 0;
    p.vy = 0;
    p.grounded = false;
    p.wallDir = 0;
    p.coyoteTimer = 0;
    p.jumpBuffer = 0;
    p.canDash = true;
    p.dashTimer = 0;
    p.squashX = 1;
    p.squashY = 1;

    this.crystals.forEach(c => {
      c.cooldown = 0;
    });
  }

  tileAt(col: number, row: number): string {
    if (!this.grid.inBounds(col, row)) return '#';
    return this.tiles[row][col];
  }

  isSolid(col: number, row: number): boolean {
    const t = this.tileAt(col, row);
    return t === '#' || t === 'B';
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);
    this.camera.update(dt);
    this.afterimages = this.afterimages.filter(a => {
      a.alpha -= dt * 3.5;
      return a.alpha > 0;
    });

    if (this.status !== 'running') return;
    this.runTime += dt;

    for (const c of this.crystals) {
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
    }

    this.updatePlayer(dt);
    this.checkPickupsAndExit();

    const p = this.player;
    this.camera.follow(
      { x: p.x + p.w / 2 + p.facing * 42, y: p.y + p.h / 2 - 12 },
      dt,
      7.5
    );
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const moveX = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const moveY = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);
    if (moveX !== 0) p.facing = moveX;

    // Ease squash-and-stretch back to neutral
    p.squashX += (1 - p.squashX) * Math.min(1, dt * 14);
    p.squashY += (1 - p.squashY) * Math.min(1, dt * 14);

    if (this.input.jumpJustPressed) {
      p.jumpBuffer = JUMP_BUFFER;
    } else {
      p.jumpBuffer = Math.max(0, p.jumpBuffer - dt);
    }

    if (p.grounded) {
      p.coyoteTimer = COYOTE_TIME;
      p.canDash = true;
    } else {
      p.coyoteTimer = Math.max(0, p.coyoteTimer - dt);
    }

    // Air-Dash initiation
    if (this.input.dashJustPressed && p.canDash && p.dashTimer <= 0) {
      p.canDash = false;
      p.dashTimer = DASH_DURATION;
      let dx = moveX;
      let dy = moveY;
      if (dx === 0 && dy === 0) dx = p.facing;
      const mag = Math.hypot(dx, dy) || 1;
      p.dashVx = (dx / mag) * DASH_SPEED;
      p.dashVy = (dy / mag) * DASH_SPEED;
      p.vx = p.dashVx;
      p.vy = p.dashVy;
      p.squashX = Math.abs(dx) > Math.abs(dy) ? 1.35 : 0.78;
      p.squashY = Math.abs(dx) > Math.abs(dy) ? 0.75 : 1.32;
      this.camera.addShake(0.22);
      this.particles.ring(p.x + p.w / 2, p.y + p.h / 2, '#4fc3f7', 5, 28, 0.22);
      this.events.emit('sound', 'dash');
    }

    if (p.dashTimer > 0) {
      p.dashTimer -= dt;
      p.vx = p.dashVx;
      p.vy = p.dashVy;
      this.afterimages.push({ x: p.x, y: p.y, w: p.w, h: p.h, alpha: 0.6 });
      if (p.dashTimer <= 0) {
        p.vx *= 0.52;
        p.vy *= 0.45;
      }
    } else {
      // Horizontal movement
      const accel = p.grounded ? MOVE_ACCEL : AIR_ACCEL;
      if (moveX !== 0) {
        p.vx += moveX * accel * dt;
        p.vx = clamp(p.vx, -MAX_RUN, MAX_RUN);
      } else {
        const decel = (p.grounded ? FRICTION : FRICTION * 0.45) * dt;
        if (Math.abs(p.vx) <= decel) p.vx = 0;
        else p.vx -= Math.sign(p.vx) * decel;
      }

      // Gravity + wall slide clamp
      p.vy = Math.min(MAX_FALL, p.vy + GRAVITY * dt);
      if (!p.grounded && p.wallDir !== 0 && p.vy > WALL_SLIDE_MAX && moveX === p.wallDir) {
        p.vy = WALL_SLIDE_MAX;
      }

      // Variable jump cut when releasing jump early
      if (!this.input.jumpHeld && p.vy < -170) {
        p.vy *= 0.62;
      }

      // Jump / Coyote Jump / Wall Jump
      if (p.jumpBuffer > 0) {
        if (p.coyoteTimer > 0) {
          p.vy = JUMP_VEL;
          p.grounded = false;
          p.coyoteTimer = 0;
          p.jumpBuffer = 0;
          p.squashX = 0.75;
          p.squashY = 1.3;
          this.particles.burst({
            x: p.x + p.w / 2,
            y: p.y + p.h,
            count: 7,
            color: '#7f938c',
            angleMin: Math.PI,
            angleMax: Math.PI * 2,
            speedMin: 20,
            speedMax: 70
          });
          this.events.emit('sound', 'jump');
        } else if (p.wallDir !== 0) {
          p.vx = -p.wallDir * WALL_JUMP_X;
          p.vy = WALL_JUMP_Y;
          p.facing = -p.wallDir;
          p.jumpBuffer = 0;
          p.squashX = 0.78;
          p.squashY = 1.25;
          this.particles.burst({
            x: p.wallDir === 1 ? p.x + p.w : p.x,
            y: p.y + p.h / 2,
            count: 8,
            color: '#ffb454',
            speedMin: 35,
            speedMax: 110,
            shape: 'spark'
          });
          this.events.emit('sound', 'wallJump');
        }
      }
    }

    // Move & resolve X axis
    p.x += p.vx * dt;
    this.resolveAxis('x');

    // Move & resolve Y axis
    const wasGrounded = p.grounded;
    p.grounded = false;
    p.y += p.vy * dt;
    this.resolveAxis('y');

    if (p.grounded && !wasGrounded) {
      p.squashX = 1.25;
      p.squashY = 0.78;
    }

    // Detect adjacent wall for wall-slide/wall-jump
    p.wallDir = 0;
    if (!p.grounded) {
      const topR = Math.floor((p.y + 3) / TILE_SIZE);
      const botR = Math.floor((p.y + p.h - 3) / TILE_SIZE);
      const leftC = Math.floor((p.x - 2) / TILE_SIZE);
      const rightC = Math.floor((p.x + p.w + 2) / TILE_SIZE);
      for (let r = topR; r <= botR; r++) {
        if (this.isSolid(leftC, r)) {
          p.wallDir = -1;
          break;
        }
        if (this.isSolid(rightC, r)) {
          p.wallDir = 1;
          break;
        }
      }
    }

    // Check spikes / out-of-bounds
    if (p.y > this.grid.pixelHeight + 48 || this.touchesHazard()) {
      this.respawnPlayer(true);
    }
  }

  private resolveAxis(axis: 'x' | 'y'): void {
    const p = this.player;
    const minC = Math.floor(p.x / TILE_SIZE);
    const maxC = Math.floor((p.x + p.w - 0.001) / TILE_SIZE);
    const minR = Math.floor(p.y / TILE_SIZE);
    const maxR = Math.floor((p.y + p.h - 0.001) / TILE_SIZE);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (!this.isSolid(c, r)) continue;
        const tileRect: Rect = { x: c * TILE_SIZE, y: r * TILE_SIZE, w: TILE_SIZE, h: TILE_SIZE };
        if (!aabbOverlap(p, tileRect)) continue;

        if (axis === 'x') {
          if (p.vx > 0) p.x = tileRect.x - p.w;
          else if (p.vx < 0) p.x = tileRect.x + tileRect.w;
          p.vx = 0;
        } else {
          if (p.vy > 0) {
            p.y = tileRect.y - p.h;
            if (this.tileAt(c, r) === 'B') {
              p.vy = JUMP_VEL * 1.42;
              p.canDash = true;
              p.grounded = false;
              p.squashX = 0.7;
              p.squashY = 1.4;
              this.particles.burst({ x: p.x + p.w / 2, y: tileRect.y, count: 12, color: '#ffb454', speedMin: 50, speedMax: 150, shape: 'spark' });
              this.events.emit('sound', 'bounce');
            } else {
              p.vy = 0;
              p.grounded = true;
            }
          } else if (p.vy < 0) {
            p.y = tileRect.y + tileRect.h;
            p.vy = 0;
          }
        }
      }
    }
  }

  private touchesHazard(): boolean {
    const p = this.player;
    const inset: Rect = { x: p.x + 3, y: p.y + 4, w: p.w - 6, h: p.h - 5 };
    const minC = Math.floor(inset.x / TILE_SIZE);
    const maxC = Math.floor((inset.x + inset.w) / TILE_SIZE);
    const minR = Math.floor(inset.y / TILE_SIZE);
    const maxR = Math.floor((inset.y + inset.h) / TILE_SIZE);

    for (let r = minR; r <= maxR; r++) {
      for (let c = minC; c <= maxC; c++) {
        if (this.tileAt(c, r) === '^') {
          const spikeRect: Rect = { x: c * TILE_SIZE + 4, y: r * TILE_SIZE + 12, w: TILE_SIZE - 8, h: TILE_SIZE - 12 };
          if (aabbOverlap(inset, spikeRect)) return true;
        }
      }
    }
    return false;
  }

  private checkPickupsAndExit(): void {
    const p = this.player;
    const px = p.x + p.w / 2;
    const py = p.y + p.h / 2;

    // Dash crystals
    for (const c of this.crystals) {
      if (c.cooldown > 0) continue;
      if (Math.hypot(px - c.x, py - c.y) <= 20) {
        c.cooldown = 2.4;
        p.canDash = true;
        this.particles.burst({ x: c.x, y: c.y, count: 12, color: '#4fc3f7', speedMin: 40, speedMax: 130, shape: 'spark' });
        this.floatingText.spawn({ x: c.x, y: c.y - 12, text: 'DASH READY', color: '#4fc3f7', size: 10 });
        this.events.emit('sound', 'crystal');
      }
    }

    // Data shards
    for (const s of this.shards) {
      if (s.collected) continue;
      if (Math.hypot(px - s.x, py - s.y) <= 19) {
        s.collected = true;
        this.shardsCollected++;
        this.particles.burst({ x: s.x, y: s.y, count: 14, color: '#ffb454', speedMin: 40, speedMax: 140, shape: 'spark' });
        this.floatingText.spawn({ x: s.x, y: s.y - 12, text: '+DATA', color: '#ffb454', size: 11 });
        this.events.emit('sound', 'shard');
      }
    }

    // Exit portal
    if (aabbOverlap(p, this.exitRect)) {
      if (this.stageIndex < LEVELS.length - 1) {
        this.events.emit('sound', 'stageClear');
        this.events.emit('flash', '#5fe3a6');
        this.loadStage(this.stageIndex + 1);
      } else {
        this.status = 'won';
        this.events.emit('sound', 'win');
        this.events.emit('flash', '#5fe3a6');
      }
    }
  }
}
