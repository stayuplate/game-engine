import { clamp, EventEmitter, FloatingTextSystem, ParticleSystem, uid } from '../../engine';

export type BreakoutSound = 'paddle' | 'wall' | 'launch' | 'loseLife' | 'win' | 'lose' | 'powerup' | 'stageClear';

export type BreakoutEvents = {
  sound: BreakoutSound;
  /** A brick broke — payload is its row (0 = top) for pitched sounds. */
  brick: number;
  shake: number;
};

export interface Brick {
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  hp: number;
  maxHp: number;
  alive: boolean;
}

export interface Ball {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  stuck: boolean;
}

export type PowerUpKind = 'multiball' | 'wide' | 'slow' | 'life';

export interface PowerUp {
  id: string;
  x: number;
  y: number;
  vy: number;
  kind: PowerUpKind;
}

export const BRICK_ROWS = 5;
export const BRICK_COLS = 9;
export const STAGE_COUNT = 3;

const START_BALL_SPEED = 320;
const MAX_BALL_SPEED = 560;
const BASE_PADDLE_W = 92;
const PADDLE_KEY_SPEED = 480;

const STAGE_LAYOUTS: number[][][] = [
  // Stage 1: Classic Core Array
  [
    [1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1],
    [1, 1, 1, 1, 1, 1, 1, 1, 1]
  ],
  // Stage 2: Twin Firewalls (armored 2-HP center bricks)
  [
    [2, 1, 1, 0, 2, 0, 1, 1, 2],
    [1, 2, 1, 1, 2, 1, 1, 2, 1],
    [1, 1, 2, 1, 1, 1, 2, 1, 1],
    [1, 1, 1, 2, 1, 2, 1, 1, 1],
    [0, 1, 1, 1, 2, 1, 1, 1, 0]
  ],
  // Stage 3: Mainframe Core (heavy armor fortress)
  [
    [2, 2, 1, 2, 3, 2, 1, 2, 2],
    [2, 1, 2, 1, 2, 1, 2, 1, 2],
    [1, 2, 3, 2, 2, 2, 3, 2, 1],
    [1, 1, 2, 1, 1, 1, 2, 1, 1],
    [2, 0, 1, 1, 2, 1, 1, 0, 2]
  ]
];

const ROW_COLORS = ['#ff5f5a', '#ffb454', '#fff066', '#5fe3a6', '#4fc3f7'];

/**
 * Multi-stage arcade breakout powered by the engine's ParticleSystem,
 * FloatingTextSystem, and EventEmitter. Supports mouse and keyboard steering,
 * combos, armored bricks, and falling power-up modules.
 */
export class BreakoutSim {
  readonly events = new EventEmitter<BreakoutEvents>();
  readonly particles = new ParticleSystem(350);
  readonly floatingText = new FloatingTextSystem();
  readonly width = 644;
  readonly height = 420;

  status: 'running' | 'won' | 'lost' = 'running';
  score = 0;
  lives = 3;
  stage = 1;
  combo = 0;

  paddle = { x: this.width / 2, y: this.height - 26, w: BASE_PADDLE_W, h: 10 };
  balls: Ball[] = [];
  bricks: Brick[] = [];
  powerUps: PowerUp[] = [];

  input = { left: false, right: false };

  private ballSpeed = START_BALL_SPEED;
  private wideTimer = 0;

  constructor() {
    this.buildStage(1);
    this.resetBall();
  }

  /** Primary ball getter for backward compatibility. */
  get ball(): Ball {
    return this.balls[0];
  }

  private buildStage(stageNum: number): void {
    this.stage = stageNum;
    this.bricks = [];
    this.powerUps = [];
    const layout = STAGE_LAYOUTS[(stageNum - 1) % STAGE_LAYOUTS.length];

    const margin = 24;
    const gap = 4;
    const top = 46;
    const h = 16;
    const w = (this.width - margin * 2 - gap * (BRICK_COLS - 1)) / BRICK_COLS;

    for (let row = 0; row < BRICK_ROWS; row++) {
      for (let col = 0; col < BRICK_COLS; col++) {
        const hp = layout[row]?.[col] ?? 0;
        if (hp <= 0) continue;
        this.bricks.push({
          x: margin + col * (w + gap),
          y: top + row * (h + gap),
          w,
          h,
          row,
          hp,
          maxHp: hp,
          alive: true
        });
      }
    }
  }

  movePaddle(x: number): void {
    this.paddle.x = clamp(x, this.paddle.w / 2, this.width - this.paddle.w / 2);
  }

