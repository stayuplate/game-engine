import { Vec2 } from '../math/math';
import { Cell, Grid } from './grid';

/**
 * A path across a grid defined by axis-aligned waypoints. Waypoints may lie
 * outside the grid (spawn/exit points); the constructor expands them into a
 * contiguous list of cells, one step at a time.
 */
export class GridPath {
  readonly cells: Cell[];

  constructor(
    waypoints: Cell[],
    private grid: Grid
  ) {
    this.cells = expandWaypoints(waypoints);
  }

  /** Progress runs from 0 (first cell) to length - 1 (last cell). */
  get length(): number {
    return this.cells.length;
  }

  /** Interpolated pixel position for a progress value along the path. */
  positionAlong(progress: number): Vec2 {
    const idx = Math.floor(progress);
    const frac = progress - idx;
    const a = this.cells[clampIndex(idx, this.cells.length)];
    const b = this.cells[clampIndex(idx + 1, this.cells.length)];
    return {
      x: (a.col + (b.col - a.col) * frac + 0.5) * this.grid.cellSize,
      y: (a.row + (b.row - a.row) * frac + 0.5) * this.grid.cellSize
    };
  }

  /** Set of "col,row" keys for the path cells that lie inside the grid. */
  tileSet(): Set<string> {
    const set = new Set<string>();
    this.cells
      .filter(c => this.grid.inBounds(c.col, c.row))
      .forEach(c => set.add(this.grid.key(c.col, c.row)));
    return set;
  }
}

function clampIndex(i: number, length: number): number {
  return Math.min(Math.max(i, 0), length - 1);
}

function expandWaypoints(waypoints: Cell[]): Cell[] {
  const cells: Cell[] = [];
  for (let i = 0; i < waypoints.length - 1; i++) {
    const a = waypoints[i];
    const b = waypoints[i + 1];
    const dx = Math.sign(b.col - a.col);
    const dy = Math.sign(b.row - a.row);
    let c = a.col;
    let r = a.row;

    if (i === 0) {
      cells.push({ col: c, row: r });
    }

    let guard = 0;
    while ((c !== b.col || r !== b.row) && guard < 1000) {
      c += dx;
      r += dy;
      cells.push({ col: c, row: r });
      guard++;
    }
  }
  return cells;
}
