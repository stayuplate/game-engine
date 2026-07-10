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

  inBounds(col: number, row: number): boolean {
    return col >= 0 && col < this.cols && row >= 0 && row < this.rows;
  }

  /** Stable string key for a cell, usable in Sets and Maps. */
  key(col: number, row: number): string {
    return `${col},${row}`;
  }
}
