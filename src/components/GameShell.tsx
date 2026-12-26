import { ReactNode } from 'react';
import { Activity, Pause, Play, Volume2, VolumeX } from 'lucide-react';

interface GameShellProps {
  title: string;
  subtitle: string;
  icon: ReactNode;
  maxWidthClass?: string;
  onExit?: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  isPaused?: boolean;
  onTogglePause?: () => void;
  showDebug?: boolean;
  onToggleDebug?: () => void;
  headerExtra?: ReactNode;
  hud?: ReactNode;
  footer?: ReactNode;
  children: ReactNode;
}

/**
 * Shared retro-cyberpunk shell for games: consistent header with library exit,
 * pause, mute, F3 telemetry toggle, HUD row, stage container, and footer.
 */
export function GameShell({
  title,
  subtitle,
  icon,
  maxWidthClass = 'max-w-[820px]',
  onExit,
  isMuted,
  onToggleMute,
  isPaused,
  onTogglePause,
  showDebug,
  onToggleDebug,
  headerExtra,
  hud,
  footer,
  children
}: GameShellProps) {
  return (
    <div className="min-h-screen bg-[#0a0f0d] text-[#e6ece9] font-sans antialiased flex flex-col selection:bg-[#ffb454] selection:text-[#0a0f0d]">
      <div className={`flex-1 ${maxWidthClass} w-full mx-auto px-4 py-6 flex flex-col justify-center gap-5`}>
        <header className="border-b border-[#24302b] pb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-mono text-2xl font-bold tracking-widest text-[#ffb454] flex items-center gap-2">
              {icon}
              {title}
            </h1>
            <p className="font-mono text-xs text-[#7f938c] mt-0.5 tracking-wider uppercase">{subtitle}</p>
          </div>

          <div className="flex items-center gap-2">
            {headerExtra}
            {onTogglePause && (
              <button
                onClick={onTogglePause}
                className={`p-2 border rounded-md transition bg-[#131a17] cursor-pointer focus:outline-none ${
                  isPaused
                    ? 'border-[#ffb454] text-[#ffb454]'
                    : 'border-[#24302b] hover:border-[#8a6f42] text-[#e6ece9]'
                }`}
                title={isPaused ? 'Resume (P)' : 'Pause (P)'}
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
              </button>
            )}
            {onToggleDebug && (
              <button
                onClick={onToggleDebug}
                className={`p-2 border rounded-md transition bg-[#131a17] cursor-pointer focus:outline-none ${
                  showDebug
                    ? 'border-[#5fe3a6] text-[#5fe3a6]'
                    : 'border-[#24302b] hover:border-[#8a6f42] text-[#7f938c] hover:text-[#e6ece9]'
                }`}
                title="Engine Telemetry (F3)"
              >
                <Activity className="w-4 h-4" />
              </button>
            )}
            {onExit && (
              <button
                onClick={onExit}
                className="font-mono text-xs px-3 py-2 border border-[#24302b] hover:border-[#8a6f42] text-[#7f938c] hover:text-[#e6ece9] rounded-md bg-[#131a17] transition cursor-pointer"
              >
                ◀ LIBRARY
              </button>
            )}
            <button
              onClick={onToggleMute}
              className="p-2 border border-[#24302b] hover:border-[#8a6f42] rounded-md transition bg-[#131a17] text-[#e6ece9] cursor-pointer focus:outline-none"
              title={isMuted ? 'Unmute Audio' : 'Mute Audio'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-gray-500" /> : <Volume2 className="w-4 h-4 text-[#ffb454]" />}
            </button>
          </div>
        </header>

        {hud}

        {children}

        {footer && (
          <footer className="text-center font-mono text-[10px] text-[#7f938c] border-t border-[#24302b] pt-4 select-none">
            {footer}
          </footer>
        )}
      </div>
    </div>
  );
}
