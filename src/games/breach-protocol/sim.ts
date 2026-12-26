import {
  Cell,
  distance,
  EventEmitter,
  findPath,
  FloatingTextSystem,
  floodFill,
  Grid,
  lerpAngle,
  ParticleSystem,
  raycastGrid,
  SeededRng,
  uid
} from '../../engine';

export type BreachSound = 'step' | 'hack' | 'emp' | 'alert' | 'exit' | 'caught' | 'pickup';

export type BreachEvents = {
  sound: BreachSound;
  shake: number;
  flash: string;
};

export interface SecurityDrone {
  id: string;
  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  speed: number;
  visionRange: number;
  visionHalfFov: number;
  state: 'patrol' | 'alert' | 'stunned';
  stunTimer: number;
  alertTimer: number;
  patrolPoints: Cell[];
  patrolIdx: number;
  path: Cell[];
  repathTimer: number;
  /** Precomputed vision cone polygon points in pixel space for rendering. */
  visionPolygon: { x: number; y: number }[];
}

export interface DataTerminal {
  id: string;
  cell: Cell;
  hacked: boolean;
}

export const BREACH_STORAGE_KEY = 'engine-breach-protocol-best-v1';

const COLS = 21;
const ROWS = 13;
const CELL_SIZE = 34;

/**
 * Breach Protocol: procedural stealth-tactical roguelike showcasing
 * SeededRng dungeon carving, floodFill connectivity verification,
 * A* findPath() navigation (both click-to-move & AI chasing),
 * and raycastGrid() real-time occluded vision cones.
 */
export class BreachProtocolSim {
  readonly events = new EventEmitter<BreachEvents>();
  readonly grid = new Grid(COLS, ROWS, CELL_SIZE);
  readonly particles = new ParticleSystem(320);
  readonly floatingText = new FloatingTextSystem();

  readonly baseSeed: string;
  floor = 1;
  score = 0;
  status: 'running' | 'caught' = 'running';

  walls: boolean[][] = [];
  terminals: DataTerminal[] = [];
  empPickups: Cell[] = [];
  exitCell: Cell = { col: COLS - 2, row: ROWS - 2 };

  player = {
    x: 0,
    y: 0,
    radius: 10,
    speed: 148,
    empCharges: 2,
    autoPath: [] as Cell[]
  };

  hoverCell: Cell | null = null;
  previewPath: Cell[] = [];
  drones: SecurityDrone[] = [];

  input = { up: false, down: false, left: false, right: false };

  constructor(seed?: string) {
    this.baseSeed = seed ?? `SEC-${Math.floor(1000 + Math.random() * 9000)}`;
    this.generateFloor(1);
  }

  get allHacked(): boolean {
    return this.terminals.every(t => t.hacked);
  }

  isWall(col: number, row: number): boolean {
    if (!this.grid.inBounds(col, row)) return true;
    return this.walls[row][col];
  }

  isWalkable = (col: number, row: number): boolean => !this.isWall(col, row);

  /** Update hovered tile and recompute live A* path preview. */
  setHoverCell(cell: Cell | null): void {
    this.hoverCell = cell;
    if (!cell || !this.isWalkable(cell.col, cell.row)) {
      this.previewPath = [];
      return;
    }
    const start = this.grid.fromPixel(this.player.x, this.player.y);
    this.previewPath = findPath(this.grid, start, cell, { walkable: this.isWalkable }) ?? [];
  }

  /** Click-to-move: compute A* path to `cell` and follow it. */
  commandMoveTo(cell: Cell): boolean {
    if (this.status !== 'running' || !this.isWalkable(cell.col, cell.row)) return false;
    const start = this.grid.fromPixel(this.player.x, this.player.y);
    const path = findPath(this.grid, start, cell, { walkable: this.isWalkable });
    if (!path || path.length <= 1) return false;
    this.player.autoPath = path.slice(1);
    return true;
  }

