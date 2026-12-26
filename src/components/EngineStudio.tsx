import { useRef, useState, type MouseEvent } from 'react';
import { Layers, Sparkles, Volume2 } from 'lucide-react';

import { CanvasRenderer, FloatingTextSystem, ParticleSystem, Synth, useGameLoop } from '../engine';

const studioSynth = new Synth();

const SFX_PRESETS: { label: string; tag: string; color: string; play: () => void }[] = [
  {
    label: 'LASER SWEEP',
    tag: 'SWEEP',
    color: '#ffb454',
    play: () => studioSynth.sweep(980, 220, 0.14, 0.04, 'sawtooth')
  },
  {
    label: 'PLASMA BOOM',
    tag: 'NOISE + SUB',
    color: '#ff5f5a',
    play: () =>
      studioSynth.play([
        { freq: 160, endFreq: 48, dur: 0.3, vol: 0.055, type: 'sawtooth' },
        { freq: 0, dur: 0.28, vol: 0.05, type: 'noise', filterFreq: 750 }
      ])
  },
  {
    label: 'JUMP GLIDE',
    tag: 'TRIANGLE',
    color: '#5fe3a6',
    play: () => studioSynth.sweep(240, 620, 0.12, 0.04, 'triangle')
  },
  {
    label: 'CRYO NOVA',
    tag: 'FILTERED',
    color: '#4fc3f7',
    play: () =>
      studioSynth.play([
        { freq: 1100, endFreq: 180, dur: 0.28, vol: 0.04, type: 'sine' },
        { freq: 0, dur: 0.22, vol: 0.035, type: 'noise', filterFreq: 2000 }
      ])
  },
  {
    label: 'LEVEL UP',
    tag: 'ARPEGGIO',
    color: '#fff066',
    play: () =>
      studioSynth.play([
        { freq: 523, dur: 0.09, vol: 0.04, type: 'triangle' },
        { freq: 659, dur: 0.09, vol: 0.04, type: 'triangle', delayMs: 80 },
        { freq: 784, dur: 0.11, vol: 0.045, type: 'triangle', delayMs: 160 },
        { freq: 1046, dur: 0.22, vol: 0.05, type: 'triangle', delayMs: 250 }
      ])
  },
  {
    label: 'EMP PULSE',
    tag: 'SQUARE',
    color: '#c77dff',
    play: () => studioSynth.sweep(740, 120, 0.22, 0.04, 'square')
  }
];

const MODULE_GROUPS = [
  {
    group: 'CORE RUNTIME',
    items: [
      { name: 'GameLoop', desc: 'Variable or fixed-step rAF loop with timeScale, hitstop, pause, stepOnce & FPS telemetry' },
      { name: 'EventEmitter', desc: 'Typed pub/sub bus with on, once, off and snapshot-safe emission' },
      { name: 'Scheduler', desc: 'Sim-time one-shot and repeating timers with cancel handles' },
      { name: 'ObjectPool / StateMachine / TweenManager', desc: 'Zero-GC pooling, typed FSMs, and sim-time eased tweens' }
    ]
  },
  {
    group: 'MATH, PHYSICS & PATHFINDING',
    items: [
      { name: 'Vec2 & Math', desc: 'Vector algebra, damp(), lerpAngle(), remap(), wrap(), clamp()' },
      { name: 'SeededRng', desc: 'Deterministic Mulberry32 PRNG with string seed hashing & fork()' },
      { name: 'Collision & SpatialHash', desc: 'AABB MTV resolve, circle-vs-rect, segment raycast & O(1) spatial hash grid' },
      { name: 'Grid, A* & Raycast', desc: 'GridPath waypoints, A* findPath(), BFS floodFill(), and DDA raycastGrid()' }
    ]
  },
  {
    group: 'RENDER, FX, AUDIO & INPUT',
    items: [
      { name: 'CanvasRenderer & Camera2D', desc: 'HiDPI DPR scaling, smooth follow, zoom, bounds clamping, recoil & screen flash' },
      { name: 'ParticleSystem & FloatingText', desc: 'Pooled bursts/sparks/rings + rising damage/score popups' },
      { name: 'Synth Audio', desc: 'Zero-asset Web Audio oscillator tones, pitch sweeps & filtered noise bursts' },
      { name: 'KeyTracker & PointerTracker', desc: 'Held + edge-triggered keys with blur reset, logical canvas pointer coords & JsonStore' }
    ]
  }
];

type BurstMode = 'sparks' | 'explosion' | 'ring' | 'fountain';

