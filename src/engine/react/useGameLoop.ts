import { useEffect, useRef } from 'react';
import { GameLoop, GameLoopOptions, LoopStats, TickFn } from '../core/loop';

export interface UseGameLoopControl {
  hitstop: (seconds: number) => void;
  stepOnce: (dt?: number) => void;
  setTimeScale: (scale: number) => void;
  getStats: () => LoopStats;
}

/**
 * Drive a per-frame callback with the engine GameLoop while `active` is
 * true. The callback lives in a ref, so it always sees fresh props/state
 * without restarting the loop.
 *
 * Returns a stable control handle for hitstop, single-frame stepping,
 * timeScale adjustments, and reading live FPS telemetry.
 */
export function useGameLoop(active: boolean, tick: TickFn, options?: GameLoopOptions): UseGameLoopControl {
  const tickRef = useRef(tick);
  tickRef.current = tick;

  const onStatsRef = useRef(options?.onStats);
  onStatsRef.current = options?.onStats;

  const loopRef = useRef<GameLoop | null>(null);
  const timeScaleRef = useRef(options?.timeScale ?? 1);

  if (options?.timeScale !== undefined) {
    timeScaleRef.current = options.timeScale;
    if (loopRef.current) {
      loopRef.current.timeScale = options.timeScale;
    }
  }

  useEffect(() => {
    if (!active) {
      loopRef.current = null;
      return;
    }
    const loop = new GameLoop(dt => tickRef.current(dt), {
      maxDt: options?.maxDt ?? 0.15,
      fixedStep: options?.fixedStep,
      maxSubSteps: options?.maxSubSteps,
      timeScale: timeScaleRef.current,
      onStats: stats => onStatsRef.current?.(stats)
    });
    loopRef.current = loop;
    loop.start();
    return () => {
      loop.stop();
      if (loopRef.current === loop) loopRef.current = null;
    };
  }, [active, options?.maxDt, options?.fixedStep, options?.maxSubSteps]);

  const controlRef = useRef<UseGameLoopControl>({
    hitstop: seconds => loopRef.current?.hitstop(seconds),
    stepOnce: dt => {
      if (loopRef.current) {
        loopRef.current.stepOnce(dt);
      } else {
        tickRef.current(dt ?? 1 / 60);
      }
    },
    setTimeScale: scale => {
      timeScaleRef.current = scale;
      if (loopRef.current) loopRef.current.timeScale = scale;
    },
    getStats: () =>
      loopRef.current?.stats ?? {
        fps: 0,
        frameMs: 0,
        elapsed: 0,
        timeScale: timeScaleRef.current,
        paused: !active
      }
  });

  return controlRef.current;
}