  launch(): void {
    if (this.status !== 'running') return;
    let launched = false;
    for (const ball of this.balls) {
      if (!ball.stuck) continue;
      ball.stuck = false;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.6;
      ball.vx = Math.cos(angle) * this.ballSpeed;
      ball.vy = Math.sin(angle) * this.ballSpeed;
      launched = true;
    }
    if (launched) this.events.emit('sound', 'launch');
  }

  private resetBall(): void {
    this.ballSpeed = START_BALL_SPEED + (this.stage - 1) * 24;
    this.combo = 0;
    this.balls = [
      {
        id: uid('ball'),
        x: this.paddle.x,
        y: this.paddle.y - this.paddle.h / 2 - 7,
        vx: 0,
        vy: 0,
        r: 6,
        stuck: true
      }
    ];
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);

    if (this.status !== 'running') return;

    // Keyboard paddle steering
    const moveDir = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    if (moveDir !== 0) {
      this.movePaddle(this.paddle.x + moveDir * PADDLE_KEY_SPEED * dt);
    }

    // Wide paddle buff timer
    if (this.wideTimer > 0) {
      this.wideTimer = Math.max(0, this.wideTimer - dt);
      if (this.wideTimer === 0) {
        this.paddle.w = BASE_PADDLE_W;
        this.movePaddle(this.paddle.x);
      }
    }

