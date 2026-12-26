import { useEffect, useRef, useState } from 'react';
import { Award, Cpu, RotateCcw } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, KeyTracker, LoopStats, Synth, useGameLoop } from '../../engine';
import { DebugOverlay } from '../../components/DebugOverlay';
import { GameShell } from '../../components/GameShell';
import { JUMPER_STORAGE_KEY, LEVELS, TILE_SIZE, VIEW_HEIGHT, VIEW_WIDTH } from './levels';
import { CircuitJumperSim } from './sim';

const synth = new Synth();

const sounds = {
  jump: () => synth.sweep(240, 520, 0.1, 0.03, 'triangle'),
  wallJump: () => synth.sweep(300, 620, 0.11, 0.032, 'square'),
  dash: () =>
    synth.play([
      { freq: 520, endFreq: 180, dur: 0.11, vol: 0.035, type: 'sawtooth' },
      { freq: 0, dur: 0.09, vol: 0.025, type: 'noise', filterFreq: 1800 }
    ]),
  bounce: () => synth.sweep(200, 820, 0.16, 0.04, 'triangle'),
  crystal: () => synth.sweep(660, 1180, 0.12, 0.032, 'sine'),
  shard: () =>
    synth.play([
      { freq: 660, dur: 0.07, vol: 0.03, type: 'triangle' },
      { freq: 990, dur: 0.1, vol: 0.032, type: 'triangle', delayMs: 60 }
    ]),
  die: () =>
    synth.play([
      { freq: 220, endFreq: 70, dur: 0.25, vol: 0.045, type: 'sawtooth' },
      { freq: 0, dur: 0.18, vol: 0.035, type: 'noise', filterFreq: 850 }
    ]),
  stageClear: () =>
    synth.play([
      { freq: 440, dur: 0.08, vol: 0.04, type: 'triangle' },
      { freq: 660, dur: 0.09, vol: 0.04, type: 'triangle', delayMs: 75 },
      { freq: 880, dur: 0.15, vol: 0.045, type: 'triangle', delayMs: 150 }
    ]),
  win: () =>
    synth.play([
      { freq: 523, dur: 0.1, vol: 0.045, type: 'triangle' },
      { freq: 659, dur: 0.1, vol: 0.045, type: 'triangle', delayMs: 100 },
      { freq: 784, dur: 0.12, vol: 0.045, type: 'triangle', delayMs: 200 },
      { freq: 1046, dur: 0.28, vol: 0.05, type: 'triangle', delayMs: 320 }
    ])
};

const bestTimeStore = new JsonStore<number>(JUMPER_STORAGE_KEY);

