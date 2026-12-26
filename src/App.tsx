import { lazy, Suspense, useMemo, useState, type ComponentType, type LazyExoticComponent } from 'react';
import {
  ChevronRight,
  Cpu,
  Crosshair,
  Gamepad2,
  Layers,
  Radar,
  Rocket,
  ShieldCheck,
  Trophy,
  Worm
} from 'lucide-react';

import { JsonStore } from './engine';
import { EngineStudio } from './components/EngineStudio';
import { STORAGE_KEY as TD_STORAGE_KEY } from './games/tower-defense/config';
import { PULSE_STORAGE_KEY } from './games/pulse-arena/config';
import { JUMPER_STORAGE_KEY } from './games/circuit-jumper/levels';
import { BREACH_STORAGE_KEY } from './games/breach-protocol/sim';

const TowerDefense = lazy(() => import('./games/tower-defense/TowerDefense'));
const Breakout = lazy(() => import('./games/breakout/Breakout'));
const Snake = lazy(() => import('./games/snake/Snake'));
const Asteroids = lazy(() => import('./games/asteroids/Asteroids'));
const PulseArena = lazy(() => import('./games/pulse-arena/PulseArena'));
const CircuitJumper = lazy(() => import('./games/circuit-jumper/CircuitJumper'));
const BreachProtocol = lazy(() => import('./games/breach-protocol/BreachProtocol'));

type Genre = 'ALL' | 'ACTION' | 'STRATEGY' | 'PLATFORMER' | 'ROGUELIKE' | 'ARCADE';

interface GameEntry {
  id: string;
  title: string;
  tagline: string;
  genre: Exclude<Genre, 'ALL'>;
  featured?: boolean;
  description: string;
  modules: string[];
  getBestLabel: () => string | null;
  Icon: typeof Gamepad2;
  Component: LazyExoticComponent<ComponentType<{ onExit?: () => void }>>;
}

const tdStore = new JsonStore<Record<string, number>>(TD_STORAGE_KEY);
const breakoutStore = new JsonStore<number>('engine-breakout-best-v1');
const snakeStore = new JsonStore<number>('engine-snake-best-v1');
const asteroidsStore = new JsonStore<number>('engine-asteroids-best-v1');
const pulseStore = new JsonStore<number>(PULSE_STORAGE_KEY);
const jumperStore = new JsonStore<number>(JUMPER_STORAGE_KEY);
const breachStore = new JsonStore<number>(BREACH_STORAGE_KEY);

