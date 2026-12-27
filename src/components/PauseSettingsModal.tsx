import {
  CloudFog,
  CloudLightning,
  CloudRain,
  Sun,
  Volume2,
  X,
} from 'lucide-react';
import {
  AudioSettings,
  GraphicsPreset,
  GraphicsSettings,
  HudSnapshot,
  SavedProgress,
  TimePreset,
  WeatherType,
} from '../game/types';

interface PauseSettingsModalProps {
  hud: HudSnapshot;
  progress: SavedProgress;
  onResume: () => void;
  onRestart: () => void;
  onOpenGarage: () => void;
  onOpenMap: () => void;
  onReturnMenu: () => void;
  onSetTimePreset: (preset: TimePreset) => void;
  onSetTimeHours: (h: number) => void;
  onSetAutoCycle: (auto: boolean) => void;
  onSetWeather: (w: WeatherType) => void;
  onSetGraphicsPreset: (p: GraphicsPreset) => void;
  onUpdateGraphics: (g: GraphicsSettings) => void;
  onUpdateAudio: (a: AudioSettings) => void;
}

const WEATHER_OPTIONS: { id: WeatherType; label: string; icon: typeof Sun }[] = [
  { id: 'clear', label: 'Clear', icon: Sun },
  { id: 'fog', label: 'Fog', icon: CloudFog },
  { id: 'rain', label: 'Rain', icon: CloudRain },
  { id: 'storm', label: 'Storm', icon: CloudLightning },
];

