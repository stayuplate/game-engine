let counter = 0;

/** Unique entity id with an optional readable prefix, e.g. uid('tower'). */
export function uid(prefix = 'id'): string {
  counter++;
  return `${prefix}_${counter.toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
