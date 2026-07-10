import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  ArrowRight,
  Award,
  Bomb,
  Crosshair,
  FlaskConical,
  Play,
  Plus,
  Radio,
  RotateCcw,
  Rocket,
  Snowflake,
  Sun,
  Target,
  Trash2,
  Trophy,
  Volume2,
  VolumeX,
  Zap,
  ZapOff,
  type LucideIcon
} from 'lucide-react';

import { bindKeys, CanvasRenderer, useGameLoop } from '../../engine';
import { ABILITIES, COLS, DIFFICULTY, ECONOMY, FLYING_PATH, LANES, MAX_WAVES, ROWS, TOWER_DEFS } from './config';
import { highscores } from './highscores';
import { airPath, grid, groundPaths, PATH_TILES } from './paths';
import { drawScene } from './render';
import { sfx, synth } from './sfx';
import { TdSim } from './sim';
import { AbilityType, DifficultyType, Tower, TowerType } from './types';

const TOWER_ICONS: Record<TowerType, LucideIcon> = {
  blaster: Target,
  pulse: Sun,
  sniper: Crosshair,
  frost: Snowflake,
  chain: Zap,
  poison: FlaskConical,
  beacon: Radio
};

function TowerGlyph({ type, className = 'w-4 h-4', color }: { type: TowerType; className?: string; color?: string }) {
  const Icon = TOWER_ICONS[type];
  return <Icon className={className} style={color ? { color } : undefined} />;
}

const SHOP_HOTKEYS: Record<string, TowerType> = {
  q: 'blaster',
  w: 'pulse',
  e: 'sniper',
  r: 'frost',
  t: 'chain',
  y: 'poison',
  u: 'beacon'
};

// Spawn/exit rows for the pulsing edge markers, derived from the lane data.
const ENTRY_ROWS = new Set([LANES.A[0].row, LANES.B[0].row, FLYING_PATH[0].row]);
const EXIT_ROWS = new Set([
  LANES.A[LANES.A.length - 1].row,
  LANES.B[LANES.B.length - 1].row,
  FLYING_PATH[FLYING_PATH.length - 1].row
]);

const upgradeCost = (t: Tower) => Math.round(TOWER_DEFS[t.type].cost * ECONOMY.upgradeCostFactor * t.level);
const sellRefund = (t: Tower) => Math.round(t.totalInvested * ECONOMY.sellRefundRate);

type Screen = 'select' | 'playing' | 'game_over' | 'victory';