  /** Discharge EMP shockwave stunning nearby drones. */
  triggerEmp(): boolean {
    if (this.status !== 'running' || this.player.empCharges <= 0) return false;
    this.player.empCharges--;
    const radius = CELL_SIZE * 4.2;

    this.particles.ring(this.player.x, this.player.y, '#4fc3f7', 8, radius, 0.38);
    this.particles.burst({
      x: this.player.x,
      y: this.player.y,
      count: 24,
      color: ['#4fc3f7', '#5fe3a6'],
      speedMin: 60,
      speedMax: 180,
      shape: 'spark'
    });
    this.events.emit('sound', 'emp');
    this.events.emit('shake', 7);

    let stunned = 0;
    for (const d of this.drones) {
      if (distance(this.player.x, this.player.y, d.x, d.y) <= radius) {
        d.state = 'stunned';
        d.stunTimer = 4.2;
        d.path = [];
        stunned++;
        this.floatingText.spawn({ x: d.x, y: d.y - 14, text: 'STUNNED', color: '#4fc3f7', size: 10 });
      }
    }
    if (stunned > 0) {
      this.score += stunned * 35;
    }
    return true;
  }

  generateFloor(floorNum: number): void {
    this.floor = floorNum;
    const rng = new SeededRng(`${this.baseSeed}-F${floorNum}`);

    // Start with all walls, then carve connected rooms & corridors
    this.walls = Array.from({ length: ROWS }, () => Array.from({ length: COLS }, () => true));

    const rooms: { x: number; y: number; w: number; h: number; cx: number; cy: number }[] = [];
    const targetRooms = 6;

    for (let attempt = 0; attempt < 40 && rooms.length < targetRooms; attempt++) {
      const w = rng.int(3, 5);
      const h = rng.int(3, 4);
      const x = rng.int(1, COLS - w - 1);
      const y = rng.int(1, ROWS - h - 1);

      const overlaps = rooms.some(
        r => x <= r.x + r.w && x + w >= r.x && y <= r.y + r.h && y + h >= r.y
      );
      if (overlaps) continue;

      for (let ry = y; ry < y + h; ry++) {
        for (let rx = x; rx < x + w; rx++) {
          this.walls[ry][rx] = false;
        }
      }
      rooms.push({ x, y, w, h, cx: Math.floor(x + w / 2), cy: Math.floor(y + h / 2) });
    }

    // Fallback guaranteed open rooms if RNG was crowded
    if (rooms.length < 3) {
      const defaults = [
        { x: 1, y: 1, w: 4, h: 4 },
        { x: 8, y: 4, w: 5, h: 5 },
        { x: 15, y: 8, w: 4, h: 4 }
      ];
      defaults.forEach(d => {
        for (let ry = d.y; ry < d.y + d.h; ry++) {
          for (let rx = d.x; rx < d.x + d.w; rx++) this.walls[ry][rx] = false;
        }
        rooms.push({ ...d, cx: Math.floor(d.x + d.w / 2), cy: Math.floor(d.y + d.h / 2) });
      });
    }

    // Connect each room sequentially + one loop corridor for stealth flanking
    for (let i = 1; i < rooms.length; i++) {
      this.carveCorridor(rooms[i - 1], rooms[i], rng);
    }
    if (rooms.length >= 3) {
      this.carveCorridor(rooms[0], rooms[rooms.length - 1], rng);
    }

    // Spawn player in room 0
    const spawnCell: Cell = { col: rooms[0].cx, row: rooms[0].cy };
    const spawnPos = this.grid.center(spawnCell.col, spawnCell.row);
    this.player.x = spawnPos.x;
    this.player.y = spawnPos.y;
    this.player.autoPath = [];
    this.player.empCharges = Math.min(3, Math.max(2, this.player.empCharges + (floorNum > 1 ? 1 : 0)));

    // Use floodFill to measure exact walkable distance from spawn
    const distMap = floodFill(this.grid, spawnCell, this.isWalkable);
    const reachable: { cell: Cell; dist: number }[] = [];
    for (const [key, dist] of distMap) {
      const [c, r] = key.split(',').map(Number);
      reachable.push({ cell: { col: c, row: r }, dist });
    }
    reachable.sort((a, b) => b.dist - a.dist);

    // Place exit at the furthest reachable cell
    this.exitCell = reachable[0]?.cell ?? { col: rooms[rooms.length - 1].cx, row: rooms[rooms.length - 1].cy };

    // Place Data Terminals in spread-out reachable cells
    const terminalCount = Math.min(5, 2 + floorNum);
    const candidates = rng.shuffle(reachable.filter(item => item.dist >= 4));
    this.terminals = [];
    const usedKeys = new Set<string>([
      this.grid.key(spawnCell.col, spawnCell.row),
      this.grid.key(this.exitCell.col, this.exitCell.row)
    ]);

    for (const item of candidates) {
      if (this.terminals.length >= terminalCount) break;
      const k = this.grid.key(item.cell.col, item.cell.row);
      if (usedKeys.has(k)) continue;
      if (this.terminals.some(t => this.grid.manhattan(t.cell, item.cell) < 4)) continue;
      usedKeys.add(k);
      this.terminals.push({ id: uid('term'), cell: item.cell, hacked: false });
    }

    // Place 1-2 EMP pickup cells
    this.empPickups = [];
    for (const item of candidates) {
      if (this.empPickups.length >= 1) break;
      const k = this.grid.key(item.cell.col, item.cell.row);
      if (usedKeys.has(k)) continue;
      usedKeys.add(k);
      this.empPickups.push(item.cell);
    }

    // Spawn Security Drones with patrol routes in distant rooms
    const droneCount = Math.min(6, 2 + floorNum);
    this.drones = [];
    const farCells = reachable.filter(r => r.dist >= 6);

    for (let i = 0; i < droneCount; i++) {
      const pick = farCells.length > 0 ? rng.pick(farCells).cell : this.exitCell;
      const p2 = farCells.length > 0 ? rng.pick(farCells).cell : { col: rooms[rooms.length - 1].cx, row: rooms[rooms.length - 1].cy };
      const pos = this.grid.center(pick.col, pick.row);

      this.drones.push({
        id: uid('drone'),
        x: pos.x,
        y: pos.y,
        angle: rng.range(0, Math.PI * 2),
        targetAngle: 0,
        speed: 62 + floorNum * 6,
        visionRange: CELL_SIZE * (3.8 + Math.min(1.4, floorNum * 0.2)),
        visionHalfFov: 0.48,
        state: 'patrol',
        stunTimer: 0,
        alertTimer: 0,
        patrolPoints: [pick, p2],
        patrolIdx: 1,
        path: [],
        repathTimer: 0,
        visionPolygon: []
      });
    }

    this.drones.forEach(d => this.updateVisionCone(d));
    this.previewPath = [];
  }