const GAMES: GameEntry[] = [
  {
    id: 'pulse-arena',
    title: 'PULSE ARENA',
    tagline: 'TWIN-STICK ROGUELIKE',
    genre: 'ACTION',
    featured: true,
    description:
      'Survive swarming drones and Sentinel bosses in a scrolling cyber-arena. Draft cybernetic modules every level.',
    modules: ['Camera2D', 'SpatialHash', 'Pointer', 'Particles', 'SeededRNG'],
    getBestLabel: () => {
      const v = pulseStore.read(0);
      return v > 0 ? `BEST ${v}` : null;
    },
    Icon: Crosshair,
    Component: PulseArena
  },
  {
    id: 'tower-defense',
    title: 'SYSTEM INTEGRITY TD',
    tagline: 'TOWER DEFENSE',
    genre: 'STRATEGY',
    featured: true,
    description:
      'Deploy 7 defense tower classes along dual ground & air lanes and survive 20 escalating waves of malware.',
    modules: ['GridPath', 'Scheduler', 'Particles', 'FloatingText', 'Synth'],
    getBestLabel: () => {
      const scores = tdStore.read({});
      const maxWave = Math.max(0, ...Object.values(scores));
      return maxWave > 0 ? `WAVE ${maxWave}` : null;
    },
    Icon: ShieldCheck,
    Component: TowerDefense
  },
  {
    id: 'circuit-jumper',
    title: 'CIRCUIT JUMPER',
    tagline: 'TILEMAP PLATFORMER',
    genre: 'PLATFORMER',
    featured: true,
    description:
      'Precision 5-stage cyber platformer featuring coyote time, wall-jumps, bounce pads, dash crystals, and speedrun timing.',
    modules: ['AABB Physics', 'Camera2D', 'KeyTracker', 'Hitstop', 'Particles'],
    getBestLabel: () => {
      const t = jumperStore.read(0);
      return t > 0 ? `BEST ${t.toFixed(1)}s` : null;
    },
    Icon: Cpu,
    Component: CircuitJumper
  },
  {
    id: 'breach-protocol',
    title: 'BREACH PROTOCOL',
    tagline: 'STEALTH ROGUELIKE',
    genre: 'ROGUELIKE',
    featured: true,
    description:
      'Infiltrate procedurally generated sectors. Evade raycasted drone vision cones, pathfind with A*, and stun with EMP.',
    modules: ['A* Pathfinding', 'Raycast LOS', 'FloodFill', 'SeededRNG', 'Pointer'],
    getBestLabel: () => {
      const v = breachStore.read(0);
      return v > 0 ? `BEST ${v}` : null;
    },
    Icon: Radar,
    Component: BreachProtocol
  },
  {
    id: 'asteroids',
    title: 'VOID DRIFTER',
    tagline: 'SPACE SHOOTER',
    genre: 'ACTION',
    description:
      'Inertia physics, screen wrapping, splitting asteroids, Hunter Saucers, Phase Dash, and hitstop micro-freezes.',
    modules: ['KeyTracker', 'Particles', 'Hitstop', 'Synth Noise'],
    getBestLabel: () => {
      const v = asteroidsStore.read(0);
      return v > 0 ? `BEST ${v}` : null;
    },
    Icon: Rocket,
    Component: Asteroids
  },
  {
    id: 'breakout',
    title: 'CORE BREAKER',
    tagline: 'MULTI-STAGE ARCADE',
    genre: 'ARCADE',
    description:
      '3-stage armored breakout with multiball, wide paddle & time-damp power-up modules, combos, and shatter physics.',
    modules: ['Particles', 'FloatingText', 'KeyTracker', 'Synth'],
    getBestLabel: () => {
      const v = breakoutStore.read(0);
      return v > 0 ? `BEST ${v}` : null;
    },
    Icon: Gamepad2,
    Component: Breakout
  },
  {
    id: 'snake',
    title: 'GRID SERPENT',
    tagline: 'GRID ARCADE',
    genre: 'ARCADE',
    description:
      'Smoothly interpolated grid snake with timed Golden Byte pickups, optional edge-wrapping, and escalating speed.',
    modules: ['Grid', 'Lerp', 'Particles', 'FloatingText'],
    getBestLabel: () => {
      const v = snakeStore.read(0);
      return v > 0 ? `BEST ${v}` : null;
    },
    Icon: Worm,
    Component: Snake
  }
];

const GENRES: Genre[] = ['ALL', 'ACTION', 'STRATEGY', 'PLATFORMER', 'ROGUELIKE', 'ARCADE'];

