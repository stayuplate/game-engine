# Game Engine

**▶ Play it live: https://stayuplate.github.io/game-engine/**

A general-purpose 2D game engine for the browser (TypeScript + Canvas 2D + React shell), featuring **16 game-agnostic engine subsystems**, an interactive **Engine Studio**, an in-game **`F3` Telemetry Overlay**, automated unit & headless simulation tests, and a **7-game library** spanning distinct 2D genres:

- **Pulse Arena** — twin-stick roguelike arena survivor (`Camera2D`, `SpatialHash`, `PointerTracker`, `SeededRng` module drafts, boss waves)
- **System Integrity TD** — retro-cyberpunk tower defense (`GridPath`, `Scheduler`, 7 tower classes, 20 waves, `ParticleSystem`, `FloatingTextSystem`)
- **Circuit Jumper** — precision 5-stage tilemap platformer (`aabbOverlap` tile physics, coyote time, jump buffering, wall-jumps, air-dash crystals, `Camera2D`)
- **Breach Protocol** — procedural stealth-tactical grid roguelike (`SeededRng` dungeon generation, A* `findPath`, BFS `floodFill`, `raycastGrid` vision cones, EMP stuns)
- **Void Drifter** — inertia space shooter (`KeyTracker`, Hunter Saucers, Phase Dash, hitstop micro-freezes, starfield, splitting rocks)
- **Core Breaker** — multi-stage armored breakout (3 stages, multiball/wide/slow/life power-ups, combo multipliers, shatter particles)
- **Grid Serpent** — smoothly interpolated grid snake (timed Golden Byte pickups, optional edge-wrapping, discrete stepping)

## Run locally

Prerequisites: Node.js (v22+ / v24 recommended)

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # typecheck (tsc --noEmit)
npm test         # unit & headless simulation test suite
npm run build    # production build
```

## Project structure

```
src/
  engine/                       # game-agnostic engine core (zero game imports!)
    core/loop.ts                #   GameLoop: variable/fixed-step rAF, timeScale, hitstop, FPS telemetry
    core/events.ts              #   EventEmitter: typed pub/sub with on/once/off
    core/scheduler.ts           #   Scheduler: sim-time one-shot & repeating timers + cancel handles
    core/pool.ts                #   ObjectPool: zero-GC pooling for high-churn entities
    core/fsm.ts                 #   StateMachine: typed finite state machine
    core/tween.ts               #   TweenManager + Easing library (sim-time)
    core/ids.ts                 #   uid(): entity id generator
    math/math.ts                #   Vec2 algebra, clamp, lerp, lerpAngle, damp, remap, wrap
    math/rng.ts                 #   SeededRng (Mulberry32) + string seed hashing
    physics/collision.ts        #   AABB MTV resolve, Circle-vs-Rect, Segment Raycast, SpatialHash
    grid/grid.ts                #   Grid: cell <-> pixel mapping, neighbors, manhattan
    grid/path.ts                #   GridPath: waypoint paths, positionAlong(progress)
    grid/pathfinding.ts         #   A* findPath(), BFS floodFill(), DDA raycastGrid()
    render/canvas.ts            #   CanvasRenderer: HiDPI DPR, Camera2D, shake, screen flash, shapes
    render/camera.ts            #   Camera2D: smooth follow, zoom, bounds clamping, trauma shake, recoil
    fx/particles.ts             #   ParticleSystem: pooled sparks, explosions, shockwave rings
    fx/floatingText.ts          #   FloatingTextSystem: rising damage/score/combo popups
    audio/synth.ts              #   Synth: Web-Audio tones, pitch sweeps, filtered white-noise bursts
    input/keyboard.ts           #   bindKeys: declarative hotkey bindings
    input/keys.ts               #   KeyTracker: held + justPressed/justReleased + blur safety
    input/pointer.ts            #   PointerTracker: logical canvas mouse/touch tracking
    storage/storage.ts          #   JsonStore: safe localStorage JSON wrapper
    react/useGameLoop.ts        #   React hook returning loop controls (hitstop, stepOnce, timeScale)
    __tests__/                  #   Engine unit test suite
    index.ts                    #   barrel export — games import from '../../engine'
  components/
    GameShell.tsx               #   Shared retro-cyberpunk game header, HUD, pause, mute & F3 toggle
    DebugOverlay.tsx            #   Live F3 engine telemetry HUD (FPS, ms, timeScale, +1F step)
    EngineStudio.tsx            #   Interactive FX/shake sandbox, procedural Synth pad & module catalog
  games/
    pulse-arena/                #   Twin-stick roguelike survivor
    tower-defense/              #   Data-driven tower defense
    circuit-jumper/             #   Precision 2D tilemap platformer
    breach-protocol/            #   Procedural A* + raycast stealth roguelike
    asteroids/                  #   Continuous inertia space shooter
    breakout/                   #   Multi-stage arcade breakout
    snake/                      #   Interpolated grid snake
    __tests__/sims.test.ts      #   Headless simulation tests for all 7 games
  App.tsx                       #   Engine Hub: filterable game library, live high scores & Engine Studio
```

## Architecture

Every game follows the same strict headless-simulation pattern:

1. **A headless sim class** (`sim.ts`) owns all game state, engine subsystems (`ParticleSystem`, `Camera2D`, `SpatialHash`, `SeededRng`, etc.), and an `update(dt)` method. It never touches React, DOM, or Web Audio directly — it communicates outward via a typed `EventEmitter`, making every game 100% testable in Node (`npm test`).
2. **A draw function** paints the sim onto a HiDPI canvas via `CanvasRenderer.frame(dt, ctx => ..., sim.camera)`.
3. **A React component** wrapped in `GameShell` binds inputs (`KeyTracker`, `PointerTracker`, `bindKeys`), hooks events to `Synth` & `CanvasRenderer`, drives the sim with `useGameLoop`, and exposes live metrics via `DebugOverlay` (`F3`).

## Engine rules

- `src/engine/` must never import from `src/games/` — the dependency arrow only points one way.
- Game tuning lives in data files (`config.ts` / `levels.ts`), not buried in rendering code.
- Simulations use `Scheduler`, `TweenManager`, and `SeededRng` rather than browser timers so everything pauses, steps, and tests deterministically.
