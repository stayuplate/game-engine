export type Listener<T> = (payload: T) => void;

/**
 * Minimal typed event emitter. TEvents maps event names to payload types:
 *
 *   type MyEvents = { score: number; death: { x: number; y: number } };
 *   const events = new EventEmitter<MyEvents>();
 */
export class EventEmitter<TEvents extends Record<string, unknown>> {
  private listeners = new Map<keyof TEvents, Set<Listener<never>>>();

  /** Subscribe. Returns an unsubscribe function. */
  on<K extends keyof TEvents>(event: K, fn: Listener<TEvents[K]>): () => void {
    let set = this.listeners.get(event);
    if (!set) {
      set = new Set();
      this.listeners.set(event, set);
    }
    set.add(fn as Listener<never>);
    return () => this.off(event, fn);
  }

  /** Subscribe for a single emission, then automatically unsubscribe. */
  once<K extends keyof TEvents>(event: K, fn: Listener<TEvents[K]>): () => void {
    const wrapper: Listener<TEvents[K]> = payload => {
      this.off(event, wrapper);
      fn(payload);
    };
    return this.on(event, wrapper);
  }

  off<K extends keyof TEvents>(event: K, fn: Listener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(fn as Listener<never>);
  }

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    const set = this.listeners.get(event);
    if (!set || set.size === 0) return;
    // Snapshot so listeners that unsubscribe during emit don't affect iteration.
    [...set].forEach(fn => (fn as Listener<TEvents[K]>)(payload));
  }

  listenerCount<K extends keyof TEvents>(event: K): number {
    return this.listeners.get(event)?.size ?? 0;
  }

  clear(): void {
    this.listeners.clear();
  }
}
