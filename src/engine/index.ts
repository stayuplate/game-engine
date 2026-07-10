// Engine barrel export — games import from here:
//   import { GameLoop, Grid, CanvasRenderer, ... } from '../../engine';

export { GameLoop, type TickFn } from './core/loop';
export { EventEmitter, type Listener } from './core/events';
export { Scheduler } from './core/scheduler';
export { uid } from './core/ids';

export { distance, clamp, lerp, type Vec2 } from './math/math';

export { Grid, type Cell } from './grid/grid';
export { GridPath } from './grid/path';

export { CanvasRenderer, type StrokeFillOptions } from './render/canvas';

export { Synth, type ToneStep } from './audio/synth';

export { bindKeys, type KeyHandler } from './input/keyboard';
export { KeyTracker } from './input/keys';

export { JsonStore } from './storage/storage';

export { useGameLoop } from './react/useGameLoop';
