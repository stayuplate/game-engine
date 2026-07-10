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

  off<K extends keyof TEvents>(event: K, fn: Listener<TEvents[K]>): void {
    this.listeners.get(event)?.delete(fn as Listener<never>);
  }

  emit<K extends keyof TEvents>(event: K, payload: TEvents[K]): void {
    this.listeners.get(event)?.forEach(fn => (fn as Listener<TEvents[K]>)(payload));
  }

  clear(): void {
    this.listeners.clear();
  }
}
