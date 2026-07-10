import { useState, type ComponentType } from 'react';
import { ChevronRight, Cpu, Gamepad2, Rocket, ShieldCheck, Worm } from 'lucide-react';

import TowerDefense from './games/tower-defense/TowerDefense';
import Breakout from './games/breakout/Breakout';
import Snake from './games/snake/Snake';
import Asteroids from './games/asteroids/Asteroids';

interface GameEntry {
  id: string;
  title: string;
  tagline: string;
  description: string;
  Icon: typeof Gamepad2;
  Component: ComponentType<{ onExit?: () => void }>;
}

const GAMES: GameEntry[] = [
  {
    id: 'tower-defense',
    title: 'SYSTEM INTEGRITY TD',
    tagline: 'TOWER DEFENSE',
    description:
      'Deploy defense modules along two lanes and survive 20 waves of malware. The flagship game built on the engine.',
    Icon: ShieldCheck,
    Component: TowerDefense
  },
  {
    id: 'breakout',
    title: 'CORE BREAKER',
    tagline: 'ARCADE DEMO',
    description: 'Classic breakout in a few hundred lines — the minimal example of a new game built on the engine.',
    Icon: Gamepad2,
    Component: Breakout
  },
  {
    id: 'snake',
    title: 'GRID SERPENT',
    tagline: 'GRID ARCADE',
    description: 'Snake on the engine grid: discrete steps that keep getting faster. Arrows or WASD to steer.',
    Icon: Worm,
    Component: Snake
  },
  {
    id: 'asteroids',
    title: 'VOID DRIFTER',
    tagline: 'SPACE SHOOTER',
    description: 'Inertia, screen wrapping and rocks that split — continuous physics with held-key controls.',
    Icon: Rocket,
    Component: Asteroids
  }
];

const ENGINE_MODULES = ['game loop', 'events', 'scheduler', 'grid & paths', 'canvas renderer', 'synth audio', 'input', 'storage'];

export default function App() {
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = GAMES.find(g => g.id === activeId);

  if (active) {
    const Game = active.Component;
    return <Game onExit={() => setActiveId(null)} />;
  }

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[800px] w-full mx-auto px-4 py-8 flex flex-col justify-center gap-6">
        <header className="border-b border-[#24302b] pb-4">
          <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
            <Cpu className="w-6 h-6 text-[#ffb454] animate-pulse" />
            GAME ENGINE
          </h1>
          <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
            CANVAS / REACT RUNTIME • GAME LIBRARY
          </p>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {GAMES.map(game => (
            <button
              key={game.id}
              onClick={() => setActiveId(game.id)}
              className="group border border-[#24302b] hover:border-[#ffb454] rounded-xl p-6 text-left bg-[#131a17] hover:bg-[#1a2320] transition flex flex-col gap-4 cursor-pointer focus:outline-none"
            >
              <div className="flex items-center justify-between">
                <div className="w-10 h-10 rounded-lg bg-[#0a0f0d] border border-[#24302b] flex items-center justify-center">
                  <game.Icon className="w-5 h-5 text-[#ffb454]" />
                </div>
                <span className="font-mono text-[9px] px-2 py-1 rounded bg-[#0a0f0d] border border-[#24302b] text-[#7f938c] tracking-wider">
                  {game.tagline}
                </span>
              </div>

              <div>
                <div className="font-mono text-base font-bold tracking-wide text-[#e6ece9] group-hover:text-amber-300 flex items-center justify-between">
                  {game.title}
                  <ChevronRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                </div>
                <p className="text-xs text-[#7f938c] mt-2 leading-relaxed">{game.description}</p>
              </div>
            </button>
          ))}
        </div>

        <div className="text-xs font-mono text-[#7f938c] bg-[#131a17] p-4 rounded-lg border border-[#24302b]">
          <span className="text-amber-400/90 font-semibold block mb-1.5">ENGINE MODULES LOADED:</span>
          <div className="flex flex-wrap gap-1.5">
            {ENGINE_MODULES.map(mod => (
              <span key={mod} className="px-2 py-0.5 rounded bg-[#0a0f0d] border border-[#24302b] uppercase tracking-wider text-[10px]">
                {mod}
              </span>
            ))}
          </div>
        </div>

        <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 select-none">
          ADD YOUR OWN GAME UNDER src/games/ — SEE README FOR THE RECIPE
        </footer>
      </div>
    </div>
  );
}
