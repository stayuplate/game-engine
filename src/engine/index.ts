// Engine barrel export — games import from here:
//   import { GameLoop, Grid, Camera2D, ParticleSystem, ... } from '../../engine';

export { GameLoop, type TickFn, type LoopStats, type GameLoopOptions } from './core/loop';
export { EventEmitter, type Listener } from './core/events';
export { Scheduler } from './core/scheduler';
export { uid } from './core/ids';
export { ObjectPool } from './core/pool';
export { StateMachine, type StateHandlers } from './core/fsm';
export { TweenManager, Easing, type EaseFn, type TweenOptions } from './core/tween';

export {
  vec,
  add,
  sub,
  scale,
  dot,
  len,
  normalize,
  angleOf,
  fromAngle,
  rotate,
  distance,
  clamp,
  lerp,
  lerpVec,
  lerpAngle,
  damp,
  remap,
  wrap,
  type Vec2
} from './math/math';
export { SeededRng, hashSeed } from './math/rng';

export {
  pointInRect,
  pointInCircle,
  aabbOverlap,
  aabbResolve,
  circleOverlap,
  circleVsRect,
  segmentVsRect,
  SpatialHash,
  type Rect,
  type Circle,
  type CollisionHit,
  type RayHit
} from './physics/collision';

export { Grid, type Cell } from './grid/grid';
export { GridPath } from './grid/path';
export { findPath, floodFill, raycastGrid, type PathOptions, type GridRayHit } from './grid/pathfinding';

export { CanvasRenderer, type StrokeFillOptions } from './render/canvas';
export { Camera2D } from './render/camera';

export { ParticleSystem, type Particle, type ParticleShape, type BurstOptions } from './fx/particles';
export { FloatingTextSystem, type FloatingTextItem, type FloatingTextOptions } from './fx/floatingText';

export { Synth, type ToneStep } from './audio/synth';

export { bindKeys, type KeyHandler } from './input/keyboard';
export { KeyTracker } from './input/keys';
export { PointerTracker } from './input/pointer';

export { JsonStore } from './storage/storage';

export { useGameLoop, type UseGameLoopControl } from './react/useGameLoop';
