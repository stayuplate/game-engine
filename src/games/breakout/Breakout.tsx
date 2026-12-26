import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { Award, Gamepad2, RotateCcw, ZapOff } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, KeyTracker, LoopStats, Synth, useGameLoop } from '../../engine';
import { DebugOverlay } from '../../components/DebugOverlay';
import { GameShell } from '../../components/GameShell';
import { BreakoutSim, BRICK_ROWS, PowerUpKind, STAGE_COUNT } from './sim';

const ROW_COLORS = ['#ff5f5a', '#ffb454', '#fff066', '#5fe3a6', '#4fc3f7'];
const POWERUP_STYLE: Record<PowerUpKind, { color: string; label: string }> = {
  multiball: { color: '#ffb454', label: 'M' },
  wide: { color: '#5fe3a6', label: 'W' },
  slow: { color: '#4fc3f7', label: 'S' },
  life: { color: '#ff5fa8', label: '+' }
};

const synth = new Synth();

const sounds = {
  paddle: () => synth.sweep(200, 320, 0.06, 0.03, 'square'),
  wall: () => synth.tone(340, 0.04, 0.015, 'sine'),
  launch: () => synth.sweep(240, 480, 0.1, 0.03, 'triangle'),
  powerup: () =>
    synth.play([
      { freq: 440, dur: 0.06, vol: 0.035, type: 'triangle' },
      { freq: 660, dur: 0.08, vol: 0.035, type: 'triangle', delayMs: 55 },
      { freq: 880, dur: 0.1, vol: 0.035, type: 'triangle', delayMs: 110 }
    ]),
  stageClear: () =>
    synth.play([
      { freq: 523, dur: 0.1, vol: 0.04, type: 'triangle' },
      { freq: 659, dur: 0.1, vol: 0.04, type: 'triangle', delayMs: 90 },
      { freq: 784, dur: 0.2, vol: 0.045, type: 'triangle', delayMs: 180 }
    ]),
  loseLife: () => synth.sweep(200, 80, 0.3, 0.05, 'sawtooth'),
  lose: () =>
    synth.play([
      { freq: 160, endFreq: 65, dur: 0.55, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.3, vol: 0.04, type: 'noise', filterFreq: 500 }
    ]),
  win: () =>
    synth.play([
      { freq: 660, dur: 0.15, vol: 0.05, type: 'triangle' },
      { freq: 880, dur: 0.25, vol: 0.05, type: 'triangle', delayMs: 150 }
    ]),
  brick: (row: number) => synth.tone(440 + (BRICK_ROWS - row) * 60, 0.07, 0.03, 'triangle')
};

const bestStore = new JsonStore<number>('engine-breakout-best-v1');

