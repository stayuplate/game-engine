export type KeyHandler = (event: KeyboardEvent) => void;

/**
 * Bind keys to handlers. Keys are matched against event.key
 * case-insensitively ("Escape", "1", "q", ...). Returns an unbind
 * function, ready for use as a React effect cleanup.
 */
export function bindKeys(bindings: Record<string, KeyHandler>): () => void {
  const normalized = new Map<string, KeyHandler>();
  Object.entries(bindings).forEach(([key, fn]) => normalized.set(key.toLowerCase(), fn));

  const onKeyDown = (event: KeyboardEvent) => {
    const handler = normalized.get(event.key.toLowerCase());
    if (handler) handler(event);
  };

  window.addEventListener('keydown', onKeyDown);
  return () => window.removeEventListener('keydown', onKeyDown);
}
