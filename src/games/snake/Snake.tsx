import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Volume2, VolumeX, Worm, ZapOff } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, Synth, useGameLoop } from '../../engine';
import { SnakeSim } from './sim';

const synth = new Synth();

const sounds = {
  start: () => synth.tone(300, 0.1, 0.03, 'triangle'),
  eat: () => synth.tone(560, 0.07, 0.03, 'square'),
  die: () => synth.tone(120, 0.5, 0.06, 'sawtooth')
};

const bestStore = new JsonStore<number>('engine-snake-best-v1');

function drawSnake(ctx: CanvasRenderingContext2D, sim: SnakeSim): void {
  const cell = sim.grid.cellSize;

  // Food: glowing dot
  const food = sim.grid.center(sim.food.col, sim.food.row);
  ctx.beginPath();
  ctx.arc(food.x, food.y, cell * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ff5f5a';
  ctx.shadowColor = '#ff5f5a';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Snake: rounded segments, head brighter
  sim.segments.forEach((seg, i) => {
    const pad = 2;
    ctx.fillStyle = i === 0 ? '#8dffca' : '#5fe3a6';
    ctx.beginPath();
    ctx.roundRect(seg.col * cell + pad, seg.row * cell + pad, cell - pad * 2, cell - pad * 2, 5);
    ctx.fill();
  });

  // Head eyes
  const head = sim.segments[0];
  const hc = sim.grid.center(head.col, head.row);
  ctx.fillStyle = '#0a0f0d';
  ctx.fillRect(hc.x - 5, hc.y - 4, 3, 3);
  ctx.fillRect(hc.x + 2, hc.y - 4, 3, 3);
}

export default function Snake({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'ready' | 'running' | 'lost'>('ready');
  const [score, setScore] = useState(0);
  const [length, setLength] = useState(4);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);

  const rendererRef = useRef(new CanvasRenderer());
  const simRef = useRef<SnakeSim | null>(null);

  const createSim = () => {
    const sim = new SnakeSim();
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
    return sim;
  };

  if (simRef.current === null) {
    simRef.current = createSim();
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  useGameLoop(phase !== 'lost', dt => {
    const sim = simRef.current;
    if (!sim) return;

    sim.update(dt);
    rendererRef.current.frame(dt, ctx => drawSnake(ctx, sim));

    setScore(sim.score);
    setLength(sim.segments.length);
    if (sim.status === 'running' && phase === 'ready') setPhase('running');

    if (sim.status === 'lost') {
      if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
      setBest(prev => Math.max(prev, sim.score));
      setPhase('lost');
    }
  });

  useEffect(() => {
    if (phase === 'lost') return;
    const steer = (x: number, y: number) => (e: KeyboardEvent) => {
      e.preventDefault();
      synth.ensure();
      simRef.current?.steer(x, y);
    };
    return bindKeys({
      arrowup: steer(0, -1),
      arrowdown: steer(0, 1),
      arrowleft: steer(-1, 0),
      arrowright: steer(1, 0),
      w: steer(0, -1),
      s: steer(0, 1),
      a: steer(-1, 0),
      d: steer(1, 0)
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setLength(4);
    setPhase('ready');
  };

  const sim = simRef.current;

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[800px] w-full mx-auto px-4 py-8 flex flex-col justify-center gap-6">
        {/* --- HEADER --- */}
        <header className="border-b border-[#24302b] pb-4 flex items-center justify-between">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              <Worm className="w-6 h-6 text-[#ffb454]" />
              GRID SERPENT
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
              ENGINE DEMO • SNAKE PROTOCOL
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onExit && (
              <button
                onClick={onExit}
                className="font-mono text-xs px-3 py-2 border border-[#24302b] hover:border-[#8a6f42] text-[#7f938c] hover:text-[#e6ece9] rounded-md bg-[#131a17] transition"
              >
                ◀ LIBRARY
              </button>
            )}
            <button
              onClick={() => setIsMuted(!isMuted)}
              className="p-2 border border-[#24302b] hover:border-[#8a6f42] rounded-md transition bg-[#131a17] text-[#e6ece9] focus:outline-none"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-gray-500" /> : <Volume2 className="w-4 h-4 text-[#ffb454]" />}
            </button>
          </div>
        </header>

        {/* --- HUD --- */}
        <div className="grid grid-cols-3 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Score</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{score}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Length</div>
            <div className="font-mono text-xl font-bold text-[#5fe3a6] mt-0.5">{length}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{best}</div>
          </div>
        </div>

        {/* --- BOARD --- */}
        <div
          className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
          style={{ width: `${sim.grid.pixelWidth}px`, height: `${sim.grid.pixelHeight}px` }}
        >
          {/* Dotted grid background */}
          <div
            className="absolute inset-0 pointer-events-none opacity-20"
            style={{
              backgroundImage: 'radial-gradient(#24302b 1.5px, transparent 1px)',
              backgroundSize: `${sim.grid.cellSize}px ${sim.grid.cellSize}px`
            }}
          />

          <canvas
            ref={el => {
              if (el) rendererRef.current.attach(el);
            }}
            width={sim.grid.pixelWidth}
            height={sim.grid.pixelHeight}
            className="absolute inset-0"
          />

          {phase === 'ready' && (
            <div className="absolute inset-x-0 bottom-10 text-center font-mono text-xs text-[#7f938c] pointer-events-none animate-pulse">
              PRESS AN ARROW KEY (OR WASD) TO SLITHER
            </div>
          )}

          {phase === 'lost' && (
            <div className="absolute inset-0 bg-[#0a0f0d]/80 flex flex-col items-center justify-center gap-4">
              <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
              <div className="font-mono text-lg font-bold tracking-widest text-[#ff5f5a]">SERPENT TERMINATED</div>
              <div className="font-mono text-xs text-[#7f938c]">
                FINAL SCORE: <span className="text-[#ffb454] font-bold">{score}</span> • LENGTH:{' '}
                <span className="text-[#5fe3a6] font-bold">{length}</span>
              </div>
              <button
                onClick={restart}
                className="px-6 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                RESTART
              </button>
            </div>
          )}
        </div>

        {/* --- FOOTER --- */}
        <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 select-none">
          ARROWS / WASD TO STEER • EVERY BYTE MAKES YOU FASTER
        </footer>
      </div>
    </div>
  );
}
