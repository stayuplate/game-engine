/**
 * Tracks held, just-pressed, and just-released keyboard state.
 * Call `endFrame()` once per tick to clear per-frame edge states.
 * Automatically clears state on window blur so alt-tab never leaves stuck keys.
 */
export class KeyTracker {
  private down = new Set<string>();
  private pressed = new Set<string>();
  private released = new Set<string>();
  private preventKeys: Set<string>;

  /** Pass keys (e.g. [' ', 'arrowup']) whose default browser action (scrolling) should be suppressed. */
  constructor(preventDefaultKeys: string[] = []) {
    this.preventKeys = new Set(preventDefaultKeys.map(k => k.toLowerCase()));
  }

  private onDown = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (this.preventKeys.has(key)) event.preventDefault();
    if (!this.down.has(key)) {
      this.pressed.add(key);
    }
    this.down.add(key);
  };

  private onUp = (event: KeyboardEvent) => {
    const key = event.key.toLowerCase();
    if (this.down.delete(key)) {
      this.released.add(key);
    }
  };

  private onBlur = () => {
    this.down.clear();
    this.pressed.clear();
    this.released.clear();
  };

  /** Start listening. Returns a detach function for effect cleanup. */
  attach(): () => void {
    window.addEventListener('keydown', this.onDown);
    window.addEventListener('keyup', this.onUp);
    window.addEventListener('blur', this.onBlur);
    return () => this.detach();
  }

  detach(): void {
    window.removeEventListener('keydown', this.onDown);
    window.removeEventListener('keyup', this.onUp);
    window.removeEventListener('blur', this.onBlur);
    this.onBlur();
  }

  /** Clear per-frame edge triggers (justPressed / justReleased). */
  endFrame(): void {
    this.pressed.clear();
    this.released.clear();
  }

  isDown(key: string): boolean {
    return this.down.has(key.toLowerCase());
  }

  justPressed(key: string): boolean {
    return this.pressed.has(key.toLowerCase());
  }

  justReleased(key: string): boolean {
    return this.released.has(key.toLowerCase());
  }

  /** True if any of the given keys is currently held. */
  any(...keys: string[]): boolean {
    return keys.some(k => this.isDown(k));
  }

  /** True if any of the given keys was pressed this frame. */
  anyJustPressed(...keys: string[]): boolean {
    return keys.some(k => this.justPressed(k));
  }
}
