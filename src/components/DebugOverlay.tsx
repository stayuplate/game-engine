import { Activity, Pause, Play, StepForward } from 'lucide-react';
import { LoopStats } from '../engine';

export interface DebugMetric {
  label: string;
  value: string | number;
}

interface DebugOverlayProps {
  visible: boolean;
  stats: LoopStats;
  paused: boolean;
  timeScale: number;
  metrics?: DebugMetric[];
  onTogglePause?: () => void;
  onStepFrame?: () => void;
  onChangeTimeScale?: (scale: number) => void;
}

const SCALES = [0.25, 0.5, 1, 2];

/**
 * Toggleable (F3) developer HUD displaying real-time engine loop metrics,
 * simulation time-scale controls, and single-frame stepping.
 */
export function DebugOverlay({
  visible,
  stats,
  paused,
  timeScale,
  metrics = [],
  onTogglePause,
  onStepFrame,
  onChangeTimeScale
}: DebugOverlayProps) {
  if (!visible) return null;

  return (
    <div className="absolute top-2 right-2 z-30 w-56 bg-[#0a0f0d]/92 border border-[#ffb454]/40 rounded-lg p-2.5 font-mono text-[10px] text-[#e6ece9] backdrop-blur-sm shadow-xl select-none">
      <div className="flex items-center justify-between border-b border-[#24302b] pb-1.5 mb-2">
        <span className="text-[#ffb454] font-bold flex items-center gap-1 tracking-wider">
          <Activity className="w-3 h-3" />
          ENGINE TELEMETRY
        </span>
        <span className="text-[#7f938c]">F3</span>
      </div>

      <div className="grid grid-cols-2 gap-x-2 gap-y-1 mb-2">
        <div className="text-[#7f938c]">FPS</div>
        <div className={`text-right font-bold ${stats.fps < 45 ? 'text-[#ff5f5a]' : 'text-[#5fe3a6]'}`}>
          {paused ? 'PAUSED' : stats.fps}
        </div>
        <div className="text-[#7f938c]">FRAME MS</div>
        <div className="text-right">{stats.frameMs.toFixed(1)} ms</div>
        <div className="text-[#7f938c]">SIM TIME</div>
        <div className="text-right">{stats.elapsed.toFixed(1)}s</div>
        {metrics.map(m => (
          <div key={m.label} className="contents">
            <div className="text-[#7f938c] truncate">{m.label}</div>
            <div className="text-right text-[#ffb454]">{m.value}</div>
          </div>
        ))}
      </div>

      {(onChangeTimeScale || onTogglePause || onStepFrame) && (
        <div className="border-t border-[#24302b] pt-2 flex flex-col gap-1.5">
          {onChangeTimeScale && (
            <div className="flex items-center gap-1">
              {SCALES.map(s => (
                <button
                  key={s}
                  onClick={() => onChangeTimeScale(s)}
                  className={`flex-1 py-0.5 rounded border text-[9px] transition cursor-pointer ${
                    timeScale === s
                      ? 'border-[#ffb454] text-[#ffb454] bg-[#ffb454]/15 font-bold'
                      : 'border-[#24302b] text-[#7f938c] hover:text-[#e6ece9]'
                  }`}
                >
                  {s}x
                </button>
              ))}
            </div>
          )}

          {(onTogglePause || onStepFrame) && (
            <div className="flex items-center gap-1">
              {onTogglePause && (
                <button
                  onClick={onTogglePause}
                  className="flex-1 py-1 px-1.5 rounded border border-[#24302b] hover:border-[#ffb454] bg-[#131a17] flex items-center justify-center gap-1 cursor-pointer"
                >
                  {paused ? <Play className="w-3 h-3 text-[#5fe3a6]" /> : <Pause className="w-3 h-3 text-[#ffb454]" />}
                  {paused ? 'RESUME' : 'PAUSE'}
                </button>
              )}
              {onStepFrame && (
                <button
                  onClick={onStepFrame}
                  disabled={!paused}
                  className="py-1 px-2 rounded border border-[#24302b] hover:border-[#ffb454] bg-[#131a17] disabled:opacity-40 flex items-center gap-1 cursor-pointer disabled:cursor-not-allowed"
                  title="Step 1 Frame (16.6ms)"
                >
                  <StepForward className="w-3 h-3" />
                  +1F
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
