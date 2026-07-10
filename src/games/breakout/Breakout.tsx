import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Award, Gamepad2, RotateCcw, Volume2, VolumeX, ZapOff } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, Synth, useGameLoop } from '../../engine';
import { BreakoutSim, BRICK_ROWS } from './sim';

const ROW_COLORS = ['#ff5f5a', '#ffb454', '#fff066', '#5fe3a6', '#4fc3f7'];

const synth = new Synth();

const sounds = {
  paddle: () => synth.tone(220, 0.06, 0.03, 'square'),
  wall: () => synth.tone(340, 0.04, 0.015, 'sine'),
  launch: () => synth.tone(300, 0.1, 0.03, 'triangle'),
  loseLife: () => synth.tone(140, 0.3, 0.05, 'sawtooth'),
  lose: () => synth.tone(110, 0.6, 0.06, 'sawtooth'),
  win: () =>
    synth.play([
      { freq: 660, dur: 0.15, vol: 0.05, type: 'triangle' },
      { freq: 880, dur: 0.25, vol: 0.05, type: 'triangle', delayMs: 150 }
    ]),
  brick: (row: number) => synth.tone(440 + (BRICK_ROWS - row) * 60, 0.07, 0.03, 'triangle')
};

const bestStore = new JsonStore<number>('engine-breakout-best-v1');

function drawBreakout(ctx: CanvasRenderingContext2D, sim: BreakoutSim): void {
  sim.bricks.forEach(brick => {
    if (!brick.alive) return;
    ctx.fillStyle = ROW_COLORS[brick.row % ROW_COLORS.length];
    ctx.fillRect(brick.x, brick.y, brick.w, brick.h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(brick.x, brick.y + brick.h - 3, brick.w, 3);
  });

  const p = sim.paddle;
  ctx.fillStyle = '#ffb454';
  ctx.fillRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h);

  ctx.beginPath();
  ctx.arc(sim.ball.x, sim.ball.y, sim.ball.r, 0, Math.PI * 2);
  ctx.fillStyle = '#e6ece9';
  ctx.shadowColor = '#e6ece9';
  ctx.shadowBlur = 8;
  ctx.fill();
  ctx.shadowBlur = 0;
}

export default function Breakout({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'won' | 'lost'>('running');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [stuck, setStuck] = useState(true);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);

  const rendererRef = useRef(new CanvasRenderer());

  const createSim = () => {
    const sim = new BreakoutSim();
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('brick', row => sounds.brick(row));
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
    return sim;
  };

  const simRef = useRef<BreakoutSim | null>(null);
  if (simRef.current === null) {
    simRef.current = createSim();
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  useGameLoop(phase === 'running', dt => {
    const sim = simRef.current;
    if (!sim) return;

    sim.update(dt);
    rendererRef.current.frame(dt, ctx => drawBreakout(ctx, sim));

    setScore(sim.score);
    setLives(sim.lives);
    setStuck(sim.ball.stuck);

    if (sim.status !== 'running') {
      if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
      setBest(prev => Math.max(prev, sim.score));
      setPhase(sim.status);
    }
  });

  const launch = () => {
    synth.ensure();
    simRef.current?.launch();
  };

  useEffect(() => {
    if (phase !== 'running') return;
    return bindKeys({ ' ': launch });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setLives(3);
    setStuck(true);
    setPhase('running');
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (!sim) return;
    const rect = e.currentTarget.getBoundingClientRect();
    sim.movePaddle(((e.clientX - rect.left) / rect.width) * sim.width);
  };

  const sim = simRef.current;

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[800px] w-full mx-auto px-4 py-8 flex flex-col justify-center gap-6">
        {/* --- HEADER --- */}
        <header className="border-b border-[#24302b] pb-4 flex items-center justify-between">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              <Gamepad2 className="w-6 h-6 text-[#ffb454]" />
              CORE BREAKER
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
              ENGINE DEMO • BREAKOUT PROTOCOL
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
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Balls</div>
            <div className={`font-mono text-xl font-bold mt-0.5 ${lives <= 1 ? 'text-[#ff5f5a]' : 'text-[#e6ece9]'}`}>
              {'●'.repeat(Math.max(0, lives))}
              <span className="text-[#24302b]">{'●'.repeat(Math.max(0, 3 - lives))}</span>
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{best}</div>
          </div>
        </div>

        {/* --- BOARD --- */}
        <div
          className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
          style={{ width: `${sim.width}px`, height: `${sim.height}px` }}
        >
          <canvas
            ref={el => {
              if (el) rendererRef.current.attach(el);
            }}
            width={sim.width}
            height={sim.height}
            className="absolute inset-0 cursor-none"
            onMouseMove={handleMouseMove}
            onClick={launch}
          />

          {phase === 'running' && stuck && (
            <div className="absolute inset-x-0 bottom-16 text-center font-mono text-xs text-[#7f938c] pointer-events-none animate-pulse">
              CLICK OR PRESS SPACE TO LAUNCH
            </div>
          )}

          {phase !== 'running' && (
            <div className="absolute inset-0 bg-[#0a0f0d]/80 flex flex-col items-center justify-center gap-4">
              {phase === 'won' ? (
                <Award className="w-10 h-10 text-[#5fe3a6] animate-bounce" />
              ) : (
                <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
              )}
              <div className={`font-mono text-lg font-bold tracking-widest ${phase === 'won' ? 'text-[#5fe3a6]' : 'text-[#ff5f5a]'}`}>
                {phase === 'won' ? 'ALL CORES BROKEN' : 'SIGNAL LOST'}
              </div>
              <div className="font-mono text-xs text-[#7f938c]">
                FINAL SCORE: <span className="text-[#ffb454] font-bold">{score}</span>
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
          MOVE MOUSE TO STEER • BUILT ON THE ENGINE IN ~350 LINES
        </footer>
      </div>
    </div>
  );
}
