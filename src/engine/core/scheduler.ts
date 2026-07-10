interface ScheduledTask {
  remaining: number;
  fn: () => void;
}

/**
 * Simulation-time timers. Unlike setTimeout, tasks only advance while
 * update() is called, so they pause with the game and die with the sim.
 */
export class Scheduler {
  private tasks: ScheduledTask[] = [];

  schedule(delaySeconds: number, fn: () => void): void {
    this.tasks.push({ remaining: delaySeconds, fn });
  }

  update(dt: number): void {
    const due: ScheduledTask[] = [];
    this.tasks = this.tasks.filter(task => {
      task.remaining -= dt;
      if (task.remaining <= 0) {
        due.push(task);
        return false;
      }
      return true;
    });
    due.forEach(task => task.fn());
  }

  clear(): void {
    this.tasks = [];
  }
}
