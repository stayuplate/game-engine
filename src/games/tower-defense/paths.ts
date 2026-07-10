import { Grid, GridPath } from '../../engine';
import { CELL_SIZE, COLS, FLYING_PATH, LANES, ROWS } from './config';
import { GroundLane } from './types';

export const grid = new Grid(COLS, ROWS, CELL_SIZE);

export const groundPaths: Record<GroundLane, GridPath> = {
  A: new GridPath(LANES.A, grid),
  B: new GridPath(LANES.B, grid)
};

export const airPath = new GridPath(FLYING_PATH, grid);

/** Cells occupied by ground lanes — towers cannot be built here. */
export const PATH_TILES = new Set<string>([...groundPaths.A.tileSet(), ...groundPaths.B.tileSet()]);
