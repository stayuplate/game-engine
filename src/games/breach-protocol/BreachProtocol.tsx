import { useEffect, useRef, useState } from 'react';
import { Radar, RotateCcw, Shuffle, ZapOff } from 'lucide-react';

import {
  bindKeys,
  CanvasRenderer,
  JsonStore,
  KeyTracker,
  LoopStats,
  PointerTracker,
  Synth,
  useGameLoop
} from '../../engine';
import { DebugOverlay } from '../../components/DebugOverlay';
import { GameShell } from '../../components/GameShell';
import { BREACH_STORAGE_KEY, BreachProtocolSim } from './sim';

const synth = new Synth();

const sounds = {
  step: () => synth.tone(220, 0.03, 0.01, 'sine'),
  hack: () =>
    synth.play([
      { freq: 520, dur: 0.07, vol: 0.035, type: 'square' },
      { freq: 780, dur: 0.1, vol: 0.035, type: 'triangle', delayMs: 65 }
    ]),
  pickup: () => synth.sweep(480, 960, 0.12, 0.03, 'triangle'),
  emp: () =>
    synth.play([
      { freq: 880, endFreq: 140, dur: 0.25, vol: 0.045, type: 'sine' },
      { freq: 0, dur: 0.18, vol: 0.035, type: 'noise', filterFreq: 1900 }
    ]),
  alert: () =>
    synth.play([
      { freq: 620, dur: 0.09, vol: 0.04, type: 'sawtooth' },
      { freq: 840, dur: 0.11, vol: 0.04, type: 'sawtooth', delayMs: 90 }
    ]),
  exit: () =>
    synth.play([
      { freq: 440, dur: 0.09, vol: 0.04, type: 'triangle' },
      { freq: 660, dur: 0.09, vol: 0.04, type: 'triangle', delayMs: 80 },
      { freq: 990, dur: 0.18, vol: 0.045, type: 'triangle', delayMs: 160 }
    ]),
  caught: () =>
    synth.play([
      { freq: 220, endFreq: 70, dur: 0.45, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.3, vol: 0.045, type: 'noise', filterFreq: 650 }
    ])
};

const bestStore = new JsonStore<number>(BREACH_STORAGE_KEY);

