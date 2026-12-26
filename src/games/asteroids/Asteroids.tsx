import { useEffect, useRef, useState } from 'react';
import { Rocket, RotateCcw, ZapOff } from 'lucide-react';

import { bindKeys, CanvasRenderer, JsonStore, KeyTracker, LoopStats, Synth, useGameLoop } from '../../engine';
import { DebugOverlay } from '../../components/DebugOverlay';
import { GameShell } from '../../components/GameShell';
import { AsteroidsSim } from './sim';

const synth = new Synth();

const sounds = {
  fire: () => synth.sweep(920, 320, 0.06, 0.022, 'square'),
  saucerFire: () => synth.sweep(560, 220, 0.1, 0.025, 'sawtooth'),
  dash: () => synth.sweep(220, 760, 0.14, 0.035, 'triangle'),
  explodeBig: () =>
    synth.play([
      { freq: 160, endFreq: 55, dur: 0.28, vol: 0.05, type: 'sawtooth' },
      { freq: 0, dur: 0.25, vol: 0.045, type: 'noise', filterFreq: 680 }
    ]),
  explodeSmall: () =>
    synth.play([
      { freq: 280, endFreq: 110, dur: 0.14, vol: 0.035, type: 'sawtooth' },
      { freq: 0, dur: 0.12, vol: 0.03, type: 'noise', filterFreq: 1200 }
    ]),
  die: () =>
    synth.play([
      { freq: 200, endFreq: 70, dur: 0.45, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.4, vol: 0.055, type: 'noise', filterFreq: 500 }
    ]),
  wave: () =>
    synth.play([
      { freq: 440, dur: 0.12, vol: 0.04, type: 'triangle' },
      { freq: 660, dur: 0.15, vol: 0.04, type: 'triangle', delayMs: 110 }
    ])
};

const bestStore = new JsonStore<number>('engine-asteroids-best-v1');

