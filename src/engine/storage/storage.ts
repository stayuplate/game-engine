/**
 * JSON wrapper around localStorage that never throws — private browsing
 * modes and corrupt entries fall back to the provided default.
 */
export class JsonStore<T> {
  constructor(private storageKey: string) {}

  read(fallback: T): T {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) return JSON.parse(raw) as T;
    } catch {
      // Storage unavailable or corrupt entry — use the fallback.
    }
    return fallback;
  }

  write(value: T): void {
    try {
      localStorage.setItem(this.storageKey, JSON.stringify(value));
    } catch {
      // Storage unavailable (quota, private mode) — silently skip.
    }
  }
}