function drawBreach(ctx: CanvasRenderingContext2D, sim: BreachProtocolSim): void {
  const cs = sim.grid.cellSize;

  // Floor & wall tiles
  for (let r = 0; r < sim.grid.rows; r++) {
    for (let c = 0; c < sim.grid.cols; c++) {
      const x = c * cs;
      const y = r * cs;
      if (sim.walls[r][c]) {
        ctx.fillStyle = '#141d1a';
        ctx.fillRect(x, y, cs, cs);
        ctx.strokeStyle = '#22302a';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
      } else {
        ctx.fillStyle = '#0c1210';
        ctx.fillRect(x, y, cs, cs);
        ctx.strokeStyle = 'rgba(36, 48, 43, 0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, cs - 1, cs - 1);
      }
    }
  }

  // Hover A* path preview
  if (sim.previewPath.length > 1) {
    ctx.save();
    ctx.strokeStyle = 'rgba(95, 227, 166, 0.45)';
    ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    sim.previewPath.forEach((cell, i) => {
      const pt = sim.grid.center(cell.col, cell.row);
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Active click-to-move path
  if (sim.player.autoPath.length > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 180, 84, 0.6)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(sim.player.x, sim.player.y);
    sim.player.autoPath.forEach(cell => {
      const pt = sim.grid.center(cell.col, cell.row);
      ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();
  }

  // Drone raycasted vision cones
  sim.drones.forEach(d => {
    if (d.visionPolygon.length < 3) return;
    ctx.beginPath();
    d.visionPolygon.forEach((pt, i) => {
      if (i === 0) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.closePath();
    ctx.fillStyle = d.state === 'alert' ? 'rgba(255, 95, 90, 0.25)' : 'rgba(255, 180, 84, 0.14)';
    ctx.fill();
    ctx.strokeStyle = d.state === 'alert' ? 'rgba(255, 95, 90, 0.65)' : 'rgba(255, 180, 84, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
  });

  // Exit uplink node
  const ex = sim.grid.center(sim.exitCell.col, sim.exitCell.row);
  ctx.save();
  ctx.strokeStyle = sim.allHacked ? '#5fe3a6' : '#4a5a54';
  ctx.fillStyle = sim.allHacked ? 'rgba(95, 227, 166, 0.22)' : 'rgba(36, 48, 43, 0.25)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ex.x - 11, ex.y - 11, 22, 22, 5);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = sim.allHacked ? '#5fe3a6' : '#7f938c';
  ctx.font = 'bold 10px monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('EX', ex.x, ex.y + 0.5);
  ctx.restore();

  // Data Terminals
  sim.terminals.forEach(t => {
    const pos = sim.grid.center(t.cell.col, t.cell.row);
    ctx.fillStyle = t.hacked ? '#24302b' : '#ffb454';
    ctx.strokeStyle = t.hacked ? '#5fe3a6' : '#fff066';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.rect(pos.x - 8, pos.y - 8, 16, 16);
    ctx.fill();
    ctx.stroke();
  });

  // EMP pickups
  sim.empPickups.forEach(cell => {
    const pos = sim.grid.center(cell.col, cell.row);
    ctx.beginPath();
    ctx.arc(pos.x, pos.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(79, 195, 247, 0.25)';
    ctx.strokeStyle = '#4fc3f7';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
  });

  // Security Drones
  sim.drones.forEach(d => {
    ctx.save();
    ctx.translate(d.x, d.y);
    ctx.rotate(d.angle);

    const col = d.state === 'stunned' ? '#4fc3f7' : d.state === 'alert' ? '#ff5f5a' : '#ffb454';
    ctx.fillStyle = '#131a17';
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Scanner eye
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(6, 0, 3, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  });

  // Player agent
  const p = sim.player;
  ctx.beginPath();
  ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
  ctx.fillStyle = '#5fe3a6';
  ctx.shadowColor = '#5fe3a6';
  ctx.shadowBlur = 10;
  ctx.fill();
  ctx.shadowBlur = 0;

  ctx.beginPath();
  ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
  ctx.fillStyle = '#0a0f0d';
  ctx.fill();

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function BreachProtocol({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'caught'>('running');
  const [paused, setPaused] = useState(false);
  const [seed, setSeed] = useState(() => `SEC-${Math.floor(1000 + Math.random() * 9000)}`);
  const [floor, setFloor] = useState(1);
  const [score, setScore] = useState(0);
  const [hackedCount, setHackedCount] = useState(0);
  const [totalTerms, setTotalTerms] = useState(3);
  const [empCharges, setEmpCharges] = useState(2);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']));
  const pointerRef = useRef(new PointerTracker());
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);

  const createSim = (s: string) => {
    const sim = new BreachProtocolSim(s);
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('shake', i => rendererRef.current.shake(i));
    sim.events.on('flash', color => rendererRef.current.flash(color, 0.16));
    return sim;
  };

  const simRef = useRef<BreachProtocolSim | null>(null);
  if (simRef.current === null) {
    simRef.current = createSim(seed);
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  useEffect(() => keysRef.current.attach(), []);

  useEffect(() => {
    const el = canvasElRef.current;
    const sim = simRef.current;
    if (!el || !sim) return;
    return pointerRef.current.attach(el, sim.grid.pixelWidth, sim.grid.pixelHeight);
  }, []);

  useEffect(() => {
    return bindKeys({
      e: () => {
        if (phase === 'running' && !paused) {
          synth.ensure();
          simRef.current?.triggerEmp();
        }
      },
      ' ': () => {
        if (phase === 'running' && !paused) {
          synth.ensure();
          simRef.current?.triggerEmp();
        }
      },
      p: () => {
        if (phase === 'running') setPaused(v => !v);
      },
      f3: e => {
        e.preventDefault();
        setShowDebug(v => !v);
      }
    });
  }, [phase, paused]);

  const loop = useGameLoop(
    phase === 'running' && !paused,
    dt => {
      const sim = simRef.current;
      if (!sim) return;

      const keys = keysRef.current;
      const ptr = pointerRef.current;

      sim.input.up = keys.any('w', 'arrowup');
      sim.input.down = keys.any('s', 'arrowdown');
      sim.input.left = keys.any('a', 'arrowleft');
      sim.input.right = keys.any('d', 'arrowright');

      if (ptr.inside) {
        const cell = sim.grid.fromPixel(ptr.x, ptr.y);
        sim.setHoverCell(cell);
        if (ptr.justPressed) {
          synth.ensure();
          sim.commandMoveTo(cell);
        }
      } else {
        sim.setHoverCell(null);
      }

      sim.update(dt);
      rendererRef.current.frame(dt, ctx => drawBreach(ctx, sim));
      keys.endFrame();
      ptr.endFrame();

      setFloor(sim.floor);
      setScore(sim.score);
      setHackedCount(sim.terminals.filter(t => t.hacked).length);
      setTotalTerms(sim.terminals.length);
      setEmpCharges(sim.player.empCharges);

      if (sim.score > bestStore.read(0)) {
        bestStore.write(sim.score);
        setBest(sim.score);
      }

      if (sim.status === 'caught') {
        setPhase('caught');
      }
    },
    { timeScale, onStats: setStats }
  );

  const restartWithSeed = (nextSeed: string) => {
    synth.ensure();
    setSeed(nextSeed);
    simRef.current = createSim(nextSeed);
    setFloor(1);
    setScore(0);
    setHackedCount(0);
    setTotalTerms(simRef.current.terminals.length);
    setEmpCharges(simRef.current.player.empCharges);
    setPaused(false);
    setPhase('running');
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="BREACH PROTOCOL"
      subtitle="PROCEDURAL STEALTH ROGUELIKE • A* PATHFINDING & RAYCAST VISION"
      icon={<Radar className="w-6 h-6 text-[#ffb454]" />}
      maxWidthClass="max-w-[820px]"
      onExit={onExit}
      isMuted={isMuted}
      onToggleMute={() => setIsMuted(!isMuted)}
      isPaused={paused}
      onTogglePause={() => phase === 'running' && setPaused(v => !v)}
      showDebug={showDebug}
      onToggleDebug={() => setShowDebug(v => !v)}
      headerExtra={
        <button
          onClick={() => restartWithSeed(`SEC-${Math.floor(1000 + Math.random() * 9000)}`)}
          className="font-mono text-[10px] px-2.5 py-2 border border-[#24302b] hover:border-[#ffb454] text-[#7f938c] hover:text-[#e6ece9] rounded-md bg-[#131a17] transition flex items-center gap-1.5 cursor-pointer"
          title="Generate new procedural seed"
        >
          <Shuffle className="w-3 h-3 text-[#ffb454]" />
          {seed}
        </button>
      }
      hud={
        <div className="grid grid-cols-5 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Floor</div>
            <div className="font-mono text-xl font-bold text-[#5fe3a6] mt-0.5">F{floor}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Terminals</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">
              {hackedCount}/{totalTerms}
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">EMP [E]</div>
            <div className="font-mono text-xl font-bold text-[#4fc3f7] mt-0.5">
              {'◆'.repeat(empCharges)}
              <span className="text-[#24302b]">{'◆'.repeat(Math.max(0, 3 - empCharges))}</span>
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Score</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{score}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{best}</div>
          </div>
        </div>
      }
      footer="WASD OR CLICK TILE (A* AUTO-PATH) • E / SPACE EMP STUN • DECRYPT ALL TERMINALS THEN REACH [EX]"
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${sim.grid.pixelWidth}px`, height: `${sim.grid.pixelHeight}px` }}
      >
        <canvas
          ref={el => {
            canvasElRef.current = el;
            if (el) rendererRef.current.attach(el, sim.grid.pixelWidth, sim.grid.pixelHeight);
          }}
          className="absolute inset-0 cursor-pointer"
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'SEED', value: seed },
            { label: 'DRONES', value: sim.drones.length },
            { label: 'ALERTED', value: sim.drones.filter(d => d.state === 'alert').length },
            { label: 'A* STEPS', value: sim.previewPath.length }
          ]}
          onTogglePause={() => setPaused(v => !v)}
          onStepFrame={() => loop.stepOnce()}
          onChangeTimeScale={setTimeScale}
        />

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

        {phase === 'caught' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/85 flex flex-col items-center justify-center gap-4">
            <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
            <div className="font-mono text-lg font-bold tracking-widest text-[#ff5f5a]">INTRUSION NEUTRALIZED</div>
            <div className="font-mono text-xs text-[#7f938c]">
              FLOOR REACHED: <span className="text-[#5fe3a6] font-bold">F{floor}</span> • SCORE:{' '}
              <span className="text-[#ffb454] font-bold">{score}</span>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={() => restartWithSeed(seed)}
                className="px-5 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                RETRY SEED
              </button>
              <button
                onClick={() => restartWithSeed(`SEC-${Math.floor(1000 + Math.random() * 9000)}`)}
                className="px-5 py-2.5 font-mono font-bold text-xs border border-[#5fe3a6] text-[#5fe3a6] bg-[#5fe3a6]/10 rounded-lg hover:bg-[#5fe3a6]/20 transition flex items-center gap-2 cursor-pointer"
              >
                <Shuffle className="w-4 h-4" />
                NEW SEED
              </button>
            </div>
          </div>
        )}
      </div>
    </GameShell>
  );
}
