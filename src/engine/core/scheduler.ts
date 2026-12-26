interface ScheduledTask {
  remaining: number;
  interval: number | null;
  cancelled: boolean;
  fn: () => void;
}

/**
 * Simulation-time timers. Unlike setTimeout/setInterval, tasks only advance
 * while update() is called, so they pause with the game and die with the sim.
 */
export class Scheduler {
  private tasks: ScheduledTask[] = [];

  /** Run `fn` once after `delaySeconds`. Returns a cancel handle. */
  schedule(delaySeconds: number, fn: () => void): () => void {
    const task: ScheduledTask = { remaining: delaySeconds, interval: null, cancelled: false, fn };
    this.tasks.push(task);
    return () => {
      task.cancelled = true;
    };
  }

  /** Run `fn` repeatedly every `intervalSeconds`. Returns a cancel handle. */
  every(intervalSeconds: number, fn: () => void, fireImmediately = false): () => void {
    const safeInterval = Math.max(0.0001, intervalSeconds);
    const task: ScheduledTask = {
      remaining: fireImmediately ? 0 : safeInterval,
      interval: safeInterval,
      cancelled: false,
      fn
    };
    this.tasks.push(task);
    return () => {
      task.cancelled = true;
    };
  }

  get pending(): number {
    return this.tasks.filter(t => !t.cancelled).length;
  }

  update(dt: number): void {
    const due: ScheduledTask[] = [];
    const next: ScheduledTask[] = [];

    for (const task of this.tasks) {
      if (task.cancelled) continue;
      task.remaining -= dt;
      if (task.remaining <= 0) {
        due.push(task);
        if (task.interval !== null) {
          task.remaining += task.interval;
          next.push(task);
        }
      } else {
        next.push(task);
      }
    }

    this.tasks = next;
    for (const task of due) {
      if (!task.cancelled) task.fn();
    }
  }

  clear(): void {
    this.tasks.forEach(t => {
      t.cancelled = true;
    });
    this.tasks = [];
  }
}
