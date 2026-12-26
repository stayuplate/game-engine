import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  add,
  angleOf,
  clamp,
  damp,
  dot,
  fromAngle,
  hashSeed,
  len,
  lerp,
  lerpAngle,
  normalize,
  remap,
  rotate,
  scale,
  SeededRng,
  sub,
  vec,
  wrap
} from '../index';

describe('math utilities', () => {
  it('performs Vec2 operations accurately', () => {
    const a = vec(3, 4);
    const b = vec(1, -2);
    assert.deepEqual(add(a, b), { x: 4, y: 2 });
    assert.deepEqual(sub(a, b), { x: 2, y: 6 });
    assert.deepEqual(scale(a, 2), { x: 6, y: 8 });
    assert.equal(dot(a, b), -5);
    assert.equal(len(a), 5);

    const n = normalize(a);
    assert.ok(Math.abs(n.x - 0.6) < 1e-6);
    assert.ok(Math.abs(n.y - 0.8) < 1e-6);
    assert.deepEqual(normalize(vec(0, 0)), { x: 0, y: 0 });
  });

  it('handles angles, rotation, damping, remap, and wrap', () => {
    const v = fromAngle(Math.PI / 2, 10);
    assert.ok(Math.abs(v.x) < 1e-6);
    assert.ok(Math.abs(v.y - 10) < 1e-6);
    assert.ok(Math.abs(angleOf(v) - Math.PI / 2) < 1e-6);

    const rot = rotate(vec(1, 0), Math.PI / 2);
    assert.ok(Math.abs(rot.x) < 1e-6);
    assert.ok(Math.abs(rot.y - 1) < 1e-6);

    // Shortest arc across -PI / +PI boundary
    const mid = lerpAngle(Math.PI - 0.1, -Math.PI + 0.1, 0.5);
    assert.ok(Math.abs(Math.abs(mid) - Math.PI) < 1e-6);

    assert.equal(clamp(15, 0, 10), 10);
    assert.equal(lerp(0, 100, 0.25), 25);
    assert.equal(remap(5, 0, 10, 100, 200), 150);
    assert.equal(wrap(-1, 0, 10), 9);
    assert.ok(damp(0, 100, 5, 0.1) > 30 && damp(0, 100, 5, 0.1) < 50);
  });
});

describe('SeededRng', () => {
  it('produces identical deterministic sequences for identical seeds', () => {
    const a = new SeededRng('SEC-9001');
    const b = new SeededRng('SEC-9001');
    assert.equal(hashSeed('SEC-9001'), a.seed);

    for (let i = 0; i < 20; i++) {
      assert.equal(a.next(), b.next());
      assert.equal(a.int(1, 100), b.int(1, 100));
    }
    assert.deepEqual(a.shuffle([1, 2, 3, 4, 5]), b.shuffle([1, 2, 3, 4, 5]));
  });

  it('produces distinct sequences for different seeds and forks', () => {
    const a = new SeededRng(100);
    const b = new SeededRng(101);
    assert.notEqual(a.next(), b.next());
    const child = a.fork();
    assert.notEqual(child.next(), a.next());
  });
});