function drawPlatformer(ctx: CanvasRenderingContext2D, sim: CircuitJumperSim): void {
  // Subtle background circuit lines
  ctx.strokeStyle = 'rgba(36, 48, 43, 0.45)';
  ctx.lineWidth = 1;
  for (let x = 0; x <= sim.grid.pixelWidth; x += TILE_SIZE * 2) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, sim.grid.pixelHeight);
    ctx.stroke();
  }

  // Tilemap
  for (let r = 0; r < sim.grid.rows; r++) {
    for (let c = 0; c < sim.grid.cols; c++) {
      const t = sim.tiles[r][c];
      if (t === '.') continue;
      const x = c * TILE_SIZE;
      const y = r * TILE_SIZE;
      if (!sim.camera.isVisible(x + TILE_SIZE / 2, y + TILE_SIZE / 2, TILE_SIZE)) continue;

      if (t === '#') {
        ctx.fillStyle = '#18221e';
        ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
        ctx.strokeStyle = '#2c3d36';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
      } else if (t === 'B') {
        ctx.fillStyle = '#24302b';
        ctx.fillRect(x, y + 10, TILE_SIZE, TILE_SIZE - 10);
        ctx.fillStyle = '#ffb454';
        ctx.fillRect(x + 2, y + 4, TILE_SIZE - 4, 6);
      } else if (t === '^') {
        ctx.fillStyle = '#ff5f5a';
        ctx.beginPath();
        ctx.moveTo(x + 3, y + TILE_SIZE);
        ctx.lineTo(x + TILE_SIZE * 0.25, y + 10);
        ctx.lineTo(x + TILE_SIZE * 0.5, y + TILE_SIZE);
        ctx.lineTo(x + TILE_SIZE * 0.75, y + 10);
        ctx.lineTo(x + TILE_SIZE - 3, y + TILE_SIZE);
        ctx.closePath();
        ctx.fill();
      }
    }
  }

  // Exit portal
  const ex = sim.exitRect;
  const pulse = 0.75 + Math.sin(sim.runTime * 6) * 0.25;
  ctx.fillStyle = `rgba(95, 227, 166, ${0.22 * pulse})`;
  ctx.strokeStyle = '#5fe3a6';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(ex.x, ex.y, ex.w, ex.h, 6);
  ctx.fill();
  ctx.stroke();

  // Dash crystals
  sim.crystals.forEach(c => {
    ctx.save();
    ctx.translate(c.x, c.y + Math.sin(sim.runTime * 4 + c.x) * 3);
    ctx.globalAlpha = c.cooldown > 0 ? 0.25 : 1;
    ctx.fillStyle = '#4fc3f7';
    ctx.beginPath();
    ctx.moveTo(0, -9);
    ctx.lineTo(7, 0);
    ctx.lineTo(0, 9);
    ctx.lineTo(-7, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  });

  // Data shards
  sim.shards.forEach(s => {
    if (s.collected) return;
    ctx.save();
    ctx.translate(s.x, s.y + Math.cos(sim.runTime * 5 + s.x) * 3);
    ctx.fillStyle = '#ffb454';
    ctx.shadowColor = '#ffb454';
    ctx.shadowBlur = 8;
    ctx.beginPath();
    ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  });

  // Dash afterimages
  sim.afterimages.forEach(a => {
    ctx.fillStyle = `rgba(79, 195, 247, ${a.alpha * 0.5})`;
    ctx.fillRect(a.x, a.y, a.w, a.h);
  });

  // Player with squash & stretch
  const p = sim.player;
  const cx = p.x + p.w / 2;
  const by = p.y + p.h;
  const drawW = p.w * p.squashX;
  const drawH = p.h * p.squashY;

  ctx.fillStyle = p.canDash ? '#5fe3a6' : '#4fc3f7';
  ctx.beginPath();
  ctx.roundRect(cx - drawW / 2, by - drawH, drawW, drawH, 4);
  ctx.fill();

  // Visor facing direction
  ctx.fillStyle = '#0a0f0d';
  const eyeX = p.facing > 0 ? cx + drawW * 0.12 : cx - drawW * 0.36;
  ctx.fillRect(eyeX, by - drawH * 0.72, 6, 4);

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function CircuitJumper({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'won'>('running');
  const [paused, setPaused] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [stageName, setStageName] = useState(LEVELS[0].name);
  const [stageHint, setStageHint] = useState(LEVELS[0].hint);
  const [runTime, setRunTime] = useState(0);
  const [deaths, setDeaths] = useState(0);
  const [shards, setShards] = useState(0);
  const [bestTime, setBestTime] = useState(() => bestTimeStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']));
  const loopControlRef = useRef<{ hitstop: (s: number) => void } | null>(null);

  const createSim = () => {
    const sim = new CircuitJumperSim(0);
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('flash', color => rendererRef.current.flash(color, 0.14));
    sim.events.on('hitstop', seconds => loopControlRef.current?.hitstop(seconds));
    return sim;
  };

  const simRef = useRef<CircuitJumperSim | null>(null);
  if (simRef.current === null) {
    simRef.current = createSim();
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  useEffect(() => keysRef.current.attach(), []);

  useEffect(() => {
    const ensure = () => synth.ensure();
    window.addEventListener('keydown', ensure, { once: true });
    return () => window.removeEventListener('keydown', ensure);
  }, []);

  useEffect(() => {
    return bindKeys({
      p: () => {
        if (phase === 'running') setPaused(v => !v);
      },
      r: () => {
        if (phase === 'running' && !paused) simRef.current?.respawnPlayer(false);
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
      sim.input.left = keys.any('a', 'arrowleft');
      sim.input.right = keys.any('d', 'arrowright');
      sim.input.up = keys.any('w', 'arrowup');
      sim.input.down = keys.any('s', 'arrowdown');
      sim.input.jumpHeld = keys.any(' ', 'w', 'arrowup', 'z');
      sim.input.jumpJustPressed = keys.anyJustPressed(' ', 'w', 'arrowup', 'z');
      sim.input.dashJustPressed = keys.anyJustPressed('shift', 'x', 'k');

      sim.update(dt);
      rendererRef.current.frame(dt, ctx => drawPlatformer(ctx, sim), sim.camera);
      keys.endFrame();

      setStageIdx(sim.stageIndex);
      setStageName(sim.stageName);
      setStageHint(sim.stageHint);
      setRunTime(sim.runTime);
      setDeaths(sim.deaths);
      setShards(sim.shardsCollected);

      if (sim.status === 'won') {
        const prevBest = bestTimeStore.read(0);
        const finalTime = Number(sim.runTime.toFixed(2));
        if (prevBest === 0 || finalTime < prevBest) {
          bestTimeStore.write(finalTime);
          setBestTime(finalTime);
        }
        setPhase('won');
      }
    },
    { timeScale, onStats: setStats }
  );
  loopControlRef.current = loop;

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setStageIdx(0);
    setStageName(LEVELS[0].name);
    setStageHint(LEVELS[0].hint);
    setRunTime(0);
    setDeaths(0);
    setShards(0);
    setPaused(false);
    setPhase('running');
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="CIRCUIT JUMPER"
      subtitle="PRECISION TILEMAP PLATFORMER • AABB PHYSICS & CAMERA2D"
      icon={<Cpu className="w-6 h-6 text-[#ffb454]" />}
      maxWidthClass="max-w-[820px]"
      onExit={onExit}
      isMuted={isMuted}
      onToggleMute={() => setIsMuted(!isMuted)}
      isPaused={paused}
      onTogglePause={() => phase === 'running' && setPaused(v => !v)}
      showDebug={showDebug}
      onToggleDebug={() => setShowDebug(v => !v)}
      hud={
        <div className="grid grid-cols-5 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg col-span-2">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">
              Stage {stageIdx + 1}/{LEVELS.length}
            </div>
            <div className="font-mono text-base font-bold text-[#5fe3a6] mt-1 truncate">{stageName}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Time</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{runTime.toFixed(1)}s</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Deaths</div>
            <div className="font-mono text-xl font-bold text-[#ff5f5a] mt-0.5">{deaths}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">
              {bestTime > 0 ? `${bestTime.toFixed(1)}s` : '--'}
            </div>
          </div>
        </div>
      }
      footer={stageHint}
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${VIEW_WIDTH}px`, height: `${VIEW_HEIGHT}px` }}
      >
        <canvas
          ref={el => {
            if (el) rendererRef.current.attach(el, VIEW_WIDTH, VIEW_HEIGHT);
          }}
          className="absolute inset-0"
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'VEL', value: `${Math.round(sim.player.vx)},${Math.round(sim.player.vy)}` },
            { label: 'GROUND', value: sim.player.grounded ? 'YES' : 'AIR' },
            { label: 'SHARDS', value: shards },
            { label: 'PARTICLES', value: sim.particles.count }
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

        {phase === 'won' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/85 flex flex-col items-center justify-center gap-4">
            <Award className="w-10 h-10 text-[#5fe3a6] animate-bounce" />
            <div className="font-mono text-lg font-bold tracking-widest text-[#5fe3a6]">CIRCUIT CONQUERED</div>
            <div className="font-mono text-xs text-[#7f938c]">
              RUN TIME: <span className="text-[#ffb454] font-bold">{runTime.toFixed(2)}s</span> • DEATHS:{' '}
              <span className="text-[#ff5f5a] font-bold">{deaths}</span> • DATA SHARDS:{' '}
              <span className="text-[#5fe3a6] font-bold">{shards}</span>
            </div>
            <button
              onClick={restart}
              className="px-6 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              RUN AGAIN
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
