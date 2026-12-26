import { Cell, EventEmitter, FloatingTextSystem, Grid, ParticleSystem } from '../../engine';

export type SnakeSound = 'start' | 'eat' | 'bonus' | 'die';

export type SnakeEvents = {
  sound: SnakeSound;
  shake: number;
};

export interface BonusFood {
  cell: Cell;
  ttl: number;
  maxTtl: number;
}

const START_STEP_INTERVAL = 0.14;
const MIN_STEP_INTERVAL = 0.058;
const SPEEDUP_PER_FOOD = 0.96;

/**
 * Grid Serpent: discrete-step simulation with smooth interpolation state,
 * timed Golden Byte bonus pickups, optional edge-wrapping, particles, and floating text.
 */
export class SnakeSim {
  readonly events = new EventEmitter<SnakeEvents>();
  readonly grid = new Grid(24, 16, 26);
  readonly particles = new ParticleSystem(240);
  readonly floatingText = new FloatingTextSystem();

  status: 'ready' | 'running' | 'lost' = 'ready';
  score = 0;
  wrapWalls = false;

  /** Head first. */
  segments: Cell[] = [];
  /** Previous step segments for smooth visual interpolation. */
  prevSegments: Cell[] = [];
  food: Cell = { col: 0, row: 0 };
  bonusFood: BonusFood | null = null;

  private dir = { x: 1, y: 0 };
  private dirQueue: { x: number; y: number }[] = [];
  private stepTimer = 0;
  private stepInterval = START_STEP_INTERVAL;
  private foodsEaten = 0;

  constructor(wrapWalls = false) {
    this.wrapWalls = wrapWalls;
    const midRow = Math.floor(this.grid.rows / 2);
    for (let i = 0; i < 4; i++) {
      this.segments.push({ col: 8 - i, row: midRow });
    }
    this.prevSegments = this.segments.map(s => ({ ...s }));
    this.placeFood();
  }

  /** Steps per second, for the HUD. */
  get speed(): number {
    return 1 / this.stepInterval;
  }

  /** Normalized [0, 1] progress between the last and next discrete step. */
  get stepProgress(): number {
    if (this.status !== 'running') return 1;
    return Math.min(1, this.stepTimer / this.stepInterval);
  }

  /** Queue a direction change; 180° reversals and repeats are ignored. */
  steer(x: number, y: number): void {
    if (this.status === 'lost') return;

    const last = this.dirQueue.length > 0 ? this.dirQueue[this.dirQueue.length - 1] : this.dir;
    if (x === -last.x && y === -last.y) return;
    if (x === last.x && y === last.y) return;

    if (this.dirQueue.length < 3) {
      this.dirQueue.push({ x, y });
    }
    if (this.status === 'ready') {
      this.status = 'running';
      this.events.emit('sound', 'start');
    }
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);

    if (this.status !== 'running') return;

    if (this.bonusFood) {
      this.bonusFood.ttl -= dt;
      if (this.bonusFood.ttl <= 0) {
        this.bonusFood = null;
      }
    }

    this.stepTimer += dt;
    while (this.stepTimer >= this.stepInterval) {
      this.stepTimer -= this.stepInterval;
      this.step();
      if (this.status !== 'running') return;
    }
  }

  private step(): void {
    this.prevSegments = this.segments.map(s => ({ ...s }));
    if (this.dirQueue.length > 0) this.dir = this.dirQueue.shift()!;

    const head = this.segments[0];
    let nextCol = head.col + this.dir.x;
    let nextRow = head.row + this.dir.y;

    if (this.wrapWalls) {
      nextCol = (nextCol + this.grid.cols) % this.grid.cols;
      nextRow = (nextRow + this.grid.rows) % this.grid.rows;
    }

    const next = { col: nextCol, row: nextRow };

    const hitsSelf = this.segments.some(
      (s, i) => i < this.segments.length - 1 && s.col === next.col && s.row === next.row
    );

    if (!this.grid.inBounds(next.col, next.row) || hitsSelf) {
      this.status = 'lost';
      const hc = this.grid.center(head.col, head.row);
      this.particles.burst({ x: hc.x, y: hc.y, count: 24, color: ['#ff5f5a', '#5fe3a6'], speedMin: 40, speedMax: 170 });
      this.events.emit('sound', 'die');
      this.events.emit('shake', 10);
      return;
    }

    this.segments.unshift(next);

    if (this.bonusFood && next.col === this.bonusFood.cell.col && next.row === this.bonusFood.cell.row) {
      const pos = this.grid.center(next.col, next.row);
      this.score += 30;
      this.bonusFood = null;
      this.particles.burst({ x: pos.x, y: pos.y, count: 18, color: ['#ffb454', '#fff066'], speedMin: 50, speedMax: 150, shape: 'spark' });
      this.floatingText.spawn({ x: pos.x, y: pos.y - 6, text: '+30 GOLDEN', color: '#ffb454', size: 12 });
      this.events.emit('sound', 'bonus');
      this.segments.pop();
      return;
    }

    if (next.col === this.food.col && next.row === this.food.row) {
      const pos = this.grid.center(next.col, next.row);
      this.score += 10;
      this.foodsEaten++;
      this.stepInterval = Math.max(MIN_STEP_INTERVAL, this.stepInterval * SPEEDUP_PER_FOOD);
      this.particles.burst({ x: pos.x, y: pos.y, count: 10, color: ['#ff5f5a', '#ffb454'], speedMin: 35, speedMax: 110 });
      this.floatingText.spawn({ x: pos.x, y: pos.y - 6, text: '+10', color: '#5fe3a6', size: 11 });
      this.events.emit('sound', 'eat');
      this.placeFood();
      if (this.foodsEaten % 5 === 0 && !this.bonusFood) {
        this.placeBonusFood();
      }
    } else {
      this.segments.pop();
    }
  }

  private freeCells(): Cell[] {
    const occupied = new Set(this.segments.map(s => this.grid.key(s.col, s.row)));
    occupied.add(this.grid.key(this.food.col, this.food.row));
    if (this.bonusFood) occupied.add(this.grid.key(this.bonusFood.cell.col, this.bonusFood.cell.row));
    const free: Cell[] = [];
    for (let col = 0; col < this.grid.cols; col++) {
      for (let row = 0; row < this.grid.rows; row++) {
        if (!occupied.has(this.grid.key(col, row))) free.push({ col, row });
      }
    }
    return free;
  }

  private placeFood(): void {
    const occupied = new Set(this.segments.map(s => this.grid.key(s.col, s.row)));
    const free: Cell[] = [];
    for (let col = 0; col < this.grid.cols; col++) {
      for (let row = 0; row < this.grid.rows; row++) {
        if (!occupied.has(this.grid.key(col, row))) free.push({ col, row });
      }
    }
    if (free.length === 0) return;
    this.food = free[Math.floor(Math.random() * free.length)];
  }

  private placeBonusFood(): void {
    const free = this.freeCells();
    if (free.length === 0) return;
    const cell = free[Math.floor(Math.random() * free.length)];
    this.bonusFood = { cell, ttl: 6.5, maxTtl: 6.5 };
  }
}