function drawBreakout(ctx: CanvasRenderingContext2D, sim: BreakoutSim): void {
  // Bricks
  sim.bricks.forEach(brick => {
    if (!brick.alive) return;
    ctx.fillStyle = ROW_COLORS[brick.row % ROW_COLORS.length];
    ctx.fillRect(brick.x, brick.y, brick.w, brick.h);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
    ctx.fillRect(brick.x, brick.y + brick.h - 3, brick.w, 3);
    if (brick.hp > 1) {
      ctx.strokeStyle = '#e6ece9';
      ctx.lineWidth = brick.hp >= 3 ? 2 : 1;
      ctx.strokeRect(brick.x + 1, brick.y + 1, brick.w - 2, brick.h - 2);
    }
  });

  // Power-ups
  sim.powerUps.forEach(pu => {
    const st = POWERUP_STYLE[pu.kind];
    ctx.fillStyle = '#0a0f0d';
    ctx.strokeStyle = st.color;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(pu.x - 10, pu.y - 8, 20, 16, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = st.color;
    ctx.font = 'bold 11px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(st.label, pu.x, pu.y + 0.5);
  });

  // Paddle
  const p = sim.paddle;
  ctx.fillStyle = '#ffb454';
  ctx.beginPath();
  ctx.roundRect(p.x - p.w / 2, p.y - p.h / 2, p.w, p.h, 4);
  ctx.fill();

  // Balls
  sim.balls.forEach(ball => {
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r, 0, Math.PI * 2);
    ctx.fillStyle = '#e6ece9';
    ctx.shadowColor = '#e6ece9';
    ctx.shadowBlur = 8;
    ctx.fill();
    ctx.shadowBlur = 0;
  });

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function Breakout({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'won' | 'lost'>('running');
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [stage, setStage] = useState(1);
  const [stuck, setStuck] = useState(true);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker(['arrowleft', 'arrowright', ' ']));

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

  useEffect(() => keysRef.current.attach(), []);

  const loop = useGameLoop(
    phase === 'running' && !paused,
    dt => {
      const sim = simRef.current;
      if (!sim) return;

      const keys = keysRef.current;
      sim.input.left = keys.any('arrowleft', 'a');
      sim.input.right = keys.any('arrowright', 'd');

      sim.update(dt);
      rendererRef.current.frame(dt, ctx => drawBreakout(ctx, sim));
      keys.endFrame();

      setScore(sim.score);
      setLives(sim.lives);
      setStage(sim.stage);
      setStuck(sim.balls.every(b => b.stuck));

      if (sim.status !== 'running') {
        if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
        setBest(prev => Math.max(prev, sim.score));
        setPhase(sim.status);
      }
    },
    { timeScale, onStats: setStats }
  );

  const launch = () => {
    synth.ensure();
    if (!paused) simRef.current?.launch();
  };

  useEffect(() => {
    return bindKeys({
      ' ': () => {
        if (phase === 'running') launch();
      },
      p: () => {
        if (phase === 'running') setPaused(v => !v);
      },
      f3: e => {
        e.preventDefault();
        setShowDebug(v => !v);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, paused]);

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setLives(3);
    setStage(1);
    setStuck(true);
    setPaused(false);
    setPhase('running');
  };

  const handleMouseMove = (e: MouseEvent<HTMLCanvasElement>) => {
    const sim = simRef.current;
    if (!sim || paused) return;
    const rect = e.currentTarget.getBoundingClientRect();
    sim.movePaddle(((e.clientX - rect.left) / rect.width) * sim.width);
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="CORE BREAKER"
      subtitle="MULTI-STAGE BREAKOUT • POWER-UPS & PARTICLES"
      icon={<Gamepad2 className="w-6 h-6 text-[#ffb454]" />}
      onExit={onExit}
      isMuted={isMuted}
      onToggleMute={() => setIsMuted(!isMuted)}
      isPaused={paused}
      onTogglePause={() => phase === 'running' && setPaused(v => !v)}
      showDebug={showDebug}
      onToggleDebug={() => setShowDebug(v => !v)}
      hud={
        <div className="grid grid-cols-4 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Score</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{score}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Stage</div>
            <div className="font-mono text-xl font-bold text-[#5fe3a6] mt-0.5">
              {stage}/{STAGE_COUNT}
            </div>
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
      }
      footer="MOUSE OR A/D TO STEER • SPACE LAUNCH • P PAUSE • CATCH FALLING MODULES (M/W/S/+)"
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${sim.width}px`, height: `${sim.height}px` }}
      >
        <canvas
          ref={el => {
            if (el) rendererRef.current.attach(el, sim.width, sim.height);
          }}
          className="absolute inset-0 cursor-none"
          onMouseMove={handleMouseMove}
          onClick={launch}
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'BALLS', value: sim.balls.length },
            { label: 'BRICKS', value: sim.bricks.filter(b => b.alive).length },
            { label: 'PARTICLES', value: sim.particles.count }
          ]}
          onTogglePause={() => setPaused(v => !v)}
          onStepFrame={() => loop.stepOnce()}
          onChangeTimeScale={setTimeScale}
        />

        {phase === 'running' && stuck && !paused && (
          <div className="absolute inset-x-0 bottom-16 text-center font-mono text-xs text-[#7f938c] pointer-events-none animate-pulse">
            CLICK OR PRESS SPACE TO LAUNCH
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

        {phase !== 'running' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/80 flex flex-col items-center justify-center gap-4">
            {phase === 'won' ? (
              <Award className="w-10 h-10 text-[#5fe3a6] animate-bounce" />
            ) : (
              <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
            )}
            <div className={`font-mono text-lg font-bold tracking-widest ${phase === 'won' ? 'text-[#5fe3a6]' : 'text-[#ff5f5a]'}`}>
              {phase === 'won' ? 'ALL STAGES CLEARED' : 'SIGNAL LOST'}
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
    </GameShell>
  );
}
