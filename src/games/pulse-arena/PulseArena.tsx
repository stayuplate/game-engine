import { useEffect, useRef, useState } from 'react';
import { Crosshair, RotateCcw, Sparkles, ZapOff } from 'lucide-react';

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
import { PULSE_STORAGE_KEY, UpgradeDef, VIEW_HEIGHT, VIEW_WIDTH } from './config';
import { PulseArenaSim } from './sim';

const synth = new Synth();

const sounds = {
  fire: () => synth.sweep(760, 290, 0.05, 0.018, 'square'),
  hit: () => synth.tone(540, 0.035, 0.014, 'triangle'),
  crit: () => synth.sweep(880, 1320, 0.08, 0.028, 'triangle'),
  kill: () =>
    synth.play([
      { freq: 260, endFreq: 95, dur: 0.12, vol: 0.03, type: 'sawtooth' },
      { freq: 0, dur: 0.1, vol: 0.025, type: 'noise', filterFreq: 1100 }
    ]),
  xp: () => synth.sweep(620, 920, 0.05, 0.016, 'sine'),
  levelUp: () =>
    synth.play([
      { freq: 440, dur: 0.09, vol: 0.04, type: 'triangle' },
      { freq: 660, dur: 0.09, vol: 0.04, type: 'triangle', delayMs: 80 },
      { freq: 880, dur: 0.16, vol: 0.045, type: 'triangle', delayMs: 160 }
    ]),
  dash: () => synth.sweep(240, 780, 0.12, 0.035, 'triangle'),
  nova: () =>
    synth.play([
      { freq: 980, endFreq: 160, dur: 0.3, vol: 0.04, type: 'sine' },
      { freq: 0, dur: 0.2, vol: 0.03, type: 'noise', filterFreq: 1800 }
    ]),
  hurt: () => synth.sweep(180, 75, 0.2, 0.05, 'sawtooth'),
  boss: () =>
    synth.play([
      { freq: 140, endFreq: 90, dur: 0.35, vol: 0.05, type: 'sawtooth' },
      { freq: 180, endFreq: 110, dur: 0.35, vol: 0.05, type: 'sawtooth', delayMs: 220 }
    ]),
  die: () =>
    synth.play([
      { freq: 200, endFreq: 55, dur: 0.55, vol: 0.06, type: 'sawtooth' },
      { freq: 0, dur: 0.45, vol: 0.05, type: 'noise', filterFreq: 550 }
    ])
};

const bestStore = new JsonStore<number>(PULSE_STORAGE_KEY);

