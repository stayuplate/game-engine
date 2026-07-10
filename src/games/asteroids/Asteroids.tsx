import { useEffect, useRef, useState } from 'react';
import { Rocket, RotateCcw, Volume2, VolumeX, ZapOff } from 'lucide-react';

import { CanvasRenderer, JsonStore, KeyTracker, Synth, useGameLoop } from '../../engine';
import { AsteroidsSim } from './sim';

const synth = new Synth();

const sounds = {
  fire: () => synth.tone(820, 0.06, 0.02, 'square'),
  explodeBig: () => synth.tone(140, 0.3, 0.05, 'sawtooth'),
  explodeSmall: () => synth.tone(260, 0.15, 0.04, 'sawtooth'),
  die: () =>
    synth.play([
      { freq: 180, dur: 0.3, vol: 0.06, type: 'sawtooth' },
      { freq: 90, dur: 0.4, vol: 0.06, type: 'sawtooth', delayMs: 120 }
    ]),
  wave: () =>
    synth.play([
      { freq: 440, dur: 0.12, vol: 0.04, type: 'triangle' },
      { freq: 660, dur: 0.15, vol: 0.04, type: 'triangle', delayMs: 110 }
    ])
};

const bestStore = new JsonStore<number>('engine-asteroids-best-v1');

function drawAsteroids(ctx: CanvasRenderingContext2D, sim: AsteroidsSim): void {
  // Rocks: jagged stroked polygons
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

  // Bullets
  ctx.fillStyle = '#fff066';
  sim.bullets.forEach(b => {
    ctx.beginPath();
    ctx.arc(b.x, b.y, 2, 0, Math.PI * 2);
    ctx.fill();
  });

  // Ship (blinks while invulnerable)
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
      ctx.lineTo(-11 - Math.random() * 5, 0);
      ctx.lineTo(-5, 3);
      ctx.strokeStyle = '#ffb454';
      ctx.stroke();
    }

    ctx.restore();
  }
}

export default function Asteroids({ onExit }: { onExit?: () => void }) {
  const [phase, setPhase] = useState<'running' | 'lost'>('running');
  const [score, setScore] = useState(0);
  const [lives, setLives] = useState(3);
  const [wave, setWave] = useState(1);
  const [best, setBest] = useState(() => bestStore.read(0));
  const [isMuted, setIsMuted] = useState(false);

  const rendererRef = useRef(new CanvasRenderer());
  const keysRef = useRef(new KeyTracker([' ', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright']));

  const createSim = () => {
    const sim = new AsteroidsSim();
    sim.events.on('sound', name => sounds[name]());
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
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

  // Poke the audio context once on any interaction (browser autoplay policy).
  useEffect(() => {
    const ensure = () => synth.ensure();
    window.addEventListener('keydown', ensure, { once: true });
    window.addEventListener('pointerdown', ensure, { once: true });
    return () => {
      window.removeEventListener('keydown', ensure);
      window.removeEventListener('pointerdown', ensure);
    };
  }, []);

  useGameLoop(phase === 'running', dt => {
    const sim = simRef.current;
    if (!sim) return;

    // Held keys -> continuous controls
    const keys = keysRef.current;
    sim.input.left = keys.any('arrowleft', 'a');
    sim.input.right = keys.any('arrowright', 'd');
    sim.input.thrust = keys.any('arrowup', 'w');
    sim.input.fire = keys.any(' ', 'enter');

    sim.update(dt);
    rendererRef.current.frame(dt, ctx => drawAsteroids(ctx, sim));

    setScore(sim.score);
    setLives(sim.lives);
    setWave(sim.wave);

    if (sim.status === 'lost') {
      if (sim.score > bestStore.read(0)) bestStore.write(sim.score);
      setBest(prev => Math.max(prev, sim.score));
      setPhase('lost');
    }
  });

  const restart = () => {
    synth.ensure();
    simRef.current = createSim();
    setScore(0);
    setLives(3);
    setWave(1);
    setPhase('running');
  };

  const sim = simRef.current;

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[800px] w-full mx-auto px-4 py-8 flex flex-col justify-center gap-6">
        {/* --- HEADER --- */}
        <header className="border-b border-[#24302b] pb-4 flex items-center justify-between">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              <Rocket className="w-6 h-6 text-[#ffb454]" />
              VOID DRIFTER
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
              ENGINE DEMO • ASTEROIDS PROTOCOL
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
        <div className="grid grid-cols-4 gap-3">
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
            className="absolute inset-0"
          />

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

        {/* --- FOOTER --- */}
        <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 select-none">
          ← → ROTATE • ↑ THRUST • SPACE FIRE • BIG ROCKS SPLIT
        </footer>
      </div>
    </div>
  );
}
