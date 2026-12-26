import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  aabbOverlap,
  aabbResolve,
  circleOverlap,
  circleVsRect,
  pointInCircle,
  pointInRect,
  segmentVsRect,
  SpatialHash
} from '../index';

describe('physics & collision primitives', () => {
  it('detects and resolves AABB overlaps with minimum translation vector', () => {
    const a = { x: 8, y: 0, w: 10, h: 10 };
    const b = { x: 15, y: 0, w: 10, h: 10 };
    assert.equal(aabbOverlap(a, b), true);

    const hit = aabbResolve(a, b);
    assert.ok(hit);
    assert.equal(hit.mtv.x, -3);
    assert.equal(hit.mtv.y, 0);
    assert.equal(hit.normal.x, -1);
    assert.equal(aabbResolve({ x: 0, y: 0, w: 5, h: 5 }, { x: 20, y: 0, w: 5, h: 5 }), null);
  });

  it('handles circle-vs-rect, point containment, and segment raycasts', () => {
    assert.equal(pointInRect(5, 5, { x: 0, y: 0, w: 10, h: 10 }), true);
    assert.equal(pointInCircle(3, 4, { x: 0, y: 0, r: 5 }), true);
    assert.equal(circleOverlap({ x: 0, y: 0, r: 5 }, { x: 8, y: 0, r: 5 }), true);

    const hit = circleVsRect({ x: 12, y: 5, r: 4 }, { x: 0, y: 0, w: 10, h: 10 });
    assert.ok(hit);
    assert.equal(hit.depth, 2);
    assert.equal(hit.normal.x, 1);

    const ray = segmentVsRect({ x: 0, y: 5 }, { x: 20, y: 5 }, { x: 10, y: 0, w: 5, h: 10 });
    assert.ok(ray);
    assert.ok(Math.abs(ray.t - 0.5) < 1e-6);
    assert.deepEqual(ray.point, { x: 10, y: 5 });
    assert.deepEqual(ray.normal, { x: -1, y: 0 });
  });

  it('queries nearby items cleanly via SpatialHash', () => {
    const hash = new SpatialHash<string>(50);
    hash.insertCircle('near', 25, 25, 10);
    hash.insertCircle('far', 400, 400, 10);

    const res = hash.queryRadius(20, 20, 15);
    assert.deepEqual(res, ['near']);
    hash.clear();
    assert.deepEqual(hash.queryRadius(20, 20, 15), []);
  });
});
