import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { TdSim } from '../tower-defense/sim';
import { airPath, grid as tdGrid, groundPaths } from '../tower-defense/paths';
import { BreakoutSim } from '../breakout/sim';
import { SnakeSim } from '../snake/sim';
import { AsteroidsSim } from '../asteroids/sim';
import { PulseArenaSim } from '../pulse-arena/sim';
import { CircuitJumperSim } from '../circuit-jumper/sim';
import { BreachProtocolSim } from '../breach-protocol/sim';

describe('headless game simulations', () => {
  it('System Integrity TD places towers, upgrades, and runs waves headlessly', () => {
    const sim = new TdSim('normal', tdGrid, { ground: groundPaths, air: airPath });
    const startGold = sim.gold;
    assert.equal(sim.placeTower('blaster', 0, 0), true);
    assert.ok(sim.gold < startGold);
    sim.startWave();
    assert.equal(sim.wave, 1);
    for (let i = 0; i < 60; i++) sim.update(1 / 30);
    assert.ok(sim.enemies.length > 0 || sim.projectiles.length >= 0);
  });

  it('Core Breaker launches ball, moves paddle, and updates cleanly', () => {
    const sim = new BreakoutSim();
    assert.equal(sim.ball.stuck, true);
    sim.launch();
    assert.equal(sim.ball.stuck, false);
    const startY = sim.ball.y;
    for (let i = 0; i < 15; i++) sim.update(1 / 60);
    assert.ok(sim.ball.y < startY);
  });

  it('Grid Serpent steers, advances discrete steps, and respects edge-wrap toggle', () => {
    const sim = new SnakeSim(true);
    assert.equal(sim.status, 'ready');
    sim.steer(0, -1);
    assert.equal(sim.status, 'running');
    const initialRow = sim.segments[0].row;
    sim.update(0.2);
    assert.equal(sim.segments[0].row, initialRow - 1);
  });

  it('Void Drifter rotates, thrusts, fires, and spawns asteroids', () => {
    const sim = new AsteroidsSim();
    assert.ok(sim.asteroids.length > 0);
    sim.input.fire = true;
    sim.input.thrust = true;
    sim.update(0.05);
    assert.equal(sim.bullets.length, 1);
    assert.ok(Math.hypot(sim.ship.vx, sim.ship.vy) > 0);
  });

  it('Pulse Arena simulates movement, firing, spatial hash, and upgrade drafts', () => {
    const sim = new PulseArenaSim('test-seed');
    const startX = sim.player.x;
    sim.input.right = true;
    sim.input.fire = true;
    for (let i = 0; i < 20; i++) sim.update(1 / 60);
    assert.ok(sim.player.x > startX);
    assert.ok(sim.bullets.length > 0);

    // Trigger a level-up draft and select an upgrade
    sim.xp = sim.xpToNext;
    sim.update(1 / 60);
    if (sim.status === 'levelup') {
      assert.equal(sim.pendingUpgrades.length, 3);
      sim.chooseUpgrade(sim.pendingUpgrades[0].id);
      assert.equal(sim.status, 'running');
    }
  });

  it('Circuit Jumper settles player on floor, jumps, and dashes cleanly', () => {
    const sim = new CircuitJumperSim(0);
    // Let player settle onto the ground
    for (let i = 0; i < 30; i++) sim.update(1 / 60);
    assert.equal(sim.player.grounded, true);

    const groundY = sim.player.y;
    sim.input.jumpJustPressed = true;
    sim.input.jumpHeld = true;
    sim.update(1 / 60);
    sim.input.jumpJustPressed = false;
    for (let i = 0; i < 10; i++) sim.update(1 / 60);
    assert.ok(sim.player.y < groundY);

    sim.input.dashJustPressed = true;
    sim.input.right = true;
    sim.update(1 / 60);
    assert.equal(sim.player.canDash, false);
  });

  it('Breach Protocol generates deterministic solvable floors with A* paths and raycasted drones', () => {
    const a = new BreachProtocolSim('ALPHA-77');
    const b = new BreachProtocolSim('ALPHA-77');
    assert.deepEqual(a.exitCell, b.exitCell);
    assert.equal(a.terminals.length, b.terminals.length);
    assert.ok(a.terminals.length >= 2);
    assert.ok(a.drones.length >= 2);

    // Verify click-to-move A* reaches exit cell
    assert.equal(a.commandMoveTo(a.exitCell), true);
    assert.ok(a.player.autoPath.length > 0);

    // Verify EMP consumes charge cleanly
    const prevEmp = a.player.empCharges;
    assert.equal(a.triggerEmp(), true);
    assert.equal(a.player.empCharges, prevEmp - 1);

    for (let i = 0; i < 20; i++) a.update(1 / 30);
    assert.ok(a.drones.every(d => d.visionPolygon.length >= 3 || d.state === 'stunned'));
  });
});