export default function App() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<'library' | 'studio'>('library');
  const [genre, setGenre] = useState<Genre>('ALL');

  const active = GAMES.find(g => g.id === activeId);

  const filteredGames = useMemo(
    () => (genre === 'ALL' ? GAMES : GAMES.filter(g => g.genre === genre)),
    [genre]
  );

  if (active) {
    const Game = active.Component;
    return (
      <Suspense
        fallback={
          <div className="min-h-screen bg-[#0a0f0d] text-[#ffb454] font-mono text-xs flex items-center justify-center tracking-widest">
            LOADING {active.title}...
          </div>
        }
      >
        <Game onExit={() => setActiveId(null)} />
      </Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[960px] w-full mx-auto px-4 py-8 flex flex-col gap-6">
        <header className="border-b border-[#24302b] pb-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              <Cpu className="w-6 h-6 text-[#ffb454] animate-pulse" />
              GAME ENGINE
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
              2D CANVAS / TYPESCRIPT RUNTIME • 7 GAMES • 16 ENGINE SUBSYSTEMS
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-[#131a17] p-1 rounded-lg border border-[#24302b]">
            <button
              onClick={() => setTab('library')}
              className={`font-mono text-xs px-3 py-1.5 rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                tab === 'library'
                  ? 'bg-[#ffb454]/15 text-[#ffb454] border border-[#ffb454]/40 font-bold'
                  : 'text-[#7f938c] hover:text-[#e6ece9]'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              LIBRARY ({GAMES.length})
            </button>
            <button
              onClick={() => setTab('studio')}
              className={`font-mono text-xs px-3 py-1.5 rounded-md transition flex items-center gap-1.5 cursor-pointer ${
                tab === 'studio'
                  ? 'bg-[#5fe3a6]/15 text-[#5fe3a6] border border-[#5fe3a6]/40 font-bold'
                  : 'text-[#7f938c] hover:text-[#e6ece9]'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              ENGINE STUDIO
            </button>
          </div>
        </header>

        {tab === 'studio' ? (
          <EngineStudio />
        ) : (
          <>
            {/* Genre filter bar */}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {GENRES.map(g => (
                  <button
                    key={g}
                    onClick={() => setGenre(g)}
                    className={`font-mono text-[10px] px-2.5 py-1 rounded-md border transition cursor-pointer tracking-wider ${
                      genre === g
                        ? 'border-[#ffb454] bg-[#ffb454]/15 text-[#ffb454] font-bold'
                        : 'border-[#24302b] bg-[#131a17] text-[#7f938c] hover:text-[#e6ece9]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <div className="font-mono text-[10px] text-[#7f938c]">
                TIP: PRESS <span className="text-[#5fe3a6]">F3</span> IN-GAME FOR LIVE ENGINE TELEMETRY
              </div>
            </div>

            {/* Game cards */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredGames.map(game => {
                const bestLabel = game.getBestLabel();
                return (
                  <button
                    key={game.id}
                    onClick={() => setActiveId(game.id)}
                    className="group border border-[#24302b] hover:border-[#ffb454] rounded-xl p-5 text-left bg-[#131a17] hover:bg-[#1a2320] transition flex flex-col justify-between gap-4 cursor-pointer focus:outline-none"
                  >
                    <div className="flex flex-col gap-3">
                      <div className="flex items-center justify-between gap-2">
                        <div className="w-10 h-10 rounded-lg bg-[#0a0f0d] border border-[#24302b] group-hover:border-[#ffb454]/50 flex items-center justify-center transition">
                          <game.Icon className="w-5 h-5 text-[#ffb454]" />
                        </div>
                        <div className="flex items-center gap-1.5">
                          {bestLabel && (
                            <span className="font-mono text-[9px] px-2 py-1 rounded bg-[#5fe3a6]/10 border border-[#5fe3a6]/30 text-[#5fe3a6] flex items-center gap-1">
                              <Trophy className="w-2.5 h-2.5" />
                              {bestLabel}
                            </span>
                          )}
                          <span className="font-mono text-[9px] px-2 py-1 rounded bg-[#0a0f0d] border border-[#24302b] text-[#7f938c] tracking-wider">
                            {game.tagline}
                          </span>
                        </div>
                      </div>

                      <div>
                        <div className="font-mono text-base font-bold tracking-wide text-[#e6ece9] group-hover:text-amber-300 flex items-center justify-between">
                          {game.title}
                          <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <p className="text-xs text-[#7f938c] mt-1.5 leading-relaxed">{game.description}</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-[#24302b]/70">
                      {game.modules.map(mod => (
                        <span
                          key={mod}
                          className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#0a0f0d] border border-[#24302b] text-[#7f938c] uppercase tracking-wider"
                        >
                          {mod}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 select-none mt-auto">
          HEADLESS SIMULATIONS • ZERO EXTERNAL GAME ASSETS • ADD NEW GAMES UNDER src/games/
        </footer>
      </div>
    </div>
  );
}
