import { Vec2 } from '../math/math';

export interface Cell {
  col: number;
  row: number;
}

/** Rectangular cell grid mapped onto pixel space. */
export class Grid {
  constructor(
    public readonly cols: number,
    public readonly rows: number,
    public readonly cellSize: number
  ) {}

  get pixelWidth(): number {
    return this.cols * this.cellSize;
  }

  get pixelHeight(): number {
    return this.rows * this.cellSize;
  }

  /** Pixel center of a cell. Cells outside the grid are allowed (spawn points). */
  center(col: number, row: number): Vec2 {
    return { x: (col + 0.5) * this.cellSize, y: (row + 0.5) * this.cellSize };
  }

  /** Top-left pixel coordinate of a cell. */
  origin(col: number, row: number): Vec2 {
    return { x: col * this.cellSize, y: row * this.cellSize };
  }

  /** Convert a pixel coordinate into a grid cell (may be out of bounds). */
  fromPixel(x: number, y: number): Cell {
    return {
      col: Math.floor(x / this.cellSize),
      row: Math.floor(y / this.cellSize)
    };
  }

  inBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  /** In-bounds orthogonal (or 8-way diagonal) neighboring cells. */
  neighbors(col: number, row: number, diagonal = false): Cell[] {
    const dirs: [number, number][] = [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1]
    ];
    if (diagonal) {
      dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
    }
    const result: Cell[] = [];
    for (const [dc, dr] of dirs) {
      const nc = col + dc;
      const nr = row + dr;
      if (this.inBounds(nc, nr)) result.push({ col: nc, row: nr });
    }
    return result;
  }

  manhattan(a: Cell, b: Cell): number {
    return Math.abs(a.col - b.col) + Math.abs(a.row - b.row);
  }

  forEach(fn: (col: number, row: number) => void): void {
    for (let row = 0; row < this.rows; row++) {
      for (let col = 0; col < this.cols; col++) {
        fn(col, row);
      }
    }
  }

  /** Stable string key for a cell, usable in Sets and Maps. */
  key(col: number, row: number): string {
    return `${col},${row}`;
  }
}