    this.updatePowerUps(dt);
    this.updateBalls(dt);
  }

  private updatePowerUps(dt: number): void {
    const p = this.paddle;
    this.powerUps = this.powerUps.filter(pu => {
      pu.y += pu.vy * dt;
      if (pu.y > this.height + 16) return false;

      if (
        Math.abs(pu.x - p.x) <= p.w / 2 + 10 &&
        Math.abs(pu.y - p.y) <= p.h / 2 + 10
      ) {
        this.applyPowerUp(pu);
        return false;
      }
      return true;
    });
  }

  private applyPowerUp(pu: PowerUp): void {
    this.events.emit('sound', 'powerup');
    this.particles.burst({ x: pu.x, y: pu.y, count: 14, color: ['#5fe3a6', '#ffb454'], speedMin: 40, speedMax: 120 });

    if (pu.kind === 'wide') {
      this.paddle.w = 136;
      this.wideTimer = 10;
      this.floatingText.spawn({ x: pu.x, y: pu.y - 12, text: 'WIDE PADDLE', color: '#5fe3a6', size: 11 });
    } else if (pu.kind === 'slow') {
      this.ballSpeed = Math.max(START_BALL_SPEED * 0.85, this.ballSpeed * 0.82);
      for (const b of this.balls) {
        if (b.stuck) continue;
        const mag = Math.hypot(b.vx, b.vy) || 1;
        b.vx = (b.vx / mag) * this.ballSpeed;
        b.vy = (b.vy / mag) * this.ballSpeed;
      }
      this.floatingText.spawn({ x: pu.x, y: pu.y - 12, text: 'TIME DAMP', color: '#4fc3f7', size: 11 });
    } else if (pu.kind === 'life') {
      this.lives = Math.min(5, this.lives + 1);
      this.floatingText.spawn({ x: pu.x, y: pu.y - 12, text: '+1 BALL', color: '#ff5fa8', size: 11 });
    } else if (pu.kind === 'multiball') {
      const source = this.balls[0];
      if (source && this.balls.length < 5) {
        for (const offset of [-0.35, 0.35]) {
          const baseAngle = source.stuck ? -Math.PI / 2 : Math.atan2(source.vy, source.vx);
          const a = baseAngle + offset;
          this.balls.push({
            id: uid('ball'),
            x: source.x,
            y: source.y,
            vx: Math.cos(a) * this.ballSpeed,
            vy: Math.sin(a) * this.ballSpeed,
            r: 6,
            stuck: false
          });
        }
      }
      this.floatingText.spawn({ x: pu.x, y: pu.y - 12, text: 'MULTIBALL!', color: '#ffb454', size: 12 });
    }
  }

  private updateBalls(dt: number): void {
    const surviving: Ball[] = [];

    for (const ball of this.balls) {
      if (ball.stuck) {
        ball.x = this.paddle.x;
        ball.y = this.paddle.y - this.paddle.h / 2 - ball.r - 1;
        surviving.push(ball);
        continue;
      }

      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;

      if (ball.x - ball.r < 0) {
        ball.x = ball.r;
        ball.vx = Math.abs(ball.vx);
        this.events.emit('sound', 'wall');
      }
      if (ball.x + ball.r > this.width) {
        ball.x = this.width - ball.r;
        ball.vx = -Math.abs(ball.vx);
        this.events.emit('sound', 'wall');
      }
      if (ball.y - ball.r < 0) {
        ball.y = ball.r;
        ball.vy = Math.abs(ball.vy);
        this.events.emit('sound', 'wall');
      }

      if (ball.y - ball.r > this.height) {
        continue;
      }

      // Paddle bounce
      const p = this.paddle;
      if (
        ball.vy > 0 &&
        ball.y + ball.r >= p.y - p.h / 2 &&
        ball.y - ball.r <= p.y + p.h / 2 &&
        ball.x >= p.x - p.w / 2 - ball.r &&
        ball.x <= p.x + p.w / 2 + ball.r
      ) {
        const offset = clamp((ball.x - p.x) / (p.w / 2), -1, 1);
        const angle = -Math.PI / 2 + offset * 1.05;
        ball.vx = Math.cos(angle) * this.ballSpeed;
        ball.vy = Math.sin(angle) * this.ballSpeed;
        ball.y = p.y - p.h / 2 - ball.r;
        this.combo = 0;
        this.particles.burst({ x: ball.x, y: p.y - p.h / 2, count: 5, color: '#ffb454', speedMin: 20, speedMax: 70 });
        this.events.emit('sound', 'paddle');
      }

      // Brick collisions
      for (const brick of this.bricks) {
        if (!brick.alive) continue;

        const cx = brick.x + brick.w / 2;
        const cy = brick.y + brick.h / 2;
        const dx = Math.abs(ball.x - cx);
        const dy = Math.abs(ball.y - cy);
        if (dx > brick.w / 2 + ball.r || dy > brick.h / 2 + ball.r) continue;

        brick.hp--;
        const color = ROW_COLORS[brick.row % ROW_COLORS.length];
        if (brick.hp <= 0) {
          brick.alive = false;
          this.combo++;
          const mult = Math.min(4, 1 + Math.floor(this.combo / 4));
          const pts = (BRICK_ROWS - brick.row) * 10 * mult;
          this.score += pts;
          this.ballSpeed = Math.min(MAX_BALL_SPEED, this.ballSpeed * 1.015);
          this.particles.burst({ x: cx, y: cy, count: 10, color, speedMin: 40, speedMax: 130, shape: 'square', gravity: 180 });
          if (mult > 1) {
            this.floatingText.spawn({ x: cx, y: cy, text: `+${pts} x${mult}`, color, size: 11 });
          }
          // 18% chance to drop a power-up
          if (Math.random() < 0.18) {
            const kinds: PowerUpKind[] = ['multiball', 'wide', 'slow', 'life'];
            const kind = kinds[Math.floor(Math.random() * kinds.length)];
            this.powerUps.push({ id: uid('pu'), x: cx, y: cy, vy: 115, kind });
          }
        } else {
          this.particles.burst({ x: cx, y: cy, count: 5, color: '#e6ece9', speedMin: 30, speedMax: 80, shape: 'spark' });
        }

        this.events.emit('brick', brick.row);

        const overlapX = brick.w / 2 + ball.r - dx;
        const overlapY = brick.h / 2 + ball.r - dy;
        if (overlapX < overlapY) {
          ball.vx = ball.x < cx ? -Math.abs(ball.vx) : Math.abs(ball.vx);
        } else {
          ball.vy = ball.y < cy ? -Math.abs(ball.vy) : Math.abs(ball.vy);
        }

        const mag = Math.hypot(ball.vx, ball.vy) || 1;
        ball.vx = (ball.vx / mag) * this.ballSpeed;
        ball.vy = (ball.vy / mag) * this.ballSpeed;
        break;
      }

      surviving.push(ball);
    }

    this.balls = surviving;

    if (this.bricks.every(b => !b.alive)) {
      if (this.stage < STAGE_COUNT) {
        this.score += 200 * this.stage;
        this.events.emit('sound', 'stageClear');
        this.floatingText.spawn({
          x: this.width / 2,
          y: this.height / 2,
          text: `STAGE ${this.stage + 1} ONLINE`,
          color: '#5fe3a6',
          size: 16,
          duration: 1.2
        });
        this.buildStage(this.stage + 1);
        this.resetBall();
        return;
      } else {
        this.status = 'won';
        this.events.emit('sound', 'win');
        return;
      }
    }

    if (this.balls.length === 0) {
      this.lives--;
      this.events.emit('sound', 'loseLife');
      this.events.emit('shake', 8);
      if (this.lives <= 0) {
        this.status = 'lost';
        this.events.emit('sound', 'lose');
      } else {
        this.resetBall();
      }
    }
  }
}
