/**
 * Reusable object pool for high-churn entities (bullets, particles, damage
 * popups) to minimize GC spikes during intense action scenes.
 */
export class ObjectPool<T> {
  private free: T[] = [];
  private activeSet = new Set<T>();

  constructor(
    private factory: () => T,
    private reset?: (item: T) => void,
    initialSize = 0
  ) {
    for (let i = 0; i < initialSize; i++) {
      this.free.push(this.factory());
    }
  }

  /** Acquire an instance from the pool (or allocate one if empty). */
  acquire(): T {
    const item = this.free.pop() ?? this.factory();
    if (this.reset) this.reset(item);
    this.activeSet.add(item);
    return item;
  }

  /** Return an active instance back to the pool. */
  release(item: T): void {
    if (!this.activeSet.delete(item)) return;
    this.free.push(item);
  }

  /** Release all currently active instances back to the pool. */
  releaseAll(): void {
    this.activeSet.forEach(item => this.free.push(item));
    this.activeSet.clear();
  }

  /** Iterate over active instances; return `false` from callback to release it. */
  forEachActive(fn: (item: T) => boolean | void): void {
    for (const item of [...this.activeSet]) {
      const keep = fn(item);
      if (keep === false) {
        this.release(item);
      }
    }
  }

  get activeCount(): number {
    return this.activeSet.size;
  }

  get freeCount(): number {
    return this.free.length;
  }

  get active(): IterableIterator<T> {
    return this.activeSet.values();
  }
}