export default function TowerDefense({ onExit }: { onExit?: () => void }) {
  const [screen, setScreen] = useState<Screen>('select');
  const [difficulty, setDifficulty] = useState<DifficultyType>('normal');
  const [isMuted, setIsMuted] = useState(false);
  const [best, setBest] = useState<Record<DifficultyType, number>>({ easy: 0, normal: 0, hard: 0 });

  // HUD mirrors of sim state, synced once per frame from the game loop.
  const [gold, setGold] = useState(0);
  const [lives, setLives] = useState(0);
  const [wave, setWave] = useState(0);
  const [waveActive, setWaveActive] = useState(false);
  const [enemyCount, setEnemyCount] = useState(0);
  const [airstrikeCooldown, setAirstrikeCooldown] = useState(0);
  const [overclockCooldown, setOverclockCooldown] = useState(0);
  const [overclockTimer, setOverclockTimer] = useState(0);
  const [towers, setTowers] = useState<Tower[]>([]);

  // Selections
  const [selectedShopTower, setSelectedShopTower] = useState<TowerType | null>(null);
  const [selectedTowerId, setSelectedTowerId] = useState<string | null>(null);
  const [selectedCell, setSelectedCell] = useState<{ col: number; row: number } | null>(null);
  const [hoveredCell, setHoveredCell] = useState<{ col: number; row: number } | null>(null);
  const [activeAbility, setActiveAbility] = useState<AbilityType | null>(null);

  const simRef = useRef<TdSim | null>(null);
  const rendererRef = useRef(new CanvasRenderer());
  const towersVersionRef = useRef(-1);

  const selectedTower = selectedTowerId ? (towers.find(t => t.id === selectedTowerId) ?? null) : null;

  useEffect(() => {
    setBest({ easy: highscores.best('easy'), normal: highscores.best('normal'), hard: highscores.best('hard') });
  }, []);

  useEffect(() => {
    synth.muted = isMuted;
  }, [isMuted]);

  const startGame = (diff: DifficultyType) => {
    synth.ensure();

    const sim = new TdSim(diff, grid, { ground: groundPaths, air: airPath });
    sim.events.on('sound', name => sfx[name]());
    sim.events.on('towerFire', type => sfx.towerFire(type));
    sim.events.on('shake', intensity => rendererRef.current.shake(intensity));
    simRef.current = sim;
    towersVersionRef.current = -1;

    setDifficulty(diff);
    setGold(sim.gold);
    setLives(sim.lives);
    setWave(0);
    setWaveActive(false);
    setEnemyCount(0);
    setTowers([]);
    setSelectedShopTower(null);
    setSelectedTowerId(null);
    setSelectedCell(null);
    setActiveAbility(null);
    setAirstrikeCooldown(0);
    setOverclockCooldown(0);
    setOverclockTimer(0);

    setScreen('playing');
    sfx.waveStart();
  };

  // Main frame: advance the simulation, draw the canvas, mirror HUD state.
  useGameLoop(screen === 'playing', dt => {
    const sim = simRef.current;
    if (!sim) return;

    sim.update(dt);
    rendererRef.current.frame(dt, ctx => drawScene(ctx, sim));

    setGold(sim.gold);
    setLives(sim.lives);
    setWave(sim.wave);
    setWaveActive(sim.waveActive);
    setEnemyCount(sim.enemies.length);
    setAirstrikeCooldown(sim.airstrikeCooldown);
    setOverclockCooldown(sim.overclockCooldown);
    setOverclockTimer(sim.overclockTimer);

    if (towersVersionRef.current !== sim.towersVersion) {
      towersVersionRef.current = sim.towersVersion;
      setTowers([...sim.towers]);
    }

    if (sim.status !== 'running') {
      highscores.report(sim.difficulty, sim.wave);
      setBest(prev => ({ ...prev, [sim.difficulty]: Math.max(prev[sim.difficulty], sim.wave) }));
      setScreen(sim.status === 'won' ? 'victory' : 'game_over');
    }
  });

  const handleCellClick = (col: number, row: number) => {
    synth.ensure();
    const sim = simRef.current;
    if (!sim) return;

    if (activeAbility === 'airstrike') {
      sim.triggerAirstrike(col, row);
      setActiveAbility(null);
      return;
    }

    const isPath = PATH_TILES.has(grid.key(col, row));
    const existing = sim.towerAt(col, row);

    if (existing) {
      setSelectedTowerId(existing.id);
      setSelectedCell({ col, row });
      setSelectedShopTower(null);
      return;
    }

    setSelectedTowerId(null);
    setSelectedCell({ col, row });

    if (selectedShopTower && !isPath) {
      if (sim.placeTower(selectedShopTower, col, row)) {
        setSelectedShopTower(null);
      }
    }
  };

  const handleAirstrikeBtn = () => {
    synth.ensure();
    const sim = simRef.current;
    if (!sim || sim.airstrikeCooldown > 0) return;
    setActiveAbility(prev => (prev === 'airstrike' ? null : 'airstrike'));
    setSelectedShopTower(null);
  };

  const handleOverclockBtn = () => {
    synth.ensure();
    simRef.current?.triggerOverclock(); // cooldown guard lives in the sim
  };

  // Hotkeys: [1]/[2] abilities, Q–U shop, Esc clears selections.
  useEffect(() => {
    if (screen !== 'playing') return;
    return bindKeys({
      '1': handleAirstrikeBtn,
      '2': handleOverclockBtn,
      ...Object.fromEntries(Object.entries(SHOP_HOTKEYS).map(([key, type]) => [key, () => setSelectedShopTower(type)])),
      escape: () => {
        setSelectedShopTower(null);
        setSelectedTowerId(null);
        setActiveAbility(null);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screen]);

  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className="flex-1 max-w-[800px] w-full mx-auto px-4 py-8 flex flex-col justify-center gap-6">
        {/* --- HEADER --- */}
        <header className="border-b border-[#24302b] pb-4 flex items-center justify-between">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              <Activity className="w-6 h-6 text-[#ffb454] animate-pulse" />
              SYSTEM INTEGRITY TD
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">
              GRID DEFENSE OPERATING MATRIX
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

            {screen === 'playing' && (
              <button
                onClick={() => {
                  simRef.current = null;
                  setScreen('select');
                }}
                className="font-mono text-xs px-3 py-2 border border-[#ff5f5a]/30 hover:border-[#ff5f5a]/80 text-[#ff5f5a] rounded-md bg-[#131a17] transition"
              >
                ABORT
              </button>
            )}
          </div>
        </header>

        {/* --- MAIN SCREENS --- */}
        <AnimatePresence mode="wait">
          {screen === 'select' && (
            <motion.div
              key="select-screen"
              initial={{ opacity: 0, y: 15 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -15 }}
              className="bg-[#131a17] border border-[#24302b] rounded-xl p-8 flex flex-col gap-6"
            >
              <div>
                <h2 className="font-mono text-lg text-[#ffb454] mb-2 tracking-wide uppercase">
                  SIMULATION TERMINAL INITIALIZED
                </h2>
                <p className="text-[#7f938c] text-sm leading-relaxed max-w-[62ch]">
                  Unidentified malware packages are threating our central processing channels. Deploy local defense
                  modules along Lane A and Lane B routes to prevent system leakage.
                </p>
              </div>

              {/* Difficulty selection */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-2">
                {(Object.keys(DIFFICULTY) as DifficultyType[]).map(diffKey => {
                  const cfg = DIFFICULTY[diffKey];
                  return (
                    <button
                      key={diffKey}
                      onClick={() => startGame(diffKey)}
                      className="group border border-[#24302b] hover:border-[#ffb454] rounded-lg p-5 text-left bg-[#1a2320] hover:bg-[#202c28] transition flex flex-col justify-between gap-4 cursor-pointer focus:outline-none"
                    >
                      <div>
                        <div className="font-mono text-[#ffb454] text-base font-semibold uppercase group-hover:text-amber-300 flex items-center justify-between">
                          {cfg.label}
                          <ArrowRight className="w-4 h-4 opacity-0 group-hover:opacity-100 transition-opacity" />
                        </div>
                        <p className="text-xs text-[#7f938c] mt-2 leading-relaxed">
                          Core Gold: <span className="text-[#e6ece9]">{cfg.startGold}G</span>
                          <br />
                          Integrity: <span className="text-[#e6ece9]">{cfg.startLives} lives</span>
                          <br />
                          Malware HP: <span className="text-[#e6ece9]">+{Math.round(cfg.hpScaleRate * 100)}% / Wave</span>
                        </p>
                      </div>

                      <div className="border-t border-[#24302b] pt-3 mt-1 flex items-center gap-1.5 text-xs font-mono text-[#7f938c]">
                        <Trophy className="w-3.5 h-3.5 text-amber-500" />
                        <span>BEST SECURED: {best[diffKey] > 0 ? `WAVE ${best[diffKey]}` : 'NONE'}</span>
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Tips */}
              <div className="text-xs font-mono text-[#7f938c] bg-[#0a0f0d]/50 p-4 rounded-lg border border-[#24302b] flex flex-col gap-1">
                <span className="text-amber-400/90 font-semibold mb-1">TACTICAL INTEL REPORT:</span>
                <span>• Ground routes are Lane A (top path) and Lane B (bottom path). Enemies spawn symmetrically.</span>
                <span>• Flying units ignore ground lanes and fly down the center path. Build Sniper or Chain units.</span>
                <span>• Beacon modules provide a 20% range & damage amplifier to surrounding weapons.</span>
                <span>• Standard hotkeys: [Q,W,E,R,T,Y,U] selects weapons, [1] airstrike, [2] overclock system.</span>
              </div>
            </motion.div>
          )}

          {screen === 'playing' && (
            <motion.div
              key="play-screen"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col gap-4"
            >
              {/* --- HUD --- */}
              <div className="grid grid-cols-4 gap-3">
                <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg flex flex-col justify-center relative overflow-hidden">
                  <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Wave Channel</div>
                  <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5">
                    {wave} <span className="text-xs text-gray-500">/ {MAX_WAVES}</span>
                  </div>
                  <div className="absolute top-0 right-0 w-2 h-2 bg-amber-500/20 rounded-bl-sm"></div>
                </div>

                <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg flex flex-col justify-center relative overflow-hidden">
                  <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Buffer Gold</div>
                  <div className="font-mono text-xl font-bold text-[#ffb454] mt-0.5 flex items-center gap-1">
                    {gold}
                    <span className="text-xs text-amber-500/60">G</span>
                  </div>
                  <div className="absolute top-0 right-0 w-2 h-2 bg-yellow-500/20 rounded-bl-sm"></div>
                </div>

                <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg flex flex-col justify-center relative overflow-hidden">
                  <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Lives Remaining</div>
                  <div className={`font-mono text-xl font-bold mt-0.5 transition ${lives <= 5 ? 'text-[#ff5f5a] animate-pulse' : 'text-[#e6ece9]'}`}>
                    {lives}
                  </div>
                  <div className="absolute top-0 right-0 w-2 h-2 bg-[#ff5f5a]/20 rounded-bl-sm"></div>
                </div>

                <div className="bg-[#131a17] border border-[#24302b] p-3 rounded-lg flex flex-col justify-center relative overflow-hidden">
                  <div className="text-[10px] text-[#7f938c] uppercase font-mono tracking-wider">Active Targets</div>
                  <div className="font-mono text-xl font-bold text-[#e6ece9] mt-0.5">{enemyCount}</div>
                  <div className="absolute top-0 right-0 w-2 h-2 bg-[#5fe3a6]/20 rounded-bl-sm"></div>
                </div>
              </div>

              {/* Overclock active indicator */}
              {overclockTimer > 0 && (
                <div className="bg-[#1a2320] border border-[#ff5fa8]/50 text-[#ff5fa8] text-xs py-1.5 px-4 rounded-lg font-mono flex items-center justify-between tracking-wide animate-pulse">
                  <span>SYSTEM OVERCLOCK IN PROGRESS (SPEED +40%)</span>
                  <span>{overclockTimer.toFixed(1)}s SECURE</span>
                </div>
              )}

              {/* --- BOARD --- */}
              <div
                id="boardWrap"
                className="relative bg-[#0a0f0d] border border-[#24302b] rounded-xl overflow-hidden shadow-2xl mx-auto cursor-crosshair select-none"
                style={{
                  width: `${grid.pixelWidth}px`,
                  height: `${grid.pixelHeight}px`
                }}
              >
                {/* Dotted grid background */}
                <div
                  className="absolute inset-0 grid pointer-events-none opacity-20"
                  style={{
                    gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`,
                    backgroundImage: 'radial-gradient(#24302b 1.5px, transparent 1px)',
                    backgroundSize: `${grid.cellSize}px ${grid.cellSize}px`
                  }}
                />

                {/* Clickable cell grid */}
                <div
                  className="absolute inset-0 grid"
                  style={{
                    gridTemplateColumns: `repeat(${COLS}, minmax(0, 1fr))`,
                    gridTemplateRows: `repeat(${ROWS}, minmax(0, 1fr))`
                  }}
                >
                  {Array.from({ length: ROWS }).map((_, r) =>
                    Array.from({ length: COLS }).map((_, c) => {
                      const key = grid.key(c, r);
                      const isPath = PATH_TILES.has(key);
                      const isEntry = c === 0 && ENTRY_ROWS.has(r);
                      const isExit = c === COLS - 1 && EXIT_ROWS.has(r);

                      const towerOnCell = towers.find(t => t.col === c && t.row === r);
                      const isSelected = selectedCell?.col === c && selectedCell?.row === r;
                      const isHovered = hoveredCell?.col === c && hoveredCell?.row === r;

                      let cellStyle = 'transition-colors ';
                      if (isPath) {
                        cellStyle += 'bg-amber-500/[0.025] ';
                      } else {
                        cellStyle += 'hover:bg-emerald-500/[0.04] ';
                      }

                      if (isSelected) {
                        cellStyle += 'border border-[#ffb454]/50 bg-[#1a2320]/60 ';
                      } else if (isHovered && selectedShopTower && !isPath) {
                        cellStyle += 'bg-[#5fe3a6]/20 border border-[#5fe3a6]/40 ';
                      } else if (isHovered && selectedShopTower && isPath) {
                        cellStyle += 'bg-[#ff5f5a]/10 border border-[#ff5f5a]/30 ';
                      }

                      return (
                        <div
                          key={key}
                          id={`cell-${c}-${r}`}
                          className={`relative border-[0.5px] border-[#24302b]/30 ${cellStyle}`}
                          onClick={() => handleCellClick(c, r)}
                          onMouseEnter={() => setHoveredCell({ col: c, row: r })}
                          onMouseLeave={() => setHoveredCell(null)}
                        >
                          {isPath && !towerOnCell && (
                            <div className="absolute inset-0 flex items-center justify-center opacity-40">
                              <div className="w-1.5 h-1.5 rounded-full bg-amber-500/40" />
                            </div>
                          )}

                          {isEntry && <div className="absolute inset-y-0 left-0 w-1 bg-amber-500/60 animate-pulse" />}
                          {isExit && <div className="absolute inset-y-0 right-0 w-1 bg-[#ff5f5a]/60 animate-pulse" />}

                          {towerOnCell && (
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div
                                className={`w-9 h-9 rounded-md flex items-center justify-center border transition relative bg-[#131a17] ${
                                  isSelected ? 'border-[#ffb454] shadow-md shadow-[#ffb454]/10' : 'border-[#24302b]'
                                }`}
                                style={{
                                  boxShadow: towerOnCell.buffDamageMult > 1.0 ? `0 0 10px ${towerOnCell.color}` : 'none'
                                }}
                              >
                                <span className="absolute top-0.5 right-1 text-[8px] font-mono font-extrabold text-[#7f938c]">
                                  L{towerOnCell.level}
                                </span>

                                <TowerGlyph
                                  type={towerOnCell.type}
                                  className={`w-5 h-5 ${towerOnCell.type === 'beacon' ? 'animate-pulse' : ''}`}
                                  color={towerOnCell.color}
                                />

                                {towerOnCell.buffDamageMult > 1.0 && (
                                  <div className="absolute bottom-0.5 left-1 w-2 h-2 rounded-full bg-[#ff5fa8]/80 animate-ping" />
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Simulation canvas overlay */}
                <canvas
                  ref={el => {
                    if (el) rendererRef.current.attach(el);
                  }}
                  width={grid.pixelWidth}
                  height={grid.pixelHeight}
                  className="absolute inset-0 pointer-events-none"
                />

                {/* Selected tower range indicator */}
                {selectedTower && (
                  <div
                    className="absolute border border-dashed rounded-full pointer-events-none transition-all duration-150"
                    style={{
                      borderColor: selectedTower.color,
                      backgroundColor: `${selectedTower.color}05`,
                      width: `${selectedTower.range * grid.cellSize * 2}px`,
                      height: `${selectedTower.range * grid.cellSize * 2}px`,
                      left: `${(selectedTower.col + 0.5) * grid.cellSize - selectedTower.range * grid.cellSize}px`,
                      top: `${(selectedTower.row + 0.5) * grid.cellSize - selectedTower.range * grid.cellSize}px`
                    }}
                  />
                )}

                {/* Shop placement range preview */}
                {!selectedTower && selectedShopTower && hoveredCell && !PATH_TILES.has(grid.key(hoveredCell.col, hoveredCell.row)) && (
                  <div
                    className="absolute border border-dashed rounded-full pointer-events-none transition-all duration-75 bg-[#5fe3a6]/05 border-[#5fe3a6]/50"
                    style={{
                      width: `${TOWER_DEFS[selectedShopTower].range * grid.cellSize * 2}px`,
                      height: `${TOWER_DEFS[selectedShopTower].range * grid.cellSize * 2}px`,
                      left: `${(hoveredCell.col + 0.5) * grid.cellSize - TOWER_DEFS[selectedShopTower].range * grid.cellSize}px`,
                      top: `${(hoveredCell.row + 0.5) * grid.cellSize - TOWER_DEFS[selectedShopTower].range * grid.cellSize}px`
                    }}
                  />
                )}
              </div>

              {/* --- ABILITIES --- */}
              <div className="flex gap-4 justify-center items-center">
                <button
                  onClick={handleAirstrikeBtn}
                  disabled={airstrikeCooldown > 0}
                  className={`relative px-5 py-2.5 rounded-lg border font-mono text-xs flex items-center gap-2 cursor-pointer transition ${
                    activeAbility === 'airstrike'
                      ? 'border-[#ff5f5a] bg-[#ff5f5a]/20 text-[#ff5f5a]'
                      : airstrikeCooldown > 0
                        ? 'border-[#24302b] text-gray-500 bg-[#0a0f0d]/40'
                        : 'border-[#24302b] hover:border-[#ff5f5a]/60 bg-[#131a17] text-[#e6ece9]'
                  }`}
                >
                  <Bomb className={`w-4 h-4 ${activeAbility === 'airstrike' ? 'animate-bounce' : ''}`} />
                  <div>
                    <div className="font-bold flex items-center gap-1">
                      AIRSTRIKE
                      {airstrikeCooldown > 0 && <span className="text-[10px] text-gray-500">({Math.ceil(airstrikeCooldown)}s)</span>}
                    </div>
                    <div className="text-[8px] text-[#7f938c] text-left">BLAST BURST [1]</div>
                  </div>
                  {airstrikeCooldown > 0 && (
                    <div
                      className="absolute inset-x-0 bottom-0 h-1 bg-[#ff5f5a]/30 transition-all duration-300"
                      style={{ width: `${(airstrikeCooldown / ABILITIES.airstrike.cooldown) * 100}%` }}
                    />
                  )}
                </button>

                <button
                  onClick={handleOverclockBtn}
                  disabled={overclockCooldown > 0}
                  className={`relative px-5 py-2.5 rounded-lg border font-mono text-xs flex items-center gap-2 cursor-pointer transition ${
                    overclockTimer > 0
                      ? 'border-[#ff5fa8] bg-[#ff5fa8]/20 text-[#ff5fa8]'
                      : overclockCooldown > 0
                        ? 'border-[#24302b] text-gray-500 bg-[#0a0f0d]/40'
                        : 'border-[#24302b] hover:border-[#ff5fa8]/60 bg-[#131a17] text-[#e6ece9]'
                  }`}
                >
                  <Rocket className="w-4 h-4" />
                  <div>
                    <div className="font-bold flex items-center gap-1">
                      OVERCLOCK
                      {overclockCooldown > 0 && <span className="text-[10px] text-gray-500">({Math.ceil(overclockCooldown)}s)</span>}
                    </div>
                    <div className="text-[8px] text-[#7f938c] text-left">SPEED MATRIX [2]</div>
                  </div>
                  {overclockCooldown > 0 && (
                    <div
                      className="absolute inset-x-0 bottom-0 h-1 bg-[#ff5fa8]/30 transition-all duration-300"
                      style={{ width: `${(overclockCooldown / ABILITIES.overclock.cooldown) * 100}%` }}
                    />
                  )}
                </button>
              </div>

              {/* --- SHOP / UPGRADE PANEL --- */}
              <AnimatePresence mode="wait">
                {!selectedTower ? (
                  <motion.div
                    key="armory-panel"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-[#131a17] border border-[#24302b] rounded-xl p-5"
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between border-b border-[#24302b] pb-3 mb-4 gap-3">
                      <div>
                        <h3 className="font-mono text-xs text-[#ffb454] uppercase tracking-wider">TACTICAL ARMORY MODULES</h3>
                        <p className="text-[11px] text-[#7f938c] mt-0.5">
                          Select a tactical program below to construct it on the empty grid spaces.
                        </p>
                      </div>

                      <button
                        onClick={() => simRef.current?.startWave()}
                        disabled={waveActive}
                        className="px-5 py-2 border-2 border-[#5fe3a6] text-[#5fe3a6] font-mono text-sm font-bold rounded-lg hover:bg-[#5fe3a6]/10 disabled:opacity-40 transition flex items-center justify-center gap-2 cursor-pointer focus:outline-none"
                      >
                        <Play className="w-4 h-4 fill-current" />
                        {waveActive ? 'WAVE CHANNEL ACTIVE' : `DEPLOY WAVE ${wave + 1}`}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-7 gap-2">
                      {(Object.keys(TOWER_DEFS) as TowerType[]).map(towerKey => {
                        const def = TOWER_DEFS[towerKey];
                        const isAffordable = gold >= def.cost;
                        const isSelected = selectedShopTower === towerKey;

                        return (
                          <div
                            key={towerKey}
                            onClick={() => {
                              synth.ensure();
                              if (isAffordable) {
                                setSelectedShopTower(isSelected ? null : towerKey);
                              } else {
                                sfx.insufficientFunds();
                              }
                            }}
                            className={`group border rounded-lg p-2 flex flex-col justify-between items-center text-center cursor-pointer transition ${
                              isSelected
                                ? 'bg-[#ffb454]/10 border-[#ffb454]'
                                : isAffordable
                                  ? 'border-[#24302b] hover:border-[#7f938c] bg-[#1a2320]'
                                  : 'border-[#24302b] opacity-40 bg-[#0a0f0d]/60'
                            }`}
                          >
                            <div className="w-8 h-8 rounded-full bg-[#131a17] flex items-center justify-center mb-1 group-hover:scale-105 transition-transform">
                              <TowerGlyph type={towerKey} color={def.color} />
                            </div>

                            <div className="font-mono text-[10px] font-bold text-[#e6ece9] uppercase truncate w-full">{def.name}</div>
                            <div className="font-mono text-[10px] font-semibold text-amber-400 mt-0.5">{def.cost}G</div>

                            <div className="hidden group-hover:block absolute bottom-[110%] left-1/2 transform -translate-x-1/2 bg-[#0a0f0d] border border-[#ffb454]/40 rounded p-2.5 text-[10px] w-52 z-50 shadow-xl font-sans text-[#7f938c] text-left">
                              <span className="font-mono font-bold text-[#ffb454] block mb-0.5 uppercase">{def.name} Program</span>
                              {def.desc}
                              <div className="mt-1 border-t border-[#24302b] pt-1 font-mono text-[9px] flex justify-between">
                                <span>DMG: {def.damage}</span>
                                <span>RNG: {def.range}</span>
                                <span>SPD: {def.cooldown > 0 ? `${(1 / def.cooldown).toFixed(1)}/s` : '—'}</span>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="upgrade-panel"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    className="bg-[#131a17] border border-[#ffb454]/40 rounded-xl p-5"
                  >
                    <div className="flex items-center justify-between border-b border-[#24302b] pb-2 mb-3">
                      <div className="flex items-center gap-2">
                        <div className="w-8 h-8 rounded-full bg-[#1a2320] border border-[#24302b] flex items-center justify-center">
                          <TowerGlyph type={selectedTower.type} color={selectedTower.color} />
                        </div>
                        <div>
                          <h3 className="font-mono text-sm text-[#e6ece9] uppercase flex items-center gap-1.5 font-bold">
                            {TOWER_DEFS[selectedTower.type].name} Module
                            <span className="text-[10px] text-[#ffb454] px-1.5 py-0.5 rounded bg-[#1a2320]">
                              LEVEL {selectedTower.level}
                            </span>
                          </h3>
                          <p className="text-[10px] text-[#7f938c]">{TOWER_DEFS[selectedTower.type].desc}</p>
                        </div>
                      </div>

                      <button
                        onClick={() => setSelectedTowerId(null)}
                        className="font-mono text-xs px-2.5 py-1 text-gray-400 hover:text-[#e6ece9] border border-[#24302b] rounded bg-[#1a2320]"
                      >
                        CLOSE [ESC]
                      </button>
                    </div>

                    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
                      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-xs font-mono text-[#7f938c]">
                        <div>
                          <span>Base Damage:</span>
                          <span className="text-[#e6ece9] block font-bold">
                            {selectedTower.damage}
                            {selectedTower.buffDamageMult > 1.0 && (
                              <span className="text-[#ff5fa8]"> (+{Math.round((selectedTower.buffDamageMult - 1.0) * 100)}%)</span>
                            )}
                          </span>
                        </div>
                        <div>
                          <span>Scan Range:</span>
                          <span className="text-[#e6ece9] block font-bold">{selectedTower.range.toFixed(1)} cells</span>
                        </div>
                        <div>
                          <span>Reload Velocity:</span>
                          <span className="text-[#e6ece9] block font-bold">
                            {selectedTower.cooldown > 0
                              ? `${(1 / (selectedTower.cooldown * selectedTower.buffCooldownMult)).toFixed(1)} rounds/s`
                              : '—'}
                          </span>
                        </div>
                        <div>
                          <span>Aura Amplifiers:</span>
                          <span className="text-pink-400 block font-bold">
                            {selectedTower.buffDamageMult > 1.0 ? 'ACTIVE BEACON' : 'NONE'}
                          </span>
                        </div>
                      </div>

                      <div className="flex gap-2 w-full md:w-auto">
                        <button
                          onClick={() => simRef.current?.upgradeTower(selectedTower.id)}
                          className="flex-1 md:flex-none font-mono text-xs font-bold px-4 py-2.5 border border-[#5fe3a6] text-[#5fe3a6] rounded-md bg-[#5fe3a6]/05 hover:bg-[#5fe3a6]/10 transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          UPGRADE ({upgradeCost(selectedTower)}G)
                        </button>
                        <button
                          onClick={() => {
                            simRef.current?.sellTower(selectedTower.id);
                            setSelectedTowerId(null);
                          }}
                          className="flex-1 md:flex-none font-mono text-xs font-bold px-4 py-2.5 border border-[#ff5f5a] text-[#ff5f5a] rounded-md bg-[#ff5f5a]/05 hover:bg-[#ff5f5a]/10 transition flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                          RECYCLE ({sellRefund(selectedTower)}G)
                        </button>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}

          {/* --- VICTORY & DEFEAT --- */}
          {(screen === 'game_over' || screen === 'victory') && (
            <motion.div
              key="end-screen"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="bg-[#131a17] border border-[#24302b] rounded-xl p-8 text-center flex flex-col items-center justify-center gap-6"
            >
              <div className="w-16 h-16 rounded-full flex items-center justify-center bg-[#1a2320] border-2 mb-2">
                {screen === 'victory' ? (
                  <Award className="w-8 h-8 text-[#5fe3a6] animate-bounce" />
                ) : (
                  <ZapOff className="w-8 h-8 text-[#ff5f5a] animate-pulse" />
                )}
              </div>

              <div>
                <h2
                  className={`font-mono text-xl font-bold tracking-widest uppercase ${
                    screen === 'victory' ? 'text-[#5fe3a6]' : 'text-[#ff5f5a]'
                  }`}
                >
                  {screen === 'victory' ? 'GRID INTEGRITY SECURED' : 'GRID TAMPER DETECTION: OFFLINE'}
                </h2>
                <p className="text-xs text-[#7f938c] max-w-[42ch] mx-auto mt-2 leading-relaxed">
                  {screen === 'victory'
                    ? `Excellent strategy! All ${MAX_WAVES} wave sectors have been quarantined. System is fully operational.`
                    : `Core integrity compromised at Wave ${wave}. Malware breached tactical defense parameters.`}
                </p>
              </div>

              <div className="bg-[#0a0f0d] p-4 rounded-lg border border-[#24302b] min-w-[240px] font-mono text-xs flex flex-col gap-2 text-left">
                <div className="text-gray-400 font-bold border-b border-[#24302b] pb-1.5 mb-1 text-center">TACTICAL LOG DATA</div>
                <div className="flex justify-between">
                  <span>Sim Sector:</span>
                  <span className="text-[#ffb454] font-bold uppercase">{difficulty} channel</span>
                </div>
                <div className="flex justify-between">
                  <span>Wave Restored:</span>
                  <span className="text-[#ffb454] font-bold">
                    {wave} / {MAX_WAVES}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Best Wave Secured:</span>
                  <span className="text-[#e6ece9]">{best[difficulty]}</span>
                </div>
              </div>

              <div className="flex gap-4">
                <button
                  onClick={() => startGame(difficulty)}
                  className="px-6 py-2.5 font-mono font-bold text-xs border border-[#ffb454] text-[#ffb454] bg-[#ffb454]/10 rounded-lg hover:bg-[#ffb454]/20 transition flex items-center gap-2 cursor-pointer focus:outline-none"
                >
                  <RotateCcw className="w-4 h-4" />
                  RESTART SIMULATION
                </button>
                <button
                  onClick={() => setScreen('select')}
                  className="px-6 py-2.5 font-mono font-bold text-xs border border-[#24302b] text-gray-300 hover:text-white rounded-lg bg-[#1a2320] transition cursor-pointer focus:outline-none"
                >
                  RETURN TO CHANNELS
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* --- FOOTER --- */}
        <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 flex flex-col md:flex-row md:items-center justify-between gap-2 mt-4 select-none">
          <span>CORESYNC MATRIX ENCRYPTED v1.4.2</span>
          <span>PRESS KEY ESCAPE TO CLEAR SELECTION • END OF LINE.</span>
        </footer>
      </div>
    </div>
  );
}
