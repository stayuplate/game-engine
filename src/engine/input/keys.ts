/**
 * Tracks which keys are currently held down — for continuous controls
 * (thrust, steering) where bindKeys' one-shot events aren't enough.
 * Keys are matched case-insensitively against event.key.
 */
export class KeyTracker {
  private down = new Set<string>();
  private preventKeys: Set<string>;

  /** Pass keys (e.g. [' ', 'arrowup']) whose default browser action (scrolling) should be suppressed. */
  constructor(preventDefaultKeys: string[] = []) {
    this.preventKeys = new Set(preventDefaultKeys.map(k => k.toLowerCase()));
  }

  private onDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (this.preventKeys.has(key)) event.preventDefault();
    this.down.add(key);
  };

  private onUp = (event: KeyboardEvent) => {
    this.down.delete(event.key.toLowerCase());
  };

  /** Start listening. Returns a detach function for effect cleanup. */
  attach(): () => void {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    return () => this.detach();
  }

  detach(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    this.down.clear();
  }

  isDown(key: string): boolean {
    return this.down.has(key.toLowerCase());
  }

  /** True if any of the given keys is held. */
  any(...keys: string[]): boolean {
    return keys.some(k => this.isDown(k));
  }
}