function drawArena(ctx: CanvasRenderingContext2D, sim: PulseArenaSim): void {
  // Arena background grid (visible slice only)
  const step = 48;
  ctx.strokeStyle = 'rgba(36, 48, 43, 0.55)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= sim.width; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, sim.height);
  }
  for (let y = 0; y <= sim.height; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(sim.width, y);
  }
  ctx.stroke();

  // Outer perimeter wall
  ctx.strokeStyle = '#ffb454';
  ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, sim.width - 8, sim.height - 8);

  // XP Orbs
  sim.orbs.forEach(orb => {
    if (!sim.camera.isVisible(orb.x, orb.y, 20)) return;
    ctx.fillStyle = '#5fe3a6';
    ctx.beginPath();
    ctx.moveTo(orb.x, orb.y - 4.5);
    ctx.lineTo(orb.x + 4.5, orb.y);
    ctx.lineTo(orb.x, orb.y + 4.5);
    ctx.lineTo(orb.x - 4.5, orb.y);
    ctx.closePath();
    ctx.fill();
  });

  // Dash afterimages
  sim.afterimages.forEach(g => {
    ctx.save();
    ctx.translate(g.x, g.y);
    ctx.rotate(g.angle);
    ctx.globalAlpha = g.alpha * 0.5;
    ctx.strokeStyle = '#5fe3a6';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -9);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 9);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  });

  // Enemies
  sim.enemies.forEach(e => {
    if (!sim.camera.isVisible(e.x, e.y, e.radius + 20)) return;
    ctx.save();
    ctx.translate(e.x, e.y);

    if (e.chillTimer > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, e.radius + 4, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(125, 232, 255, 0.7)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
    ctx.beginPath();
    if (e.kind === 'boss') {
      for (let i = 0; i < 8; i++) {
        const r = i % 2 === 0 ? e.radius : e.radius * 0.62;
        const a = sim.elapsed * 1.4 + (i * Math.PI) / 4;
        if (i === 0) ctx.moveTo(Math.cos(a) * r, Math.sin(a) * r);
        else ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
      }
      ctx.closePath();
    } else if (e.kind === 'charger') {
      const a = Math.atan2(sim.player.y - e.y, sim.player.x - e.x);
      ctx.rotate(a);
      ctx.moveTo(e.radius, 0);
      ctx.lineTo(-e.radius, -e.radius * 0.75);
      ctx.lineTo(-e.radius * 0.4, 0);
      ctx.lineTo(-e.radius, e.radius * 0.75);
      ctx.closePath();
    } else if (e.kind === 'turret') {
      ctx.rect(-e.radius * 0.85, -e.radius * 0.85, e.radius * 1.7, e.radius * 1.7);
    } else {
      ctx.arc(0, 0, e.radius, 0, Math.PI * 2);
    }
    ctx.fill();

    // Enemy HP bar when damaged
    if (e.hp < e.maxHp) {
      const bw = e.radius * 2.2;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.fillRect(-bw / 2, -e.radius - 8, bw, 3);
      ctx.fillStyle = e.color;
      ctx.fillRect(-bw / 2, -e.radius - 8, bw * Math.max(0, e.hp / e.maxHp), 3);
    }
    ctx.restore();
  });

  // Orbital blades
  const p = sim.player;
  if (p.orbitals > 0) {
    const orbitR = 54;
    for (let i = 0; i < p.orbitals; i++) {
      const a = p.orbitalAngle + (i / p.orbitals) * Math.PI * 2;
      const ox = p.x + Math.cos(a) * orbitR;
      const oy = p.y + Math.sin(a) * orbitR;
      ctx.beginPath();
      ctx.arc(ox, oy, 7, 0, Math.PI * 2);
      ctx.fillStyle = '#5fe3a6';
      ctx.shadowColor = '#5fe3a6';
      ctx.shadowBlur = 10;
      ctx.fill();
      ctx.shadowBlur = 0;
    }
  }

  // Bullets
  sim.bullets.forEach(b => {
    if (!sim.camera.isVisible(b.x, b.y, 12)) return;
    ctx.beginPath();
    ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
    ctx.fillStyle = b.color;
    ctx.fill();
  });

  // Player
  const blink = p.invuln > 0 && Math.floor(p.invuln * 16) % 2 === 0;
  if (!blink) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#131a17';
    ctx.strokeStyle = '#5fe3a6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(15, 0);
    ctx.lineTo(-10, -10);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Aim laser dot
    ctx.fillStyle = '#ffb454';
    ctx.beginPath();
    ctx.arc(15, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Aim reticle in world space
  ctx.strokeStyle = 'rgba(255, 180, 84, 0.7)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.arc(sim.input.aimWorldX, sim.input.aimWorldY, 7, 0, Math.PI * 2);
  ctx.stroke();

  sim.particles.draw(ctx);
  sim.floatingText.draw(ctx);
}

export default function PulseArena({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'levelup' | 'lost'>('running');
  const [paused, setPaused] = useState(false);
  const [score, setScore] = useState(0);
  const [kills, setKills] = useState(0);
  const [hp, setHp] = useState(100);
  const [maxHp, setMaxHp] = useState(100);
  const [level, setLevel] = useState(1);
  const [xpRatio, setXpRatio] = useState(0);
  const [dashRatio, setDashRatio] = useState(1);
  const [upgrades, setUpgrades] = useState<UpgradeDef[]>([]);
  const [autoFire, setAutoFire] = useState(true);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);
  const [showDebug, setShowDebug] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [stats, setStats] = useState<LoopStats>({ fps: 60, frameMs: 16.6, elapsed: 0, timeScale: 1, paused: false });

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']));
  const pointerRef = useRef(new PointerTracker());
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const loopControlRef = useRef<{ hitstop: (s: number) => void } | null>(null);

  const createSim = () => {
    const sim = new PulseArenaSim();
    sim.autoFire = autoFire;
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('hitstop', seconds => loopControlRef.current?.hitstop(seconds));
    sim.events.on('flash', color => rendererRef.current.flash(color, 0.16));
    return sim;
  };

  const simRef = useRef<PulseArenaSim | null>(null);
  if (simRef.current === null) {
    simRef.current = createSim();
  }

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  useEffect(() => {
    if (simRef.current) simRef.current.autoFire = autoFire;
  }, [autoFire]);

  useEffect(() => keysRef.current.attach(), []);

  useEffect(() => {
    const el = canvasElRef.current;
    if (!el) return;
    return pointerRef.current.attach(el, VIEW_WIDTH, VIEW_HEIGHT);
  }, []);

  useEffect(() => {
    const ensure = () => synth.ensure();
    window.addEventListener('pointerdown', ensure, { once: true });
    window.addEventListener('keydown', ensure, { once: true });
    return () => {
      window.removeEventListener('pointerdown', ensure);
      window.removeEventListener('keydown', ensure);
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
      },
      '1': () => {
        if (phase === 'levelup' && upgrades[0]) selectUpgrade(upgrades[0]);
      },
      '2': () => {
        if (phase === 'levelup' && upgrades[1]) selectUpgrade(upgrades[1]);
      },
      '3': () => {
        if (phase === 'levelup' && upgrades[2]) selectUpgrade(upgrades[2]);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, upgrades]);

  const loop = useGameLoop(
    phase === 'running' && !paused,
    dt => {
      const sim = simRef.current;
      if (!sim) return;

      const keys = keysRef.current;
      const ptr = pointerRef.current;
      const worldAim = sim.camera.screenToWorld(ptr.x, ptr.y);

      sim.input.up = keys.any('w', 'arrowup');
      sim.input.down = keys.any('s', 'arrowdown');
      sim.input.left = keys.any('a', 'arrowleft');
      sim.input.right = keys.any('d', 'arrowright');
      sim.input.fire = ptr.down;
      sim.input.dash = keys.anyJustPressed(' ', 'shift');
      if (ptr.inside) {
        sim.input.aimWorldX = worldAim.x;
        sim.input.aimWorldY = worldAim.y;
      }

      sim.update(dt);
      rendererRef.current.frame(dt, ctx => drawArena(ctx, sim), sim.camera);
      keys.endFrame();
      ptr.endFrame();

      setScore(sim.score);
      setKills(sim.kills);
      setHp(sim.player.hp);
      setMaxHp(sim.player.maxHp);
      setLevel(sim.level);
      setXpRatio(Math.min(1, sim.xp / sim.xpToNext));
      setDashRatio(1 - sim.player.dashCooldown / sim.player.dashMaxCooldown);

      if (sim.status === 'levelup') {
        setUpgrades([...sim.pendingUpgrades]);
        setPhase('levelup');
      } else if (sim.status === 'lost') {
        if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
        setBest(prev => Math.max(prev, sim.score));
        setPhase('lost');
      }
    },
    { timeScale, onStats: setStats }
  );
  loopControlRef.current = loop;

  const selectUpgrade = (up: UpgradeDef) => {
    synth.ensure();
    simRef.current?.chooseUpgrade(up.id);
    setUpgrades([]);
    setPhase('running');
  };

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setKills(0);
    setHp(100);
    setMaxHp(100);
    setLevel(1);
    setXpRatio(0);
    setDashRatio(1);
    setUpgrades([]);
    setPaused(false);
    setPhase('running');
  };

  const sim = simRef.current;

  return (
    <GameShell
      title="PULSE ARENA"
      subtitle="TWIN-STICK ROGUELIKE • CAMERA2D & SPATIAL HASH"
      icon={<Crosshair className="w-6 h-6 text-[#ffb454]" />}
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
          onClick={() => setAutoFire(v => !v)}
          className={`font-mono text-[10px] px-2.5 py-2 border rounded-md bg-[#131a17] transition cursor-pointer ${
            autoFire ? 'border-[#5fe3a6] text-[#5fe3a6]' : 'border-[#24302b] text-[#7f938c]'
          }`}
        >
          AUTOFIRE: {autoFire ? 'ON' : 'OFF'}
        </button>
      }
      hud={
        <div className="grid grid-cols-5 gap-3">
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Score</div>
            <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">{score}</div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="flex justify-between text-[10px] text-[#7f938c] uppercase font-mono">
              <span>Hull</span>
              <span className={hp <= maxHp * 0.3 ? 'text-[#ff5f5a]' : 'text-[#5fe3a6]'}>
                {hp}/{maxHp}
              </span>
            </div>
            <div className="h-2 bg-[#0a0f0d] rounded mt-2 overflow-hidden border border-[#24302b]">
              <div
                className={`h-full transition-all ${hp <= maxHp * 0.3 ? 'bg-[#ff5f5a]' : 'bg-[#5fe3a6]'}`}
                style={{ width: `${(hp / maxHp) * 100}%` }}
              />
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="flex justify-between text-[10px] text-[#7f938c] uppercase font-mono">
              <span>Lvl {level}</span>
              <span className="text-[#4fc3f7]">{Math.round(xpRatio * 100)}%</span>
            </div>
            <div className="h-2 bg-[#0a0f0d] rounded mt-2 overflow-hidden border border-[#24302b]">
              <div className="h-full bg-[#4fc3f7]" style={{ width: `${xpRatio * 100}%` }} />
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="flex justify-between text-[10px] text-[#7f938c] uppercase font-mono">
              <span>Dash</span>
              <span className={dashRatio >= 0.99 ? 'text-[#5fe3a6]' : 'text-[#7f938c]'}>
                {dashRatio >= 0.99 ? 'READY' : '...'}
              </span>
            </div>
            <div className="h-2 bg-[#0a0f0d] rounded mt-2 overflow-hidden border border-[#24302b]">
              <div className="h-full bg-[#ffb454]" style={{ width: `${Math.max(0, Math.min(1, dashRatio)) * 100}%` }} />
            </div>
          </div>
          <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg">
            <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Best</div>
            <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{best}</div>
          </div>
        </div>
      }
      footer="WASD MOVE • MOUSE AIM • SPACE/SHIFT PHASE DASH • COLLECT XP TO DRAFT MODULES • P PAUSE"
    >
      <div
        className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto select-none"
        style={{ width: `${VIEW_WIDTH}px`, height: `${VIEW_HEIGHT}px` }}
      >
        <canvas
          ref={el => {
            canvasElRef.current = el;
            if (el) rendererRef.current.attach(el, VIEW_WIDTH, VIEW_HEIGHT);
          }}
          className="absolute inset-0 cursor-crosshair"
        />

        <DebugOverlay
          visible={showDebug}
          stats={stats}
          paused={paused}
          timeScale={timeScale}
          metrics={[
            { label: 'HOSTILES', value: sim.enemies.length },
            { label: 'BULLETS', value: sim.bullets.length },
            { label: 'PARTICLES', value: sim.particles.count },
            { label: 'CAM POS', value: `${Math.round(sim.camera.x)},${Math.round(sim.camera.y)}` }
          ]}
          onTogglePause={() => setPaused(v => !v)}
          onStepFrame={() => loop.stepOnce()}
          onChangeTimeScale={setTimeScale}
        />

        {/* Level-Up Draft Modal */}
        {phase === 'levelup' && (
          <div className="absolute inset-0 bg-[#0a0f0d]/88 flex flex-col items-center justify-center p-6 gap-4 z-20">
            <div className="flex items-center gap-2 font-mono text-base font-bold tracking-widest text-[#5fe3a6]">
              <Sparkles className="w-5 h-5" />
              SYSTEM LEVEL {level} — CHOOSE UPGRADE MODULE
            </div>
            <div className="grid grid-cols-3 gap-3 w-full max-w-[640px]">
              {upgrades.map((u, idx) => (
                <button
                  key={u.id}
                  onClick={() => selectUpgrade(u)}
                  className="text-left p-4 rounded-xl bg-[#131a17] border border-[#24302b] hover:border-[#ffb454] hover:bg-[#1a2320] transition flex flex-col gap-2 cursor-pointer"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-[#0a0f0d] border border-[#24302b] text-[#7f938c]">
                      [{idx + 1}] {u.tag}
                    </span>
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: u.color }} />
                  </div>
                  <div className="font-mono text-sm font-bold text-[#e6ece9]">{u.name}</div>
                  <div className="text-[11px] text-[#7f938c] leading-relaxed">{u.desc}</div>
                </button>
              ))}
            </div>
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
          <div className="absolute inset-0 bg-[#0a0f0d]/85 flex flex-col items-center justify-center gap-4">
            <ZapOff className="w-10 h-10 text-[#ff5f5a] animate-pulse" />
            <div className="font-mono text-lg font-bold tracking-widest text-[#ff5f5a]">HULL BREACHED</div>
            <div className="font-mono text-xs text-[#7f938c]">
              SCORE: <span className="text-[#ffb454] font-bold">{score}</span> • KILLS:{' '}
              <span className="text-[#5fe3a6] font-bold">{kills}</span> • LEVEL:{' '}
              <span className="text-[#4fc3f7] font-bold">{level}</span>
            </div>
            <button
              onClick={restart}
              className="px-6 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              REDEPLOY
            </button>
          </div>
        )}
      </div>
    </GameShell>
  );
}
