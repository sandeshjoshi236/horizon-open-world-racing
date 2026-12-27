import {
  Camera,
  Flag,
  Map as MapIcon,
  Pause,
  RotateCcw,
  Trophy,
  Wrench,
} from 'lucide-react';
import { RACE_EVENTS } from '../game/catalog';
import { CameraMode, HudSnapshot } from '../game/types';
import { MinimapCanvas } from './MinimapCanvas';

interface HudOverlayProps {
  hud: HudSnapshot;
  onOpenMap: () => void;
  onOpenGarage: () => void;
  onOpenPause: () => void;
  onCycleCamera: () => void;
  onStartEvent: (eventId: string) => void;
  onLeaveEvent: () => void;
  onRestartEvent: () => void;
}

function formatClock(hours: number): string {
  const h = Math.floor(hours) % 24;
  const m = Math.floor((hours - Math.floor(hours)) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

function formatTime(sec: number): string {
  const mins = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const tenths = Math.floor((sec * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

const CAMERA_LABEL: Record<CameraMode, string> = {
  chase: 'Chase',
  cockpit: 'Cockpit',
  hood: 'Hood',
  cinematic: 'Cinematic',
};

export function HudOverlay({
  hud,
  onOpenMap,
  onOpenGarage,
  onOpenPause,
  onCycleCamera,
  onStartEvent,
  onLeaveEvent,
  onRestartEvent,
}: HudOverlayProps) {
  const rpmPct = Math.max(0, Math.min(1, hud.rpm / Math.max(1, hud.redlineRpm)));
  const isRedline = rpmPct > 0.88;
  const nearbyEvent = hud.nearbyEventId
    ? RACE_EVENTS.find((e) => e.id === hud.nearbyEventId)
    : null;

  // SVG Tachometer Arc math
  const arcRadius = 74;
  const startDeg = 140;
  const sweepDeg = 220;
  const arcLen = (sweepDeg / 360) * 2 * Math.PI * arcRadius;
  const dashOffset = arcLen * (1 - rpmPct);

  const gearText = hud.gear === -1 ? 'R' : hud.gear === 0 ? 'N' : String(hud.gear);

  return (
    <div className="fixed inset-0 z-10 pointer-events-none">
      {/* Top-Left: Minimap + concise location & surface info */}
      <div className="absolute top-4 left-4 sm:top-5 sm:left-5 flex flex-col gap-2 pointer-events-auto">
        <MinimapCanvas
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          playerHeading={hud.playerHeading}
          markers={hud.markers}
          activeCheckpoint={hud.activeCheckpoint}
          onClick={onOpenMap}
        />
        <div className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-zinc-950/65 border border-white/10 backdrop-blur-md text-xs text-zinc-200">
          <span className="font-semibold text-white">{hud.biome}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span>{hud.surface}</span>
          <span aria-hidden="true" className="text-zinc-500">·</span>
          <span className="font-mono-num">{formatClock(hud.timeOfDayHours)}</span>
        </div>
      </div>

      {/* Top-Right: Active Event Telemetry OR Free-Roam Quick Actions & Credits */}
      <div className="absolute top-4 right-4 sm:top-5 sm:right-5 flex flex-col items-end gap-2.5">
        <div className="flex items-center gap-2 pointer-events-auto">
          <div className="hidden sm:flex items-center gap-3 px-3.5 py-2 rounded-lg bg-zinc-950/65 border border-white/10 backdrop-blur-md text-xs text-zinc-200 font-mono-num">
            <span className="text-amber-400 font-bold">${hud.credits.toLocaleString()}</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span>{hud.distanceKm.toFixed(1)} km</span>
          </div>
          <button
            type="button"
            onClick={onCycleCamera}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/85 border border-white/10 backdrop-blur-md text-xs text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Switch camera (C)"
          >
            <Camera className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{CAMERA_LABEL[hud.cameraMode]}</span>
          </button>
          <button
            type="button"
            onClick={onOpenGarage}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/85 border border-white/10 backdrop-blur-md text-xs text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Garage"
          >
            <Wrench className="w-3.5 h-3.5 text-zinc-200" />
          </button>
          <button
            type="button"
            onClick={onOpenMap}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/85 border border-white/10 backdrop-blur-md text-xs text-white transition-colors cursor-pointer whitespace-nowrap"
            title="World Map (M)"
          >
            <MapIcon className="w-3.5 h-3.5 text-sky-400" />
          </button>
          <button
            type="button"
            onClick={onOpenPause}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-950/65 hover:bg-zinc-900/85 border border-white/10 backdrop-blur-md text-xs text-white transition-colors cursor-pointer whitespace-nowrap"
            title="Pause / Settings (Esc)"
          >
            <Pause className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Active Race Event Card */}
        {hud.activeEvent && !hud.activeEvent.finished && (
          <div className="rounded-xl bg-zinc-950/75 border border-white/12 backdrop-blur-md px-4 py-3 text-right min-w-[215px]">
            <div className="text-[11px] font-medium text-amber-400 truncate max-w-[200px]">
              {hud.activeEvent.eventName}
            </div>
            <div className="mt-1 flex items-baseline justify-end gap-4">
              {hud.activeEvent.eventType === 'drift' ? (
                <div>
                  <div className="font-display text-2xl font-bold text-white font-mono-num">
                    {hud.activeEvent.driftScore.toLocaleString()}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Target {(hud.activeEvent.targetScore ?? 0).toLocaleString()}
                  </div>
                </div>
              ) : (
                <>
                  {hud.activeEvent.totalRacers > 1 && (
                    <div>
                      <span className="font-display text-3xl font-bold text-white font-mono-num">
                        {hud.activeEvent.position}
                      </span>
                      <span className="text-sm text-zinc-400 font-mono-num">
                        /{hud.activeEvent.totalRacers}
                      </span>
                    </div>
                  )}
                  <div className="font-display text-2xl font-bold text-white font-mono-num">
                    {formatTime(hud.activeEvent.elapsedSec)}
                  </div>
                </>
              )}
            </div>
            <div className="mt-1.5 flex items-center justify-end gap-2 text-[11px] text-zinc-300 font-mono-num">
              <span>
                Lap {hud.activeEvent.lap}/{hud.activeEvent.totalLaps}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>
                Gate {hud.activeEvent.checkpoint}/{hud.activeEvent.totalCheckpoints}
              </span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>{hud.activeEvent.distanceRemainingM}m</span>
            </div>
            <div className="mt-2 flex justify-end gap-2 pointer-events-auto">
              <button
                type="button"
                onClick={onRestartEvent}
                className="text-[11px] text-zinc-300 hover:text-white transition-colors cursor-pointer"
              >
                Restart
              </button>
              <span aria-hidden="true" className="text-zinc-600 text-[11px]">·</span>
              <button
                type="button"
                onClick={onLeaveEvent}
                className="text-[11px] text-zinc-300 hover:text-amber-400 transition-colors cursor-pointer"
              >
                Leave Event
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Center-Top: Live Drift Score Banner or Discovery Toast */}
      <div className="absolute top-6 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 max-w-md w-full px-4">
        {hud.activeEvent && hud.activeEvent.currentDriftPoints > 40 && (
          <div className="px-4 py-1.5 rounded-lg bg-zinc-950/75 border border-amber-500/40 backdrop-blur-md text-center">
            <div className="font-display text-2xl font-bold text-amber-400 font-mono-num">
              +{hud.activeEvent.currentDriftPoints.toLocaleString()}
              <span className="ml-2 text-base text-white">x{hud.activeEvent.driftCombo}</span>
            </div>
          </div>
        )}

        {hud.toast && (
          <div className="px-5 py-3 rounded-xl bg-zinc-950/85 border border-white/15 backdrop-blur-md text-center shadow-2xl">
            <div className="font-display text-base font-bold text-white">{hud.toast.title}</div>
            <div className="mt-0.5 text-xs text-zinc-300">{hud.toast.subtitle}</div>
            {hud.toast.credits && (
              <div className="mt-1 text-xs font-mono-num font-bold text-amber-400">
                +${hud.toast.credits.toLocaleString()}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Nearby Event Start Prompt */}
      {!hud.activeEvent && nearbyEvent && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2 pointer-events-auto">
          <button
            type="button"
            onClick={() => onStartEvent(nearbyEvent.id)}
            className="inline-flex items-center gap-3 px-5 py-3 rounded-xl bg-zinc-950/85 hover:bg-zinc-900 border border-amber-500/50 backdrop-blur-md shadow-2xl transition-transform hover:scale-[1.02] cursor-pointer"
          >
            <Flag className="w-4 h-4 text-amber-400" />
            <div className="text-left">
              <div className="font-display text-sm font-bold text-white">{nearbyEvent.name}</div>
              <div className="text-[11px] text-zinc-300">
                Press Enter or click to race · ${nearbyEvent.rewardCredits.toLocaleString()}
              </div>
            </div>
          </button>
        </div>
      )}

      {/* Event Finish Modal Card */}
      {hud.activeEvent && hud.activeEvent.finished && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/50 backdrop-blur-sm pointer-events-auto p-4">
          <div className="w-full max-w-md rounded-2xl bg-zinc-950/92 border border-white/15 p-7 text-center shadow-2xl">
            <Trophy
              className={`w-10 h-10 mx-auto ${hud.activeEvent.won ? 'text-amber-400' : 'text-zinc-400'}`}
            />
            <h2 className="mt-3 font-display text-3xl font-bold text-white">
              {hud.activeEvent.won ? 'Event Victory' : 'Event Complete'}
            </h2>
            <p className="mt-1 text-sm text-zinc-300">{hud.activeEvent.eventName}</p>

            <div className="mt-6 grid grid-cols-3 gap-3 border-y border-white/10 py-4 font-mono-num">
              <div>
                <div className="text-[11px] text-zinc-400">
                  {hud.activeEvent.eventType === 'drift' ? 'Score' : 'Finish'}
                </div>
                <div className="mt-0.5 font-display text-xl font-bold text-white">
                  {hud.activeEvent.eventType === 'drift'
                    ? hud.activeEvent.driftScore.toLocaleString()
                    : `#${hud.activeEvent.position}`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400">Time</div>
                <div className="mt-0.5 font-display text-xl font-bold text-white">
                  {formatTime(hud.activeEvent.elapsedSec)}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-zinc-400">Reward</div>
                <div className="mt-0.5 font-display text-xl font-bold text-amber-400">
                  +${hud.activeEvent.rewardEarned.toLocaleString()}
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-center gap-3">
              <button
                type="button"
                onClick={onRestartEvent}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-medium transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                Race Again
              </button>
              <button
                type="button"
                onClick={onLeaveEvent}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-display font-bold transition-colors cursor-pointer"
              >
                Continue Roaming
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bottom-Left: Quiet compact keybind hint */}
      <div className="hidden md:flex absolute bottom-5 left-5 items-center gap-2.5 text-[11px] text-zinc-200/75 bg-zinc-950/45 border border-white/10 backdrop-blur-sm rounded-lg px-3 py-1.5">
        <span>WASD Drive</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>Space Drift</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>Shift Boost</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>C Cam</span>
        <span aria-hidden="true" className="text-zinc-500">·</span>
        <span>R Reset</span>
      </div>

      {/* Bottom-Right: Forza-Inspired SVG Speedometer + Curved RPM Tachometer + Gear + Boost Bar */}
      <div className="absolute bottom-4 right-4 sm:bottom-5 sm:right-5 w-[200px] h-[182px] rounded-2xl bg-zinc-950/65 border border-white/12 backdrop-blur-md flex flex-col items-center justify-center shadow-2xl">
        <svg width="176" height="156" viewBox="0 0 176 156" className="overflow-visible">
          <g transform="translate(88, 92)">
            {/* Track Arc */}
            <circle
              r={arcRadius}
              fill="none"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} 999`}
              transform={`rotate(${startDeg})`}
            />
            {/* Redline Zone Arc */}
            <circle
              r={arcRadius}
              fill="none"
              stroke="rgba(239,68,68,0.42)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${arcLen * 0.14} 999`}
              strokeDashoffset={-arcLen * 0.86}
              transform={`rotate(${startDeg})`}
            />
            {/* Live RPM Arc */}
            <circle
              r={arcRadius}
              fill="none"
              stroke={isRedline ? '#ef4444' : hud.isBoosting ? '#38bdf8' : '#f59e0b'}
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray={`${arcLen} 999`}
              strokeDashoffset={dashOffset}
              transform={`rotate(${startDeg})`}
              className="transition-[stroke-dashoffset] duration-75"
            />
          </g>
        </svg>

        {/* Numeric Center Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-5">
          <div className="font-display text-[46px] leading-none font-extrabold text-white font-mono-num tracking-tight">
            {hud.speedKmh}
          </div>
          <div className="mt-1 flex items-center gap-2 text-[11px] font-medium text-zinc-400">
            <span>KM/H</span>
            <span aria-hidden="true" className="text-zinc-600">·</span>
            <span className="font-display font-bold text-amber-400 text-sm">
              {gearText}
            </span>
          </div>

          {/* Boost Bar */}
          <div className="mt-2.5 w-24 h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className={`h-full transition-all duration-100 ${
                hud.isBoosting ? 'bg-sky-400' : 'bg-amber-500'
              }`}
              style={{ width: `${hud.boostPct}%` }}
            />
          </div>
          <div className="mt-1 text-[10px] text-zinc-400 font-mono-num">
            {hud.rpm.toLocaleString()} rpm
          </div>
        </div>
      </div>
    </div>
  );
}
