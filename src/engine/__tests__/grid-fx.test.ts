import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Camera2D, findPath, FloatingTextSystem, floodFill, Grid, GridPath, ParticleSystem, raycastGrid } from '../index';

describe('Grid, A* findPath, floodFill & raycastGrid', () => {
  it('navigates around walls with A* and returns null when blocked', () => {
    const grid = new Grid(6, 5, 32);
    const walls = new Set(['2,0', '2,1', '2,2', '2,3']);
    const walkable = (c: number, r: number) => !walls.has(grid.key(c, r));

    const path = findPath(grid, { col: 0, row: 1 }, { col: 4, row: 1 }, { walkable });
    assert.ok(path);
    assert.deepEqual(path[0], { col: 0, row: 1 });
    assert.deepEqual(path[path.length - 1], { col: 4, row: 1 });
    assert.ok(path.some(cell => cell.col === 2 && cell.row === 4));

    // Completely seal the divider wall
    walls.add('2,4');
    assert.equal(findPath(grid, { col: 0, row: 1 }, { col: 4, row: 1 }, { walkable }), null);
  });

  it('computes BFS floodFill distances and DDA grid raycasts', () => {
    const grid = new Grid(6, 6, 32);
    const blocked = new Set(['3,2']);
    const dists = floodFill(grid, { col: 1, row: 2 }, (c, r) => !blocked.has(grid.key(c, r)), 3);
    assert.equal(dists.get('1,2'), 0);
    assert.equal(dists.get('2,2'), 1);
    assert.equal(dists.has('3,2'), false);

    // Raycast from (1,2) center directly right toward wall at (3,2)
    const origin = grid.center(1, 2);
    const hit = raycastGrid(grid, origin, 0, 300, (c, r) => blocked.has(grid.key(c, r)));
    assert.equal(hit.hit, true);
    assert.deepEqual(hit.cell, { col: 3, row: 2 });
    assert.ok(hit.distance > 40 && hit.distance < 60);

    // GridPath waypoint expansion
    const gp = new GridPath(
      [
        { col: 0, row: 0 },
        { col: 3, row: 0 }
      ],
      grid
    );
    assert.equal(gp.length, 4);
    assert.deepEqual(gp.positionAlong(0), grid.center(0, 0));
  });
});

describe('Camera2D, ParticleSystem & FloatingTextSystem', () => {
  it('converts world <-> screen coordinates and clamps to world bounds', () => {
    const cam = new Camera2D(400, 300);
    cam.setBounds({ x: 0, y: 0, w: 1000, h: 800 });
    cam.centerOn(0, 0);
    assert.equal(cam.x, 200);
    assert.equal(cam.y, 150);

    const screen = cam.worldToScreen(250, 200);
    assert.deepEqual(screen, { x: 250, y: 200 });
    assert.deepEqual(cam.screenToWorld(screen.x, screen.y), { x: 250, y: 200 });
    assert.equal(cam.isVisible(250, 200), true);
    assert.equal(cam.isVisible(950, 750), false);
  });

  it('emits and expires particles and floating text cleanly', () => {
    const ps = new ParticleSystem(50);
    ps.burst({ x: 10, y: 10, count: 15, lifeMin: 0.2, lifeMax: 0.2 });
    assert.equal(ps.count, 15);
    ps.update(0.1);
    assert.equal(ps.count, 15);
    ps.update(0.15);
    assert.equal(ps.count, 0);

    const ft = new FloatingTextSystem();
    ft.spawn({ x: 50, y: 50, text: '+10', duration: 0.5 });
    assert.equal(ft.count, 1);
    ft.update(0.25);
    assert.ok(ft.items[0].y < 50);
    ft.update(0.3);
    assert.equal(ft.count, 0);
  });
});
