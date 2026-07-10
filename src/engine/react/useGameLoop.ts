import { useEffect, useRef } from 'react';
import { GameLoop, TickFn } from '../core/loop';

/**
 * Drive a per-frame callback with the engine GameLoop while `active` is
 * true. The callback lives in a ref, so it always sees fresh props/state
 * without restarting the loop.
 */
export function useGameLoop(active: boolean, tick: TickFn): void {
  const tickRef = useRef(tick);
  tickRef.current = tick;

  useEffect(() => {
    if (!active) return;
    const loop = new GameLoop(dt => tickRef.current(dt));
    loop.start();
    return () => loop.stop();
  }, [active]);
}
