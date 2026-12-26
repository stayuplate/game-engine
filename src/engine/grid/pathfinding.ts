import { Vec2 } from '../math/math';
import { Cell, Grid } from './grid';

export interface PathOptions {
  /** Return true if a cell can be entered. */
  walkable: (col: number, row: number) => boolean;
  /** Optional traversal cost multiplier for a cell (defaults to 1). */
  cost?: (col: number, row: number) => number;
  /** Allow 8-way diagonal movement (preventing corner-cutting through walls). */
  diagonal?: boolean;
  /** Safety limit on expanded nodes. */
  maxIterations?: number;
}

/**
 * A* shortest-path search on a Grid.
 * Returns the sequence of cells from `start` to `goal` (inclusive),
 * or `null` if no path exists.
 */
export function findPath(grid: Grid, start: Cell, goal: Cell, opts: PathOptions): Cell[] | null {
  if (!grid.inBounds(start.col, start.row) || !grid.inBounds(goal.col, goal.row)) return null;
  if (!opts.walkable(goal.col, goal.row)) return null;
  if (start.col === goal.col && start.row === goal.row) return [start];

  const startKey = grid.key(start.col, start.row);
  const goalKey = grid.key(goal.col, goal.row);
  const diagonal = opts.diagonal ?? false;
  const maxIter = opts.maxIterations ?? grid.cols * grid.rows * 4;

  const open: { cell: Cell; key: string; f: number }[] = [
    { cell: start, key: startKey, f: heuristic(start, goal, diagonal) }
  ];
  const openSet = new Set<string>([startKey]);
  const closed = new Set<string>();
  const cameFrom = new Map<string, Cell>();
  const gScore = new Map<string, number>([[startKey, 0]]);

  let iterations = 0;
  while (open.length > 0 && iterations++ < maxIter) {
    // Pop lowest f-score node.
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const current = open.splice(bestIdx, 1)[0];
    openSet.delete(current.key);

    if (current.key === goalKey) {
      return reconstructPath(grid, cameFrom, current.cell);
    }

    closed.add(current.key);
    const curG = gScore.get(current.key) ?? Infinity;

    for (const next of grid.neighbors(current.cell.col, current.cell.row, diagonal)) {
      const nextKey = grid.key(next.col, next.row);
      if (closed.has(nextKey)) continue;
      if (!opts.walkable(next.col, next.row)) continue;

      const isDiag = next.col !== current.cell.col && next.row !== current.cell.row;
      if (isDiag) {
        // Prevent squeezing diagonally between two blocked corners.
        if (
          !opts.walkable(next.col, current.cell.row) ||
          !opts.walkable(current.cell.col, next.row)
        ) {
          continue;
        }
      }

      const stepCost = (isDiag ? Math.SQRT2 : 1) * (opts.cost ? opts.cost(next.col, next.row) : 1);
      const tentativeG = curG + stepCost;
      if (tentativeG < (gScore.get(nextKey) ?? Infinity)) {
        cameFrom.set(nextKey, current.cell);
        gScore.set(nextKey, tentativeG);
        const f = tentativeG + heuristic(next, goal, diagonal);
        if (!openSet.has(nextKey)) {
          open.push({ cell: next, key: nextKey, f });
          openSet.add(nextKey);
        } else {
          const existing = open.find(n => n.key === nextKey);
          if (existing) existing.f = f;
        }
      }
    }
  }

  return null;
}

/**
 * Breadth-first flood fill returning a distance map ("col,row" -> steps from origin).
 * Useful for reachability checks, movement ranges, and flow fields.
 */
export function floodFill(
  grid: Grid,
  origin: Cell,
  walkable: (col: number, row: number) => boolean,
  maxSteps = Infinity
): Map<string, number> {
  const distances = new Map<string, number>();
  if (!grid.inBounds(origin.col, origin.row)) return distances;

  const startKey = grid.key(origin.col, origin.row);
  distances.set(startKey, 0);
  const queue: { cell: Cell; dist: number }[] = [{ cell: origin, dist: 0 }];

  while (queue.length > 0) {
    const { cell, dist } = queue.shift()!;
    if (dist >= maxSteps) continue;

    for (const next of grid.neighbors(cell.col, cell.row, false)) {
      const k = grid.key(next.col, next.row);
      if (distances.has(k) || !walkable(next.col, next.row)) continue;
      distances.set(k, dist + 1);
      queue.push({ cell: next, dist: dist + 1 });
    }
  }

  return distances;
}

export interface GridRayHit {
  hit: boolean;
  cell: Cell | null;
  point: Vec2;
  distance: number;
}

/**
 * DDA grid raycast in pixel space (Amanatides & Woo).
 * Walks grid cells along a ray from `origin` toward `angle` up to `maxDist`
 * and stops at the first opaque/blocked cell.
 */
export function raycastGrid(
  grid: Grid,
  origin: Vec2,
  angle: number,
  maxDist: number,
  isBlocked: (col: number, row: number) => boolean
): GridRayHit {
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);
  const cs = grid.cellSize;

  let col = Math.floor(origin.x / cs);
  let row = Math.floor(origin.y / cs);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;

  const tDeltaX = dx !== 0 ? Math.abs(cs / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(cs / dy) : Infinity;

  const nextBoundaryX = dx > 0 ? (col + 1) * cs : col * cs;
  const nextBoundaryY = dy > 0 ? (row + 1) * cs : row * cs;

  let tMaxX = dx !== 0 ? Math.abs((nextBoundaryX - origin.x) / dx) : Infinity;
  let tMaxY = dy !== 0 ? Math.abs((nextBoundaryY - origin.y) / dy) : Infinity;

  let dist = 0;
  let guard = 0;
  while (dist <= maxDist && guard++ < 512) {
    if (!grid.inBounds(col, row) || isBlocked(col, row)) {
      return {
        hit: true,
        cell: { col, row },
        point: { x: origin.x + dx * dist, y: origin.y + dy * dist },
        distance: dist
      };
    }

    if (tMaxX < tMaxY) {
      dist = tMaxX;
      tMaxX += tDeltaX;
      col += stepX;
    } else {
      dist = tMaxY;
      tMaxY += tDeltaY;
      row += stepY;
    }
  }

  return {
    hit: false,
    cell: null,
    point: { x: origin.x + dx * maxDist, y: origin.y + dy * maxDist },
    distance: maxDist
  };
}

function heuristic(a: Cell, b: Cell, diagonal: boolean): number {
  const dx = Math.abs(a.col - b.col);
  const dy = Math.abs(a.row - b.row);
  if (!diagonal) return dx + dy;
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

function reconstructPath(grid: Grid, cameFrom: Map<string, Cell>, current: Cell): Cell[] {
  const path: Cell[] = [current];
  let cur = current;
  while (true) {
    const prev = cameFrom.get(grid.key(cur.col, cur.row));
    if (!prev) break;
    path.unshift(prev);
    cur = prev;
  }
  return path;
}