  private carveCorridor(a: { cx: number; cy: number }, b: { cx: number; cy: number }, rng: SeededRng): void {
    let x = a.cx;
    let y = a.cy;
    const horizFirst = rng.chance(0.5);

    if (horizFirst) {
      while (x !== b.cx) {
        this.walls[y][x] = false;
        x += Math.sign(b.cx - x);
      }
      while (y !== b.cy) {
        this.walls[y][x] = false;
        y += Math.sign(b.cy - y);
      }
    } else {
      while (y !== b.cy) {
        this.walls[y][x] = false;
        y += Math.sign(b.cy - y);
      }
      while (x !== b.cx) {
        this.walls[y][x] = false;
        x += Math.sign(b.cx - x);
      }
    }
    this.walls[b.cy][b.cx] = false;
  }

  update(dt: number): void {
    this.particles.update(dt);
    this.floatingText.update(dt);
    if (this.status !== 'running') return;

    this.updatePlayer(dt);
    this.checkObjectives();
    this.updateDrones(dt);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const mx = (this.input.right ? 1 : 0) - (this.input.left ? 1 : 0);
    const my = (this.input.down ? 1 : 0) - (this.input.up ? 1 : 0);

    let vx = 0;
    let vy = 0;

    if (mx !== 0 || my !== 0) {
      // Manual input cancels click-to-move path
      p.autoPath = [];
      const mag = Math.hypot(mx, my);
      vx = (mx / mag) * p.speed;
      vy = (my / mag) * p.speed;
    } else if (p.autoPath.length > 0) {
      const target = this.grid.center(p.autoPath[0].col, p.autoPath[0].row);
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= 4) {
        p.x = target.x;
        p.y = target.y;
        p.autoPath.shift();
      } else {
        vx = (dx / dist) * p.speed;
        vy = (dy / dist) * p.speed;
      }
    }