function drawAsteroids(ctx: CanvasRenderingContext2D, sim: AsteroidsSim): void {
  // Starfield backdrop
  sim.stars.forEach(s => {
    ctx.fillStyle = `rgba(230, 236, 233, ${s.alpha})`;
    ctx.fillRect(s.x, s.y, s.size, s.size);
  });

  // Rocks
  ctx.strokeStyle = '#9aa3ad';
  ctx.lineWidth = 1.5;
  sim.asteroids.forEach(a => {
    ctx.beginPath();
    a.shape.forEach((mult, i) => {
      const angle = a.rotation + (i / a.shape.length) * Math.PI * 2;
      const px = a.x + Math.cos(angle) * a.radius * mult;
      const py = a.y + Math.sin(angle) * a.radius * mult;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.closePath();
    ctx.stroke();
  });

  // Hunter saucer
  if (sim.saucer) {
    const s = sim.saucer;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.strokeStyle = '#ff5fa8';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(7, -6);
    ctx.lineTo(14, 0);
    ctx.lineTo(7, 6);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-14, 0);
    ctx.lineTo(14, 0);
    ctx.stroke();
    ctx.restore();
  }

  // Bullets
  sim.bullets.forEach(b => {
    ctx.fillStyle = b.fromEnemy ? '#ff5fa8' : '#fff066';
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.fromEnemy ? 2.8 : 2.2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Ship
  const ship = sim.ship;
  const blinking = sim.invulnTimer > 0 && Math.floor(sim.invulnTimer * 10) % 2 === 0;
  if (!blinking) {
    ctx.save();
    ctx.translate(ship.x, ship.y);
    ctx.rotate(ship.angle);

    ctx.beginPath();
    ctx.moveTo(12, 0);
    ctx.lineTo(-8, -8);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-8, 8);
    ctx.closePath();
    ctx.strokeStyle = '#5fe3a6';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (sim.input.thrust) {
      ctx.beginPath();
      ctx.moveTo(-5, -3);
      ctx.lineTo(-12 - Math.random() * 6, 0);
      ctx.lineTo(-5, 3);
      ctx.strokeStyle = '#ffb454';
      ctx.stroke();
    }

    ctx.restore();
  }

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function Asteroids({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'lost'>('running');
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const [dashReady, setDashReady] = useState(true);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']));
  const loopControlRef = useRef<{ hitstop: (s: number) => void } | null>(null);

  const createSim = () => {
    const sim = new AsteroidsSim();
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
    sim.events.on('hitstop', seconds => loopControlRef.current?.hitstop(seconds));
    return sim;
  };

  const simRef = useRef<AsteroidsSim | null>(null);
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
    window.addEventListener('pointerdown', ensure, { once: true });
    return () => {
      window.removeEventListener('keydown', ensure);
      window.removeEventListener('pointerdown', ensure);
    };
  }, []);

  useEffect(() => {
    return bindKeys({
      p: () => {
        if (phase === 'running') setPaused(v => !v);
      },
      f3: e => {
        e.preventDefault();
        setShowDebug(v => !v);
      }
    });
  }, [phase]);

  const loop = useGameLoop(
    phase === 'running' && !paused,
    dt => {
      const sim = simRef.current;
      if (!sim) return;

      const keys = keysRef.current;
      sim.input.left = keys.any('arrowleft', 'a');
      sim.input.right = keys.any('arrowright', 'd');
      sim.input.thrust = keys.any('arrowup', 'w');
      sim.input.fire = keys.any(' ', 'enter');
      sim.input.dash = keys.anyJustPressed('shift');

      sim.update(dt);
      rendererRef.current.frame(dt, ctx => drawAsteroids(ctx, sim));
      keys.endFrame();

      setScore(sim.score);
      setLives(sim.lives);
      setWave(sim.wave);
      setDashReady(sim.dashCooldown <= 0);

      if (sim.status === 'lost') {
        if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
        setBest(prev => Math.max(prev, sim.score));
        setPhase('lost');
      }
    },
    { timeScale, onStats: setStats }
  );
  loopControlRef.current = loop;

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setLives(3);
    setWave(1);
    setDashReady(true);
    setPaused(false);
    setPhase('running');
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="VOID DRIFTER"
      subtitle="INERTIA SPACE SHOOTER • HUNTERS & PHASE DASH"
      icon={<Rocket className="w-6 h-6 text-[#ffb454]" />}
      onExit={onExit}
      isMuted={isMuted}
      onToggleMute={() => setIsMuted(!isMuted)}
      isPaused={paused}
      onTogglePause={() => phase === 'running' && setPaused(v => !v)}
      showDebug={showDebug}
      onToggleDebug={() => setShowDebug(v => !v)}
      hud={
        <div className="grid grid-cols-5 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Score</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{score}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Wave</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{wave}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Ships</div>
            <div className={`font-mono text-xl font-bold mt-0.5 ${lives <= 1 ? 'text-[#ff5f5a]' : 'text-[#5fe3a6]'}`}>
              {'▲'.repeat(Math.max(0, lives))}
              <span className="text-[#24302b]">{'▲'.repeat(Math.max(0, 3 - lives))}</span>
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Dash</div>
            <div className={`font-mono text-sm font-bold mt-1.5 ${dashReady ? 'text-[#5fe3a6]' : 'text-[#7f938c]'}`}>
              {dashReady ? 'READY' : 'RECHARGING'}
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{best}</div>
          </div>
        </div>
      }
      footer="← → ROTATE • ↑ THRUST • SPACE FIRE • SHIFT PHASE DASH • P PAUSE"
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${sim.width}px`, height: `${sim.height}px` }}
      >
        <canvas
          ref={el => {
            if (el) rendererRef.current.attach(el, sim.width, sim.height);
          }}
          className="absolute inset-0"
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'ROCKS', value: sim.asteroids.length },
            { label: 'HUNTER', value: sim.saucer ? 'ACTIVE' : 'IDLE' },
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

        {phase === 'lost' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/80 flex flex-col items-center justify-center gap-4">
            <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
            <div className="font-mono text-lg font-bold tracking-widest text-[#ff5f5a]">DRIFT TERMINATED</div>
            <div className="font-mono text-xs text-[#7f938c]">
              FINAL SCORE: <span className="text-[#ffb454] font-bold">{score}</span> • WAVE:{' '}
              <span className="text-[#e6ece9] font-bold">{wave}</span>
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
