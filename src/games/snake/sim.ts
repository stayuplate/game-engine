import { Cell, EventEmitter, Grid } from '../../engine';

export type SnakeSound = 'start' | 'eat' | 'die';

export type SnakeEvents = {
  sound: SnakeSound;
  shake: number;
};

const START_STEP_INTERVAL = 0.14;
const MIN_STEP_INTERVAL = 0.06;
const SPEEDUP_PER_FOOD = 0.96;

/**
 * Classic snake on the engine's Grid: discrete simulation steps on a
 * fixed (and slowly shrinking) interval, driven by a continuous dt loop.
 */
export class SnakeSim {
  readonly events = new EventEmitter<SnakeEvents>();
  readonly grid = new Grid(24, 16, 26);

  status: 'ready' | 'running' | 'lost' = 'ready';
  score = 0;
  /** Head first. */
  segments: Cell[] = [];
  food: Cell = { col: 0, row: 0 };

  private dir = { x: 1, y: 0 };
  private dirQueue: { x: number; y: number }[] = [];
  private stepTimer = 0;
  private stepInterval = START_STEP_INTERVAL;

  constructor() {
    const midRow = Math.floor(this.grid.rows / 2);
    for (let i = 0; i < 4; i++) {
      this.segments.push({ col: 8 - i, row: midRow });
    }
    this.placeFood();
  }

  /** Steps per second, for the HUD. */
  get speed(): number {
    return 1 / this.stepInterval;
  }

  /** Queue a direction change; 180° reversals and repeats are ignored. */
  steer(x: number, y: number): void {
    if (this.status === 'lost') return;

    const last = this.dirQueue.length > 0 ? this.dirQueue[this.dirQueue.length - 1] : this.dir;
    if (x === -last.x && y === -last.y) return;
    if (x === last.x && y === last.y) return;

    this.dirQueue.push({ x, y });
    if (this.status === 'ready') {
      this.status = 'running';
      this.events.emit('sound', 'start');
    }
  }

  update(dt: number): void {
    if (this.status !== 'running') return;

    this.stepTimer += dt;
    while (this.stepTimer >= this.stepInterval) {
      this.stepTimer -= this.stepInterval;
      this.step();
      if (this.status !== 'running') return;
    }
  }

  private step(): void {
    if (this.dirQueue.length > 0) this.dir = this.dirQueue.shift()!;

    const head = this.segments[0];
    const next = { col: head.col + this.dir.x, row: head.row + this.dir.y };

    // The tail cell is excluded — it moves away in the same step.
    const hitsSelf = this.segments.some(
      (s, i) => i < this.segments.length - 1 && s.col === next.col && s.row === next.row
    );

    if (!this.grid.inBounds(next.col, next.row) || hitsSelf) {
      this.status = 'lost';
      this.events.emit('sound', 'die');
      this.events.emit('shake', 10);
      return;
    }

    this.segments.unshift(next);

    if (next.col === this.food.col && next.row === this.food.row) {
      this.score += 10;
      this.stepInterval = Math.max(MIN_STEP_INTERVAL, this.stepInterval * SPEEDUP_PER_FOOD);
      this.events.emit('sound', 'eat');
      this.placeFood();
    } else {
      this.segments.pop();
    }
  }

  private placeFood(): void {
    const occupied = new Set(this.segments.map(s => this.grid.key(s.col, s.row)));
    const free: Cell[] = [];
    for (let col = 0; col < this.grid.cols; col++) {
      for (let row = 0; row < this.grid.rows; row++) {
        if (!occupied.has(this.grid.key(col, row))) free.push({ col, row });
      }
    }
    if (free.length === 0) return; // board full — nothing left to place
    this.food = free[Math.floor(Math.random() * free.length)];
  }
}