export function EngineStudio() {
  const [burstMode, setBurstMode] = useState<BurstMode>('sparks');
  const [particleCount, setParticleCount] = useState(0);

  const rendererRef = useRef(new CanvasRenderer());
  const particlesRef = useRef(new ParticleSystem(500));
  const textRef = useRef(new FloatingTextSystem());

  const W = 420;
  const H = 200;

  useGameLoop(true, dt => {
    const ps = particlesRef.current;
    const ft = textRef.current;
    ps.update(dt);
    ft.update(dt);
    setParticleCount(ps.count);

    rendererRef.current.frame(dt, ctx => {
      // Subtle grid backdrop
      ctx.strokeStyle = 'rgba(36, 48, 43, 0.5)';
      ctx.lineWidth = 1;
      for (let x = 0; x <= W; x += 28) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 0; y <= H; y += 28) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }
      ps.draw(ctx);
      ft.draw(ctx);
    });
  });

  const triggerAt = (x: number, y: number) => {
    const ps = particlesRef.current;
    const ft = textRef.current;
    studioSynth.ensure();

    if (burstMode === 'sparks') {
      ps.burst({ x, y, count: 22, color: ['#ffb454', '#fff066', '#5fe3a6'], speedMin: 60, speedMax: 210, shape: 'spark' });
      ft.spawn({ x, y: y - 10, text: 'CRIT 94!', color: '#fff066', size: 12 });
      studioSynth.sweep(820, 320, 0.08, 0.025, 'triangle');
    } else if (burstMode === 'explosion') {
      ps.burst({ x, y, count: 32, color: ['#ff5f5a', '#ffb454', '#e6ece9'], speedMin: 40, speedMax: 220, shape: 'square', gravity: 240 });
      ps.ring(x, y, '#ff5f5a', 6, 56, 0.35);
      rendererRef.current.shake(10);
      rendererRef.current.flash('#ff5f5a', 0.12);
      ft.spawn({ x, y: y - 12, text: 'BLAST', color: '#ff5f5a', size: 13 });
      studioSynth.noise(0.18, 0.035, 900);
    } else if (burstMode === 'ring') {
      ps.ring(x, y, '#4fc3f7', 5, 78, 0.45);
      ps.burst({ x, y, count: 14, color: '#4fc3f7', speedMin: 30, speedMax: 120 });
      ft.spawn({ x, y: y - 10, text: 'NOVA', color: '#4fc3f7', size: 12 });
      studioSynth.sweep(960, 220, 0.18, 0.03, 'sine');
    } else {
      ps.burst({
        x,
        y,
        count: 26,
        color: ['#5fe3a6', '#4fc3f7', '#ffb454'],
        angleMin: -Math.PI * 0.85,
        angleMax: -Math.PI * 0.15,
        speedMin: 120,
        speedMax: 260,
        gravity: 420,
        drag: 0.4
      });
      ft.spawn({ x, y: y - 12, text: '+100 XP', color: '#5fe3a6', size: 12 });
      studioSynth.sweep(360, 740, 0.11, 0.025, 'triangle');
    }
  };

  const handleCanvasClick = (e: MouseEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * W;
    const y = ((e.clientY - rect.top) / rect.height) * H;
    triggerAt(x, y);
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Interactive Sandbox + Synth Pad */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#131a17] border border-[#24302b] rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="font-mono text-xs font-bold text-[#ffb454] flex items-center gap-1.5 tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              FX & SHAKE SANDBOX
            </div>
            <span className="font-mono text-[10px] text-[#7f938c]">ACTIVE: {particleCount}</span>
          </div>

          <div className="flex gap-1.5">
            {(['sparks', 'explosion', 'ring', 'fountain'] as BurstMode[]).map(mode => (
              <button
                key={mode}
                onClick={() => setBurstMode(mode)}
                className={`flex-1 py-1 rounded border font-mono text-[10px] uppercase transition cursor-pointer ${
                  burstMode === mode
                    ? 'border-[#ffb454] text-[#ffb454] bg-[#ffb454]/15 font-bold'
                    : 'border-[#24302b] text-[#7f938c] hover:text-[#e6ece9]'
                }`}
              >
                {mode}
              </button>
            ))}
          </div>

          <div className="relative rounded-lg overflow-hidden border border-[#24302b] bg-[#0a0f0d] mx-auto w-full">
            <canvas
              ref={el => {
                if (el) rendererRef.current.attach(el, W, H);
              }}
              onClick={handleCanvasClick}
              className="block w-full h-auto cursor-crosshair"
            />
            <div className="absolute bottom-2 inset-x-0 text-center font-mono text-[9px] text-[#7f938c] pointer-events-none">
              CLICK ANYWHERE TO EMIT POOLED PARTICLES & POPUPS
            </div>
          </div>
        </div>

        <div className="bg-[#131a17] border border-[#24302b] rounded-xl p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="font-mono text-xs font-bold text-[#5fe3a6] flex items-center gap-1.5 tracking-wider">
              <Volume2 className="w-3.5 h-3.5" />
              PROCEDURAL SYNTH PAD
            </div>
            <span className="font-mono text-[10px] text-[#7f938c]">ZERO AUDIO FILES</span>
          </div>

          <div className="grid grid-cols-2 gap-2 flex-1">
            {SFX_PRESETS.map(preset => (
              <button
                key={preset.label}
                onClick={() => {
                  studioSynth.ensure();
                  preset.play();
                }}
                className="p-3 rounded-lg bg-[#0a0f0d] border border-[#24302b] hover:border-[#ffb454] text-left transition flex flex-col justify-between cursor-pointer active:scale-[0.98]"
              >
                <span className="font-mono text-[9px] text-[#7f938c]">{preset.tag}</span>
                <span className="font-mono text-xs font-bold mt-1" style={{ color: preset.color }}>
                  ▶ {preset.label}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Module Catalog */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {MODULE_GROUPS.map(group => (
          <div key={group.group} className="bg-[#131a17] border border-[#24302b] rounded-xl p-4 flex flex-col gap-3">
            <div className="font-mono text-[10px] font-bold text-[#ffb454] tracking-widest flex items-center gap-1.5 border-b border-[#24302b] pb-2">
              <Layers className="w-3.5 h-3.5" />
              {group.group}
            </div>
            <div className="flex flex-col gap-2.5">
              {group.items.map(item => (
                <div key={item.name}>
                  <div className="font-mono text-xs font-bold text-[#e6ece9]">{item.name}</div>
                  <div className="text-[11px] text-[#7f938c] leading-snug mt-0.5">{item.desc}</div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