export function PauseSettingsModal({
  hud,
  progress,
  onResume,
  onRestart,
  onOpenGarage,
  onOpenMap,
  onReturnMenu,
  onSetTimePreset,
  onSetTimeHours,
  onSetAutoCycle,
  onSetWeather,
  onSetGraphicsPreset,
  onUpdateGraphics,
  onUpdateAudio,
}: PauseSettingsModalProps) {
  const g = progress.graphics;
  const a = progress.audio;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/68 backdrop-blur-md p-4">
      <div className="w-full max-w-4xl max-h-[90vh] rounded-2xl bg-zinc-950/94 border border-white/12 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Paused & Settings</h2>
            <p className="text-xs text-zinc-400 font-mono-num">
              {hud.backend} · {hud.fps} FPS · {hud.carName}
            </p>
          </div>
          <button
            type="button"
            onClick={onResume}
            className="p-2 rounded-lg bg-white/8 hover:bg-white/16 text-white transition-colors cursor-pointer"
            aria-label="Resume"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto solara-scroll p-6 grid grid-cols-1 md:grid-cols-2 gap-8">
          {/* Left Column: Session Actions + World Atmosphere */}
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={onResume}
                className="col-span-2 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-sm transition-colors cursor-pointer"
              >
                Resume Driving
              </button>
              <button
                type="button"
                onClick={onOpenGarage}
                className="py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Garage
              </button>
              <button
                type="button"
                onClick={onOpenMap}
                className="py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                World Map
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="py-2.5 rounded-lg bg-white/8 hover:bg-white/14 text-white text-xs font-medium transition-colors cursor-pointer"
              >
                Reset / Restart
              </button>
              <button
                type="button"
                onClick={onReturnMenu}
                className="py-2.5 rounded-lg bg-white/8 hover:bg-red-500/25 text-zinc-200 hover:text-red-200 text-xs font-medium transition-colors cursor-pointer"
              >
                Main Menu
              </button>
            </div>

            {/* Weather Selector */}
            <div>
              <div className="text-xs font-semibold text-white mb-2.5">Weather</div>
              <div className="grid grid-cols-4 gap-2">
                {WEATHER_OPTIONS.map((w) => {
                  const Icon = w.icon;
                  const active = progress.weather === w.id;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => onSetWeather(w.id)}
                      className={`flex flex-col items-center gap-1 py-2.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                        active
                          ? 'bg-amber-500/20 border-amber-400 text-white'
                          : 'bg-white/5 border-white/10 text-zinc-300 hover:bg-white/10'
                      }`}
                    >
                      <Icon className={`w-4 h-4 ${active ? 'text-amber-400' : 'text-zinc-400'}`} />
                      <span>{w.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Time of Day Controls */}
            <div>
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-semibold text-white">Time of Day</span>
                <label className="flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={progress.autoCycleTime}
                    onChange={(e) => onSetAutoCycle(e.target.checked)}
                    className="accent-amber-500"
                  />
                  Auto cycle
                </label>
              </div>
              <div className="grid grid-cols-4 gap-2 mb-3">
                {(
                  [
                    { id: 'dawn', label: 'Dawn' },
                    { id: 'noon', label: 'Noon' },
                    { id: 'golden', label: 'Sunset' },
                    { id: 'night', label: 'Night' },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => onSetTimePreset(t.id)}
                    className="py-1.5 rounded-md bg-white/8 hover:bg-white/15 text-xs text-zinc-200 transition-colors cursor-pointer"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <input
                type="range"
                min={0}
                max={24}
                step={0.1}
                value={progress.timeOfDayHours}
                onChange={(e) => onSetTimeHours(parseFloat(e.target.value))}
                className="w-full solara-slider"
              />
              <div className="mt-1 flex justify-between text-[10px] text-zinc-400 font-mono-num">
                <span>00:00</span>
                <span className="text-white">
                  {String(Math.floor(progress.timeOfDayHours) % 24).padStart(2, '0')}:
                  {String(Math.floor((progress.timeOfDayHours % 1) * 60)).padStart(2, '0')}
                </span>
                <span>24:00</span>
              </div>
            </div>
          </div>

          {/* Right Column: Graphics & Audio */}
          <div className="space-y-6">
            <div>
              <div className="text-xs font-semibold text-white mb-2.5">Graphics Preset</div>
              <div className="grid grid-cols-4 gap-1.5 mb-4">
                {(['low', 'medium', 'high', 'ultra'] as GraphicsPreset[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => onSetGraphicsPreset(p)}
                    className={`py-2 rounded-md text-xs font-semibold capitalize transition-colors cursor-pointer ${
                      g.preset === p
                        ? 'bg-amber-500 text-zinc-950'
                        : 'bg-white/8 text-zinc-300 hover:bg-white/14'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>

              <div className="space-y-2.5 text-xs">
                {[
                  { key: 'shadows', label: 'Dynamic Shadows' },
                  { key: 'particles', label: 'Tire Smoke & Rain Particles' },
                  { key: 'postProcessing', label: 'Bloom, Glow & ACES Tone Mapping' },
                ].map((opt) => (
                  <label
                    key={opt.key}
                    className="flex items-center justify-between py-1.5 border-b border-white/8 cursor-pointer"
                  >
                    <span className="text-zinc-200">{opt.label}</span>
                    <input
                      type="checkbox"
                      checked={g[opt.key as keyof GraphicsSettings] as boolean}
                      onChange={(e) =>
                        onUpdateGraphics({ ...g, [opt.key]: e.target.checked })
                      }
                      className="accent-amber-500 w-4 h-4"
                    />
                  </label>
                ))}

                <div className="pt-2">
                  <div className="flex justify-between text-zinc-300 mb-1.5">
                    <span>Render Scale</span>
                    <span className="font-mono-num">{Math.round(g.renderScale * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.65}
                    max={1.25}
                    step={0.05}
                    value={g.renderScale}
                    onChange={(e) =>
                      onUpdateGraphics({ ...g, renderScale: parseFloat(e.target.value) })
                    }
                    className="w-full solara-slider"
                  />
                </div>
              </div>
            </div>

            {/* Audio */}
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold text-white mb-3">
                <Volume2 className="w-4 h-4 text-amber-400" />
                Audio
              </div>
              <div className="space-y-3 text-xs">
                <div>
                  <div className="flex justify-between text-zinc-300 mb-1">
                    <span>Master Volume</span>
                    <span className="font-mono-num">{Math.round(a.masterVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={a.masterVolume}
                    onChange={(e) =>
                      onUpdateAudio({ ...a, masterVolume: parseFloat(e.target.value) })
                    }
                    className="w-full solara-slider"
                  />
                </div>
                <div>
                  <div className="flex justify-between text-zinc-300 mb-1">
                    <span>Engine & Turbo</span>
                    <span className="font-mono-num">{Math.round(a.engineVolume * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.02}
                    value={a.engineVolume}
                    onChange={(e) =>
                      onUpdateAudio({ ...a, engineVolume: parseFloat(e.target.value) })
                    }
                    className="w-full solara-slider"
                  />
                </div>
                <label className="flex items-center justify-between pt-1 cursor-pointer">
                  <span className="text-zinc-200">Dynamic Racing Soundtrack</span>
                  <input
                    type="checkbox"
                    checked={a.musicEnabled}
                    onChange={(e) => onUpdateAudio({ ...a, musicEnabled: e.target.checked })}
                    className="accent-amber-500 w-4 h-4"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