    // Slide against walls on X and Y independently
    const nextX = p.x + vx * dt;
    if (!this.collidesWall(nextX, p.y, p.radius)) p.x = nextX;
    const nextY = p.y + vy * dt;
    if (!this.collidesWall(p.x, nextY, p.radius)) p.y = nextY;
  }

  private collidesWall(x: number, y: number, r: number): boolean {
    const corners = [
      this.grid.fromPixel(x - r, y - r),
      this.grid.fromPixel(x + r, y - r),
      this.grid.fromPixel(x - r, y + r),
      this.grid.fromPixel(x + r, y + r)
    ];
    return corners.some(c => this.isWall(c.col, c.row));
  }

  private checkObjectives(): void {
    const p = this.player;

    // Hack Data Terminals
    for (const term of this.terminals) {
      if (term.hacked) continue;
      const tc = this.grid.center(term.cell.col, term.cell.row);
      if (distance(p.x, p.y, tc.x, tc.y) <= CELL_SIZE * 0.55) {
        term.hacked = true;
        this.score += 100 * this.floor;
        this.particles.burst({ x: tc.x, y: tc.y, count: 18, color: ['#5fe3a6', '#ffb454'], speedMin: 40, speedMax: 140, shape: 'spark' });
        this.floatingText.spawn({ x: tc.x, y: tc.y - 12, text: 'DECRYPTED', color: '#5fe3a6', size: 11 });
        this.events.emit('sound', 'hack');
      }
    }

    // Collect EMP cells
    this.empPickups = this.empPickups.filter(cell => {
      const pos = this.grid.center(cell.col, cell.row);
      if (distance(p.x, p.y, pos.x, pos.y) <= CELL_SIZE * 0.52) {
        p.empCharges = Math.min(3, p.empCharges + 1);
        this.particles.burst({ x: pos.x, y: pos.y, count: 12, color: '#4fc3f7', speedMin: 30, speedMax: 110 });
        this.floatingText.spawn({ x: pos.x, y: pos.y - 12, text: '+1 EMP', color: '#4fc3f7', size: 11 });
        this.events.emit('sound', 'pickup');
        return false;
      }
      return true;
    });

    // Extract to next floor
    if (this.allHacked) {
      const ex = this.grid.center(this.exitCell.col, this.exitCell.row);
      if (distance(p.x, p.y, ex.x, ex.y) <= CELL_SIZE * 0.52) {
        this.score += 250 * this.floor;
        this.events.emit('sound', 'exit');
        this.events.emit('flash', '#5fe3a6');
        this.generateFloor(this.floor + 1);
        this.floatingText.spawn({
          x: this.player.x,
          y: this.player.y - 18,
          text: `SECTOR FLOOR ${this.floor}`,
          color: '#5fe3a6',
          size: 13,
          duration: 1.1
        });
      }
    }
  }

  private updateDrones(dt: number): void {
    const p = this.player;

    for (const d of this.drones) {
      if (d.state === 'stunned') {
        d.stunTimer -= dt;
        d.visionPolygon = [];
        if (d.stunTimer <= 0) {
          d.state = 'patrol';
        }
        continue;
      }

      // Check real-time line-of-sight using raycastGrid
      const distToPlayer = distance(d.x, d.y, p.x, p.y);
      let seesPlayer = false;
      if (distToPlayer <= d.visionRange) {
        const angleToPlayer = Math.atan2(p.y - d.y, p.x - d.x);
        const angleDiff = Math.abs(Math.atan2(Math.sin(angleToPlayer - d.angle), Math.cos(angleToPlayer - d.angle)));
        if (angleDiff <= d.visionHalfFov) {
          const ray = raycastGrid(this.grid, { x: d.x, y: d.y }, angleToPlayer, distToPlayer, (c, r) => this.isWall(c, r));
          if (!ray.hit || ray.distance >= distToPlayer - 6) {
            seesPlayer = true;
          }
        }
      }

      if (seesPlayer) {
        if (d.state !== 'alert') {
          this.events.emit('sound', 'alert');
          this.floatingText.spawn({ x: d.x, y: d.y - 14, text: '!', color: '#ff5f5a', size: 15 });
        }
        d.state = 'alert';
        d.alertTimer = 4.5;
      } else if (d.state === 'alert') {
        d.alertTimer -= dt;
        if (d.alertTimer <= 0) {
          d.state = 'patrol';
          d.path = [];
        }
      }

      // Pathfind via A*
      d.repathTimer -= dt;
      if (d.repathTimer <= 0 || d.path.length === 0) {
        d.repathTimer = d.state === 'alert' ? 0.35 : 1.0;
        const start = this.grid.fromPixel(d.x, d.y);
        const goal =
          d.state === 'alert'
            ? this.grid.fromPixel(p.x, p.y)
            : d.patrolPoints[d.patrolIdx % d.patrolPoints.length];

        const found = findPath(this.grid, start, goal, { walkable: this.isWalkable });
        if (found && found.length > 1) {
          d.path = found.slice(1);
        } else if (d.state === 'patrol') {
          d.patrolIdx = (d.patrolIdx + 1) % d.patrolPoints.length;
        }
      }

      // Advance along A* path
      const moveSpeed = d.state === 'alert' ? d.speed * 1.48 : d.speed;
      if (d.path.length > 0) {
        const nextPos = this.grid.center(d.path[0].col, d.path[0].row);
        const dx = nextPos.x - d.x;
        const dy = nextPos.y - d.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 3) {
          d.x = nextPos.x;
          d.y = nextPos.y;
          d.path.shift();
          if (d.path.length === 0 && d.state === 'patrol') {
            d.patrolIdx = (d.patrolIdx + 1) % d.patrolPoints.length;
          }
        } else {
          d.targetAngle = Math.atan2(dy, dx);
          d.angle = lerpAngle(d.angle, d.targetAngle, Math.min(1, dt * 8));
          d.x += (dx / dist) * moveSpeed * dt;
          d.y += (dy / dist) * moveSpeed * dt;
        }
      }

      this.updateVisionCone(d);

      // Caught player check
      if (distance(d.x, d.y, p.x, p.y) <= 18) {
        this.status = 'caught';
        this.particles.burst({ x: p.x, y: p.y, count: 24, color: ['#ff5f5a', '#ffb454'], speedMin: 50, speedMax: 180 });
        this.events.emit('sound', 'caught');
        this.events.emit('shake', 12);
        this.events.emit('flash', '#ff5f5a');
        return;
      }
    }
  }

  private updateVisionCone(d: SecurityDrone): void {
    const rays = 15;
    const poly: { x: number; y: number }[] = [{ x: d.x, y: d.y }];
    for (let i = 0; i <= rays; i++) {
      const a = d.angle - d.visionHalfFov + (i / rays) * d.visionHalfFov * 2;
      const hit = raycastGrid(this.grid, { x: d.x, y: d.y }, a, d.visionRange, (c, r) => this.isWall(c, r));
      poly.push(hit.point);
    }
    d.visionPolygon = poly;
  }
}
