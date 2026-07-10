import { clamp, EventEmitter } from '../../engine';

export type BreakoutSound = 'paddle' | 'wall' | 'launch' | 'loseLife' | 'win' | 'lose';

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
  alive: boolean;
}

export const BRICK_ROWS = 5;
export const BRICK_COLS = 9;

const START_BALL_SPEED = 320;
const MAX_BALL_SPEED = 560;

/**
 * Classic breakout simulation — the second game built on the engine,
 * kept deliberately small to show the engine's moving parts.
 */
export class BreakoutSim {
  readonly events = new EventEmitter<BreakoutEvents>();
  readonly width = 644;
  readonly height = 420;

  status: 'running' | 'won' | 'lost' = 'running';
  score = 0;
  lives = 3;

  paddle = { x: this.width / 2, y: this.height - 26, w: 90, h: 10 };
  ball = { x: 0, y: 0, vx: 0, vy: 0, r: 6, stuck: true };
  bricks: Brick[] = [];

  private ballSpeed = START_BALL_SPEED;

  constructor() {
    this.buildBricks();
    this.resetBall();
  }

  private buildBricks(): void {
    const margin = 24;
    const gap = 4;
    const top = 48;
    const h = 16;
    const w = (this.width - margin * 2 - gap * (BRICK_COLS - 1)) / BRICK_COLS;

    for (let row = 0; row < BRICK_ROWS; row++) {
      for (let col = 0; col < BRICK_COLS; col++) {
        this.bricks.push({
          x: margin + col * (w + gap),
          y: top + row * (h + gap),
          w,
          h,
          row,
          alive: true
        });
      }
    }
  }

  movePaddle(x: number): void {
    this.paddle.x = clamp(x, this.paddle.w / 2, this.width - this.paddle.w / 2);
  }

  launch(): void {
    if (!this.ball.stuck || this.status !== 'running') return;
    this.ball.stuck = false;
    // Mostly upwards with a small random tilt.
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * 0.6;
    this.ball.vx = Math.cos(angle) * this.ballSpeed;
    this.ball.vy = Math.sin(angle) * this.ballSpeed;
    this.events.emit('sound', 'launch');
  }

  private resetBall(): void {
    this.ball.stuck = true;
    this.ball.vx = 0;
    this.ball.vy = 0;
    this.ballSpeed = START_BALL_SPEED;
  }

  update(dt: number): void {
    if (this.status !== 'running') return;
    const ball = this.ball;

    if (ball.stuck) {
      ball.x = this.paddle.x;
      ball.y = this.paddle.y - this.paddle.h / 2 - ball.r - 1;
      return;
    }

    ball.x += ball.vx * dt;
    ball.y += ball.vy * dt;

    // Side and top walls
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

    // Bottom — lose a life
    if (ball.y - ball.r > this.height) {
      this.lives--;
      this.events.emit('sound', 'loseLife');
      this.events.emit('shake', 8);
      if (this.lives <= 0) {
        this.status = 'lost';
        this.events.emit('sound', 'lose');
      } else {
        this.resetBall();
      }
      return;
    }

    // Paddle bounce — angle depends on where the ball hits.
    const p = this.paddle;
    if (
      ball.vy > 0 &&
      ball.y + ball.r >= p.y - p.h / 2 &&
      ball.y - ball.r <= p.y + p.h / 2 &&
      ball.x >= p.x - p.w / 2 - ball.r &&
      ball.x <= p.x + p.w / 2 + ball.r
    ) {
      const offset = clamp((ball.x - p.x) / (p.w / 2), -1, 1);
      const angle = -Math.PI / 2 + offset * 1.05; // up to ~60° sideways
      ball.vx = Math.cos(angle) * this.ballSpeed;
      ball.vy = Math.sin(angle) * this.ballSpeed;
      ball.y = p.y - p.h / 2 - ball.r;
      this.events.emit('sound', 'paddle');
    }

    // Bricks — at most one hit per frame to avoid double bounces.
    for (const brick of this.bricks) {
      if (!brick.alive) continue;

      const cx = brick.x + brick.w / 2;
      const cy = brick.y + brick.h / 2;
      const dx = Math.abs(ball.x - cx);
      const dy = Math.abs(ball.y - cy);
      if (dx > brick.w / 2 + ball.r || dy > brick.h / 2 + ball.r) continue;

      brick.alive = false;
      this.score += (BRICK_ROWS - brick.row) * 10;
      this.ballSpeed = Math.min(MAX_BALL_SPEED, this.ballSpeed * 1.02);
      this.events.emit('brick', brick.row);

      // Reflect on the axis with the smaller penetration.
      const overlapX = brick.w / 2 + ball.r - dx;
      const overlapY = brick.h / 2 + ball.r - dy;
      if (overlapX < overlapY) {
        ball.vx = ball.x < cx ? -Math.abs(ball.vx) : Math.abs(ball.vx);
      } else {
        ball.vy = ball.y < cy ? -Math.abs(ball.vy) : Math.abs(ball.vy);
      }

      // Renormalize velocity after the speed-up.
      const mag = Math.hypot(ball.vx, ball.vy) || 1;
      ball.vx = (ball.vx / mag) * this.ballSpeed;
      ball.vy = (ball.vy / mag) * this.ballSpeed;

      if (this.bricks.every(b => !b.alive)) {
        this.status = 'won';
        this.events.emit('sound', 'win');
      }
      break;
    }
  }
}
