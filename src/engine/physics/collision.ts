import { clamp, Vec2 } from '../math/math';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Circle {
  x: number;
  y: number;
  r: number;
}

export interface CollisionHit {
  /** Minimum translation vector to separate `a` from `b`. */
  mtv: Vec2;
  /** Unit normal pointing from `b` toward `a`. */
  normal: Vec2;
  /** Penetration depth. */
  depth: number;
}

export interface RayHit {
  t: number;
  point: Vec2;
  normal: Vec2;
}

export function pointInRect(px: number, py: number, r: Rect): boolean {
  return px >= r.x && px <= r.x + r.w && py >= r.y && py <= r.y + r.h;
}

export function pointInCircle(px: number, py: number, c: Circle): boolean {
  const dx = px - c.x;
  const dy = py - c.y;
  return dx * dx + dy * dy <= c.r * c.r;
}

export function aabbOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * Compute minimum translation vector separating rect `a` from static rect `b`.
 * Returns null if they do not overlap.
 */
export function aabbResolve(a: Rect, b: Rect): CollisionHit | null {
  const ax = a.x + a.w / 2;
  const ay = a.y + a.h / 2;
  const bx = b.x + b.w / 2;
  const by = b.y + b.h / 2;

  const dx = ax - bx;
  const dy = ay - by;
  const overlapX = a.w / 2 + b.w / 2 - Math.abs(dx);
  if (overlapX <= 0) return null;
  const overlapY = a.h / 2 + b.h / 2 - Math.abs(dy);
  if (overlapY <= 0) return null;

  if (overlapX < overlapY) {
    const sx = dx < 0 ? -1 : 1;
    return { mtv: { x: sx * overlapX, y: 0 }, normal: { x: sx, y: 0 }, depth: overlapX };
  }
  const sy = dy < 0 ? -1 : 1;
  return { mtv: { x: 0, y: sy * overlapY }, normal: { x: 0, y: sy }, depth: overlapY };
}

export function circleOverlap(a: Circle, b: Circle): boolean {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  const r = a.r + b.r;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Resolve circle `c` against axis-aligned rect `r`.
 * Returns MTV pushing the circle out of the rect, or null if separated.
 */
export function circleVsRect(c: Circle, r: Rect): CollisionHit | null {
  const closestX = clamp(c.x, r.x, r.x + r.w);
  const closestY = clamp(c.y, r.y, r.y + r.h);
  const dx = c.x - closestX;
  const dy = c.y - closestY;
  const distSq = dx * dx + dy * dy;

  if (distSq > c.r * c.r) return null;

  const dist = Math.sqrt(distSq);
  if (dist > 1e-6) {
    const depth = c.r - dist;
    const nx = dx / dist;
    const ny = dy / dist;
    return { mtv: { x: nx * depth, y: ny * depth }, normal: { x: nx, y: ny }, depth };
  }

  // Circle center is inside the rect — push out along closest edge.
  const left = c.x - r.x;
  const right = r.x + r.w - c.x;
  const top = c.y - r.y;
  const bottom = r.y + r.h - c.y;
  const minEdge = Math.min(left, right, top, bottom);
  const depth = c.r + minEdge;

  if (minEdge === left) return { mtv: { x: -depth, y: 0 }, normal: { x: -1, y: 0 }, depth };
  if (minEdge === right) return { mtv: { x: depth, y: 0 }, normal: { x: 1, y: 0 }, depth };
  if (minEdge === top) return { mtv: { x: 0, y: -depth }, normal: { x: 0, y: -1 }, depth };
  return { mtv: { x: 0, y: depth }, normal: { x: 0, y: 1 }, depth };
}

/**
 * Segment / raycast against an AABB (slab method).
 * Returns the nearest intersection along [0, 1], or null if missed.
 */
export function segmentVsRect(origin: Vec2, end: Vec2, rect: Rect): RayHit | null {
  const dx = end.x - origin.x;
  const dy = end.y - origin.y;

  let tmin = 0;
  let tmax = 1;
  let nx = 0;
  let ny = 0;

  if (Math.abs(dx) < 1e-8) {
    if (origin.x < rect.x || origin.x > rect.x + rect.w) return null;
  } else {
    const inv = 1 / dx;
    let t1 = (rect.x - origin.x) * inv;
    let t2 = (rect.x + rect.w - origin.x) * inv;
    let sign = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = sign;
      ny = 0;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  if (Math.abs(dy) < 1e-8) {
    if (origin.y < rect.y || origin.y > rect.y + rect.h) return null;
  } else {
    const inv = 1 / dy;
    let t1 = (rect.y - origin.y) * inv;
    let t2 = (rect.y + rect.h - origin.y) * inv;
    let sign = -1;
    if (t1 > t2) {
      [t1, t2] = [t2, t1];
      sign = 1;
    }
    if (t1 > tmin) {
      tmin = t1;
      nx = 0;
      ny = sign;
    }
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }

  return {
    t: tmin,
    point: { x: origin.x + dx * tmin, y: origin.y + dy * tmin },
    normal: { x: nx, y: ny }
  };
}

/**
 * Broad-phase spatial hash grid for fast O(1) neighborhood queries across
 * hundreds of bullets, enemies, and pickups.
 */
export class SpatialHash<T> {
  private cells = new Map<string, T[]>();

  constructor(public readonly cellSize = 64) {}

  clear(): void {
    this.cells.clear();
  }

  /** Insert an item occupying an axis-aligned bounding box. */
  insertRect(item: T, x: number, y: number, w: number, h: number): void {
    const minC = Math.floor(x / this.cellSize);
    const maxC = Math.floor((x + w) / this.cellSize);
    const minR = Math.floor(y / this.cellSize);
    const maxR = Math.floor((y + h) / this.cellSize);

    for (let c = minC; c <= maxC; c++) {
      for (let r = minR; r <= maxR; r++) {
        const key = `${c},${r}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  /** Insert an item centered at (x, y) with radius `r`. */
  insertCircle(item: T, x: number, y: number, r: number): void {
    this.insertRect(item, x - r, y - r, r * 2, r * 2);
  }

  /** Return all unique items whose cell buckets intersect the given rect. */
  queryRect(x: number, y: number, w: number, h: number): T[] {
    const minC = Math.floor(x / this.cellSize);
    const maxC = Math.floor((x + w) / this.cellSize);
    const minR = Math.floor(y / this.cellSize);
    const maxR = Math.floor((y + h) / this.cellSize);

    const seen = new Set<T>();
    for (let c = minC; c <= maxC; c++) {
      for (let r = minR; r <= maxR; r++) {
        const bucket = this.cells.get(`${c},${r}`);
        if (!bucket) continue;
        for (const item of bucket) seen.add(item);
      }
    }
    return [...seen];
  }

  /** Return all unique items in buckets overlapping the circle at (x, y, r). */
  queryRadius(x: number, y: number, r: number): T[] {
    return this.queryRect(x - r, y - r, r * 2, r * 2);
  }
}
