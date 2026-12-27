import { Compass, Map as MapIcon, Play, SlidersHorizontal, Wrench } from 'lucide-react';
import { HudSnapshot } from '../game/types';

interface MainMenuProps {
  hud: HudSnapshot;
  onPlay: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onOpenSettings: () => void;
}

export function MainMenu({
  hud,
  onPlay,
  onOpenGarage,
  onOpenMap,
  onOpenSettings,
}: MainMenuProps) {
  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 pointer-events-none">
      {/* Subtle directional gradient scrim for razor-sharp contrast over the live 3D sky & coast */}
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-r from-black/70 via-black/25 to-transparent pointer-events-none"
      />
      <div
        aria-hidden="true"
        className="absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/75 to-transparent pointer-events-none"
      />

      {/* Top row: Brand wordmark + quiet unboxed info */}
      <div className="relative flex items-center justify-between gap-6">
        <div className="font-display text-xl md:text-2xl font-bold tracking-wider text-white whitespace-nowrap">
          Solara Horizon
        </div>
        <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-300 font-mono-num">
          <span>${hud.credits.toLocaleString()}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{hud.discoveredCount}/{hud.totalLandmarks} landmarks</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{hud.backend}</span>
        </div>
      </div>

      {/* Main focal area: clean title + single dominant Play button + sleek secondary actions */}
      <div className="relative max-w-xl pointer-events-auto">
        <h1 className="font-display text-5xl sm:text-6xl md:text-7xl font-bold leading-[0.98] tracking-tight text-white text-balance">
          Drive Without Limits
        </h1>
        <p className="mt-4 text-sm sm:text-base text-zinc-200/90 max-w-md leading-relaxed">
          Coastal highways, skyline avenues, pine forests, red desert dunes, and alpine mountain passes — one seamless open world.
        </p>

        <div className="mt-8 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onPlay}
            className="inline-flex items-center gap-2.5 px-8 py-3.5 rounded-lg bg-amber-500 hover:bg-amber-400 active:scale-[0.98] text-zinc-950 font-display font-bold text-base tracking-wide transition-all cursor-pointer shadow-lg shadow-amber-500/20 whitespace-nowrap"
          >
            <Play className="w-4 h-4 fill-current" />
            Play
          </button>

          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/80 border border-white/15 backdrop-blur-md text-white font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <Wrench className="w-4 h-4 text-amber-400" />
            Garage
          </button>

          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex items-center gap-2 px-5 py-3.5 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/80 border border-white/15 backdrop-blur-md text-white font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
          >
            <MapIcon className="w-4 h-4 text-sky-400" />
            World Map
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="inline-flex items-center gap-2 px-4 py-3.5 rounded-lg bg-zinc-950/55 hover:bg-zinc-900/80 border border-white/10 backdrop-blur-md text-zinc-200 font-medium text-sm transition-colors cursor-pointer whitespace-nowrap"
            aria-label="Settings"
          >
            <SlidersHorizontal className="w-4 h-4" />
            Settings
          </button>
        </div>
      </div>

      {/* Quiet bottom footer bar */}
      <div className="relative flex flex-wrap items-center justify-between gap-4 text-xs text-zinc-300/85">
        <div className="flex items-center gap-2">
          <Compass className="w-3.5 h-3.5 text-amber-400" />
          <span>{hud.carName}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{hud.biome}</span>
        </div>
        <div className="hidden md:flex items-center gap-3 text-zinc-300/80">
          <span>WASD / Arrows Drive</span>
          <span aria-hidden="true">·</span>
          <span>Space Drift</span>
          <span aria-hidden="true">·</span>
          <span>Shift Boost</span>
          <span aria-hidden="true">·</span>
          <span>C Camera</span>
          <span aria-hidden="true">·</span>
          <span>M Map</span>
        </div>
      </div>
    </div>
  );
}
