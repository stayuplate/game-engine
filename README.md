# Game Engine

**▶ Play it live: https://stayuplate.github.io/game-engine/**

A small, general-purpose 2D game engine for the browser (TypeScript + Canvas 2D + React shell), plus a game library built on top of it:

- **System Integrity TD** — a retro-cyberpunk tower defense (the flagship game)
- **Core Breaker** — a classic breakout, kept tiny as the reference for building new games
- **Grid Serpent** — snake on the engine grid (discrete steps, keyboard steering)
- **Void Drifter** — an asteroids-style shooter (inertia physics, held-key controls, screen wrapping)

## Run locally

Prerequisites: Node.js

```bash
npm install
npm run dev      # http://localhost:3000
npm run lint     # typecheck (tsc --noEmit)
npm run build    # production build
```

## Project structure

```
src/
  engine/                  # game-agnostic engine core (no game code in here!)
    core/loop.ts           #   GameLoop: rAF loop with clamped delta time
    core/events.ts         #   EventEmitter: typed pub/sub
    core/scheduler.ts      #   Scheduler: sim-time timers (pause with the game)
    core/ids.ts            #   uid(): entity id generator
    math/math.ts           #   distance, clamp, lerp, Vec2
    grid/grid.ts           #   Grid: cell <-> pixel mapping
    grid/path.ts           #   GridPath: waypoint paths, positionAlong(progress)
    render/canvas.ts       #   CanvasRenderer: frame lifecycle, screen shake, shape helpers
    audio/synth.ts         #   Synth: Web-Audio tone synthesizer (no asset files)
    input/keyboard.ts      #   bindKeys: declarative hotkey bindings
    input/keys.ts          #   KeyTracker: held-key state for continuous controls
    storage/storage.ts     #   JsonStore: safe localStorage JSON wrapper
    react/useGameLoop.ts   #   React hook that drives a tick callback
    index.ts               #   barrel export — games import from '../../engine'
  games/
    tower-defense/         # game #1: data-driven tower defense
      config.ts            #   all tuning data (towers, enemies, waves, economy)
      types.ts             #   game domain types
      sim.ts               #   TdSim: the whole simulation, no React/DOM
      render.ts            #   canvas drawing of the scene
      paths.ts, sfx.ts, highscores.ts
      TowerDefense.tsx     #   UI shell: HUD, shop, screens
    breakout/              # game #2: minimal engine example
      sim.ts               #   BreakoutSim
      Breakout.tsx         #   UI shell
    snake/                 # game #3: grid arcade (discrete time steps)
    asteroids/             # game #4: continuous physics + held-key input
  App.tsx                  # game launcher / library
  main.tsx
```

## Architecture

Each game follows the same pattern:

1. **A sim class** (`sim.ts`) holds all game state and a `update(dt)` method. It knows nothing about React, the DOM, or audio — it communicates outward through a typed `EventEmitter` (`sound`, `shake`, ...).
2. **A draw function** (`render.ts` or inline) paints the sim onto a canvas via `CanvasRenderer.frame(dt, ctx => ...)`.
3. **A React component** wires everything together: it creates the sim, subscribes its events to sound/shake, drives it with `useGameLoop`, and mirrors the HUD values into React state once per frame.

```tsx
const sim = new MySim();
sim.events.on('sound', name => sfx[name]());
sim.events.on('shake', i => renderer.shake(i));

useGameLoop(running, dt => {
  sim.update(dt);
  renderer.frame(dt, ctx => drawScene(ctx, sim));
  setScore(sim.score); // mirror HUD state
});
```

## Building a new game

1. Create `src/games/<your-game>/` with a `sim.ts` (state + `update(dt)` + events) and a `<YourGame>.tsx` component that accepts an optional `onExit` prop.
2. Use the engine pieces you need: `Grid`/`GridPath` for tile games, `Synth` for sounds, `JsonStore` for saves, `bindKeys` for hotkeys, `Scheduler` for delayed in-game actions.
3. Register it in the `GAMES` array in [src/App.tsx](src/App.tsx) — it appears in the launcher.

`src/games/breakout/` is the template to copy: one sim file, one component, ~350 lines total.

## Engine rules

- `src/engine/` must never import from `src/games/` — the dependency arrow only points one way.
- Game tuning lives in data files (`config.ts`), not in the simulation code.
- Simulations use the `Scheduler` instead of `setTimeout`, so delayed actions pause and die with the game.
