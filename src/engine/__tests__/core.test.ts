import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { Easing, EventEmitter, ObjectPool, Scheduler, StateMachine, TweenManager } from '../index';

describe('EventEmitter', () => {
  it('supports on, once, off, and listenerCount', () => {
    const bus = new EventEmitter<{ ping: number }>();
    const seen: number[] = [];
    const unsub = bus.on('ping', n => seen.push(n));
    bus.once('ping', n => seen.push(n * 10));

    assert.equal(bus.listenerCount('ping'), 2);
    bus.emit('ping', 3);
    bus.emit('ping', 4);
    assert.deepEqual(seen, [3, 30, 4]);
    assert.equal(bus.listenerCount('ping'), 1);

    unsub();
    bus.emit('ping', 5);
    assert.deepEqual(seen, [3, 30, 4]);
  });
});

describe('Scheduler', () => {
  it('runs one-shot, repeating, and cancellable tasks in sim time', () => {
    const sched = new Scheduler();
    let onceCount = 0;
    let everyCount = 0;

    sched.schedule(0.5, () => onceCount++);
    const cancelRepeat = sched.every(0.25, () => everyCount++);

    sched.update(0.3);
    assert.equal(onceCount, 0);
    assert.equal(everyCount, 1);

    sched.update(0.25);
    assert.equal(onceCount, 1);
    assert.equal(everyCount, 2);

    cancelRepeat();
    sched.update(1.0);
    assert.equal(everyCount, 2);
    assert.equal(sched.pending, 0);
  });
});

describe('ObjectPool', () => {
  it('reuses released objects and filters active items', () => {
    let created = 0;
    const pool = new ObjectPool(
      () => ({ id: ++created, alive: true }),
      item => {
        item.alive = true;
      },
      2
    );
    assert.equal(created, 2);

    const a = pool.acquire();
    const b = pool.acquire();
    assert.equal(pool.activeCount, 2);

    a.alive = false;
    pool.forEachActive(item => item.alive);
    assert.equal(pool.activeCount, 1);
    assert.equal(pool.freeCount, 1);

    const c = pool.acquire();
    assert.equal(c, a);
    assert.equal(created, 2);
    pool.release(b);
    pool.releaseAll();
    assert.equal(pool.activeCount, 0);
  });
});

describe('StateMachine', () => {
  it('runs enter, update, and exit lifecycle transitions', () => {
    const log: string[] = [];
    const fsm = new StateMachine<'idle' | 'run', { ticks: number }>(
      'idle',
      {
        idle: {
          onEnter: () => log.push('enter:idle'),
          onExit: (_, next) => log.push(`exit:idle->${next}`)
        },
        run: {
          onEnter: () => log.push('enter:run'),
          onUpdate: ctx => {
            ctx.ticks++;
          }
        }
      },
      { ticks: 0 }
    );

    assert.ok(fsm.is('idle'));
    fsm.transition('run');
    fsm.update(0.1);
    fsm.update(0.2);
    assert.ok(fsm.is('run'));
    assert.ok(Math.abs(fsm.timeInState - 0.3) < 1e-6);
    assert.deepEqual(log, ['enter:idle', 'exit:idle->run', 'enter:run']);
  });
});

describe('TweenManager', () => {
  it('interpolates values with easing and fires onComplete', () => {
    const tweens = new TweenManager();
    let val = 0;
    let done = false;
    tweens.add({
      from: 0,
      to: 100,
      duration: 1,
      ease: Easing.easeOutQuad,
      onUpdate: v => {
        val = v;
      },
      onComplete: () => {
        done = true;
      }
    });

    tweens.update(0.5);
    assert.equal(val, 75);
    assert.equal(done, false);

    tweens.update(0.5);
    assert.equal(val, 100);
    assert.equal(done, true);
    assert.equal(tweens.activeCount, 0);
  });
});
