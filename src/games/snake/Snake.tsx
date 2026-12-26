import { useEffect, useRef, useState } from 'react';
import { RotateCcw, Worm, ZapOff } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, lerp, LoopStats, Synth, useGameLoop } from '../../engine';
import { DebugOverlay } from '../../components/DebugOverlay';
import { GameShell } from '../../components/GameShell';
import { SnakeSim } from './sim';

const synth = new Synth();

const sounds = {
  start: () => synth.sweep(260, 440, 0.1, 0.03, 'triangle'),
  eat: () => synth.sweep(480, 680, 0.07, 0.03, 'square'),
  bonus: () =>
    synth.play([
      { freq: 580, dur: 0.07, vol: 0.035, type: 'triangle' },
      { freq: 880, dur: 0.1, vol: 0.04, type: 'triangle', delayMs: 60 },
      { freq: 1170, dur: 0.14, vol: 0.04, type: 'triangle', delayMs: 120 }
    ]),
  die: () =>
    synth.play([
      { freq: 180, endFreq: 60, dur: 0.45, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.22, vol: 0.04, type: 'noise', filterFreq: 700 }
    ])
};

const bestStore = new JsonStore<number>('engine-snake-best-v1');

function drawSnake(ctx: CanvasRenderingContext2D, sim: SnakeSim): void {
  const cell = sim.grid.cellSize;
  const t = sim.stepProgress;

  // Regular food
  const food = sim.grid.center(sim.food.col, sim.food.row);
  ctx.beginPath();
  ctx.arc(food.x, food.y, cell * 0.3, 0, Math.PI * 2);
  ctx.fillStyle = '#ff5f5a';
  ctx.shadowColor = '#ff5f5a';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  // Golden Bonus Byte
  if (sim.bonusFood) {
    const bf = sim.grid.center(sim.bonusFood.cell.col, sim.bonusFood.cell.row);
    const ratio = sim.bonusFood.ttl / sim.bonusFood.maxTtl;
    ctx.beginPath();
    ctx.arc(bf.x, bf.y, cell * 0.38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ratio);
    ctx.strokeStyle = '#ffb454';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(bf.x, bf.y, cell * 0.24, 0, Math.PI * 2);
    ctx.fillStyle = '#fff066';
    ctx.shadowColor = '#ffb454';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
  }

  // Smoothly interpolated snake segments
  sim.segments.forEach((seg, i) => {
    const prev = sim.prevSegments[Math.min(i, sim.prevSegments.length - 1)] ?? seg;
    // Skip interpolation across wrapped edges
    const wrappedJump = Math.abs(seg.col - prev.col) > 1 || Math.abs(seg.row - prev.row) > 1;
    const col = wrappedJump ? seg.col : lerp(prev.col, seg.col, t);
    const row = wrappedJump ? seg.row : lerp(prev.row, seg.row, t);

    const pad = i === 0 ? 1.5 : 2.5;
    ctx.fillStyle = i === 0 ? '#8dffca' : i % 2 === 0 ? '#5fe3a6' : '#4bc990';
    ctx.beginPath();
    ctx.roundRect(col * cell + pad, row * cell + pad, cell - pad * 2, cell - pad * 2, 5);
    ctx.fill();

    if (i === 0) {
      const hc = { x: (col + 0.5) * cell, y: (row + 0.5) * cell };
      ctx.fillStyle = '#0a0f0d';
      ctx.fillRect(hc.x - 5, hc.y - 4, 3, 3);
      ctx.fillRect(hc.x + 2, hc.y - 4, 3, 3);
    }
  });

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function Snake({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'ready' | 'running' | 'lost'>('ready');
  const [paused, setPaused] = useState(false);
  const [wrapWalls, setWrapWalls] = useState(false);
  const [score, setScore] = useState(0);
  const [length, setLength] = useState(4);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const simRef = useRef<SnakeSim | null>(null);

  const createSim = (wrap = wrapWalls) => {
    const sim = new SnakeSim(wrap);
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
    return sim;
  };

  if (simRef.current === null) {
    simRef.current = createSim(false);
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  const loop = useGameLoop(
    phase !== 'lost' && !paused,
    dt => {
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
    },
    { timeScale, onStats: setStats }
  );

  useEffect(() => {
    const steer = (x: number, y: number) => (e: KeyboardEvent) => {
      if (phase === 'lost' || paused) return;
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
      d: steer(1, 0),
      p: () => {
        if (phase === 'running') setPaused(v => !v);
      },
      f3: e => {
        e.preventDefault();
        setShowDebug(v => !v);
      }
    });
  }, [phase, paused]);

  const restart = (nextWrap = wrapWalls) => {
    synth.ensure();
    simRef.current = createSim(nextWrap);
    setScore(0);
    setLength(4);
    setPaused(false);
    setPhase('ready');
  };

  const toggleWrap = () => {
    const next = !wrapWalls;
    setWrapWalls(next);
    if (phase === 'ready') {
      if (simRef.current) simRef.current.wrapWalls = next;
    } else {
      restart(next);
    }
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="GRID SERPENT"
      subtitle="INTERPOLATED GRID ARCADE • GOLDEN BYTES"
      icon={<Worm className="w-6 h-6 text-[#ffb454]" />}
      onExit={onExit}
      isMuted={isMuted}
      onToggleMute={() => setIsMuted(!isMuted)}
      isPaused={paused}
      onTogglePause={() => phase === 'running' && setPaused(v => !v)}
      showDebug={showDebug}
      onToggleDebug={() => setShowDebug(v => !v)}
      headerExtra={
        <button
          onClick={toggleWrap}
          className={`font-mono text-[10px] px-2.5 py-2 border rounded-md bg-[#131a17] transition cursor-pointer ${
            wrapWalls ? 'border-[#5fe3a6] text-[#5fe3a6]' : 'border-[#24302b] text-[#7f938c] hover:text-[#e6ece9]'
          }`}
          title="Toggle wrap-around edges"
        >
          WRAP: {wrapWalls ? 'ON' : 'OFF'}
        </button>
      }
      hud={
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
      }
      footer="ARROWS / WASD TO STEER • P PAUSE • CATCH TIMED GOLDEN BYTES FOR +30"
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${sim.grid.pixelWidth}px`, height: `${sim.grid.pixelHeight}px` }}
      >
        <div
          className="absolute inset-0 pointer-events-none opacity-20"
          style={{
            backgroundImage: 'radial-gradient(#24302b 1.5px, transparent 1px)',
            backgroundSize: `${sim.grid.cellSize}px ${sim.grid.cellSize}px`
          }}
        />

        <canvas
          ref={el => {
            if (el) rendererRef.current.attach(el, sim.grid.pixelWidth, sim.grid.pixelHeight);
          }}
          className="absolute inset-0"
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'SPEED', value: `${sim.speed.toFixed(1)}/s` },
            { label: 'WRAP', value: wrapWalls ? 'ON' : 'OFF' },
            { label: 'PARTICLES', value: sim.particles.count }
          ]}
          onTogglePause={() => setPaused(v => !v)}
          onStepFrame={() => loop.stepOnce()}
          onChangeTimeScale={setTimeScale}
        />

        {phase === 'ready' && (
          <div className="absolute inset-x-0 bottom-10 text-center font-mono text-xs text-[#7f938c] pointer-events-none animate-pulse">
            PRESS AN ARROW KEY (OR WASD) TO SLITHER
          </div>
        )}

        {paused && phase === 'running' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/70 flex flex-col items-center justify-center gap-3">
            <div className="font-mono text-lg font-bold tracking-widest text-[#ffb454]">PAUSED</div>
            <button
              onClick={() => setPaused(false)}
              className="px-5 py-2 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition cursor-pointer"
            >
              RESUME
            </button>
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
              onClick={() => restart()}
              className="px-6 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              RESTART
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
