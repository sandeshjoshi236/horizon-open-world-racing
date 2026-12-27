import { useEffect, useRef, useState } from 'react';
import { Compass, Flag, Navigation, X } from 'lucide-react';
import { RACE_EVENTS, WORLD_LANDMARKS } from '../game/catalog';
import { WORLD_HALF } from '../game/terrain';
import { HudSnapshot, SavedProgress } from '../game/types';
import { getTerrainBackdrop } from './MinimapCanvas';

interface WorldMapModalProps {
  hud: HudSnapshot;
  progress: SavedProgress;
  onStartEvent: (eventId: string) => void;
  onFastTravel: (x: number, z: number) => void;
  onClose: () => void;
}

export function WorldMapModal({
  hud,
  progress,
  onStartEvent,
  onFastTravel,
  onClose,
}: WorldMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<string | null>(RACE_EVENTS[0].id);
  const [selectedLandmarkId, setSelectedLandmarkId] = useState<string | null>(null);

  const selectedEvent = selectedEventId
    ? RACE_EVENTS.find((e) => e.id === selectedEventId) ?? null
    : null;
  const selectedLandmark = selectedLandmarkId
    ? WORLD_LANDMARKS.find((l) => l.id === selectedLandmarkId) ?? null
    : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const size = canvas.width;
    const bg = getTerrainBackdrop(512);
    ctx.drawImage(bg, 0, 0, size, size);

    const toX = (wx: number) => ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * size;
    const toY = (wz: number) => ((WORLD_HALF - wz) / (WORLD_HALF * 2)) * size;

    // Preview route of selected event
    if (selectedEvent) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(toX(selectedEvent.startPos.x), toY(selectedEvent.startPos.z));
      for (const cp of selectedEvent.checkpoints) {
        ctx.lineTo(toX(cp.x), toY(cp.z));
      }
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.stroke();
      ctx.restore();
    }

    // Landmark pins
    for (const lm of WORLD_LANDMARKS) {
      const discovered = progress.discoveredLandmarkIds.includes(lm.id);
      const px = toX(lm.x);
      const py = toY(lm.z);
      ctx.fillStyle = discovered ? '#38bdf8' : 'rgba(148,163,184,0.85)';
      ctx.strokeStyle = selectedLandmarkId === lm.id ? '#fff' : '#09090b';
      ctx.lineWidth = selectedLandmarkId === lm.id ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.arc(px, py, selectedLandmarkId === lm.id ? 8 : 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Event pins
    for (const ev of RACE_EVENTS) {
      const px = toX(ev.startPos.x);
      const py = toY(ev.startPos.z);
      const active = selectedEventId === ev.id;
      ctx.fillStyle = progress.completedEventIds.includes(ev.id) ? '#10b981' : '#f59e0b';
      ctx.strokeStyle = active ? '#fff' : '#09090b';
      ctx.lineWidth = active ? 2.5 : 1.5;
      ctx.beginPath();
      ctx.rect(px - (active ? 8 : 6), py - (active ? 8 : 6), active ? 16 : 12, active ? 16 : 12);
      ctx.fill();
      ctx.stroke();
    }

    // Player chevron
    ctx.save();
    ctx.translate(toX(hud.playerX), toY(hud.playerZ));
    ctx.rotate(hud.playerHeading);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(7, 8);
    ctx.lineTo(0, 4);
    ctx.lineTo(-7, 8);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }, [hud.playerX, hud.playerZ, hud.playerHeading, progress, selectedEvent, selectedEventId, selectedLandmarkId]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    const wx = -WORLD_HALF + nx * WORLD_HALF * 2;
    const wz = WORLD_HALF - ny * WORLD_HALF * 2;

    // Check if clicking an event pin
    for (const ev of RACE_EVENTS) {
      if (Math.hypot(wx - ev.startPos.x, wz - ev.startPos.z) < 120) {
        setSelectedEventId(ev.id);
        setSelectedLandmarkId(null);
        return;
      }
    }
    // Check if clicking a landmark pin
    for (const lm of WORLD_LANDMARKS) {
      if (Math.hypot(wx - lm.x, wz - lm.z) < 120) {
        setSelectedLandmarkId(lm.id);
        setSelectedEventId(null);
        return;
      }
    }
    // Otherwise fast travel directly to clicked world coordinate!
    onFastTravel(wx, wz);
  };

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-md p-4 md:p-8">
      <div className="w-full max-w-6xl h-[min(760px,92vh)] rounded-2xl bg-zinc-950 border border-white/12 flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-white/10">
          <div>
            <h2 className="font-display text-2xl font-bold text-white">Solara Island Map</h2>
            <p className="text-xs text-zinc-400">
              Click any pin to inspect or click anywhere on the island to fast travel
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex items-center gap-3 text-xs text-zinc-300 font-mono-num">
              <span>{progress.completedEventIds.length}/{RACE_EVENTS.length} events</span>
              <span aria-hidden="true" className="text-zinc-600">·</span>
              <span>{progress.discoveredLandmarkIds.length}/{WORLD_LANDMARKS.length} landmarks</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg bg-white/8 hover:bg-white/16 text-white transition-colors cursor-pointer"
              aria-label="Close map"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Map + Right Sidebar */}
        <div className="flex-1 flex flex-col lg:flex-row min-h-0">
          <div className="flex-1 flex items-center justify-center bg-[#0c2336] p-4 min-h-0 overflow-hidden">
            <canvas
              ref={canvasRef}
              width={680}
              height={680}
              onClick={handleCanvasClick}
              className="max-w-full max-h-full aspect-square rounded-xl border border-white/12 cursor-crosshair shadow-xl"
            />
          </div>

          <div className="w-full lg:w-[340px] border-t lg:border-t-0 lg:border-l border-white/10 flex flex-col min-h-0 bg-zinc-950">
            {/* Selected Item Details */}
            <div className="p-5 border-b border-white/10">
              {selectedEvent && (
                <div>
                  <div className="flex items-center gap-2 text-xs text-amber-400 font-medium capitalize">
                    <Flag className="w-3.5 h-3.5" />
                    {selectedEvent.type} · {selectedEvent.biome}
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-white">
                    {selectedEvent.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                    {selectedEvent.description}
                  </p>
                  <div className="mt-3 flex items-center gap-3 text-xs text-zinc-300 font-mono-num">
                    <span>${selectedEvent.rewardCredits.toLocaleString()}</span>
                    <span aria-hidden="true" className="text-zinc-600">·</span>
                    <span>{selectedEvent.laps} lap{selectedEvent.laps > 1 ? 's' : ''}</span>
                    {selectedEvent.opponentCount > 0 && (
                      <>
                        <span aria-hidden="true" className="text-zinc-600">·</span>
                        <span>{selectedEvent.opponentCount} AI</span>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onStartEvent(selectedEvent.id)}
                    className="mt-4 w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 font-display font-bold text-sm transition-colors cursor-pointer"
                  >
                    Launch Event
                  </button>
                </div>
              )}

              {selectedLandmark && (
                <div>
                  <div className="flex items-center gap-2 text-xs text-sky-400 font-medium">
                    <Compass className="w-3.5 h-3.5" />
                    Landmark · {selectedLandmark.biome}
                  </div>
                  <h3 className="mt-1 font-display text-xl font-bold text-white">
                    {selectedLandmark.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-zinc-300 leading-relaxed">
                    {selectedLandmark.description}
                  </p>
                  <button
                    type="button"
                    onClick={() => onFastTravel(selectedLandmark.x, selectedLandmark.z)}
                    className="mt-4 w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-lg bg-sky-500 hover:bg-sky-400 text-zinc-950 font-display font-bold text-sm transition-colors cursor-pointer"
                  >
                    <Navigation className="w-4 h-4" />
                    Fast Travel
                  </button>
                </div>
              )}
            </div>

            {/* Scrollable Event List */}
            <div className="flex-1 overflow-y-auto solara-scroll p-3 space-y-1">
              <div className="px-2 py-1 text-[11px] font-medium text-zinc-400">Events</div>
              {RACE_EVENTS.map((ev) => {
                const active = selectedEventId === ev.id;
                const done = progress.completedEventIds.includes(ev.id);
                return (
                  <button
                    key={ev.id}
                    type="button"
                    onClick={() => {
                      setSelectedEventId(ev.id);
                      setSelectedLandmarkId(null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      active ? 'bg-amber-500/18 text-white' : 'hover:bg-white/6 text-zinc-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{ev.name}</div>
                      <div className="text-[11px] text-zinc-400 capitalize">
                        {ev.type} · {ev.biome}
                      </div>
                    </div>
                    <span className={`text-[10px] font-mono-num shrink-0 ${done ? 'text-emerald-400' : 'text-amber-400'}`}>
                      {done ? 'Done' : `$${Math.round(ev.rewardCredits / 1000)}k`}
                    </span>
                  </button>
                );
              })}

              <div className="px-2 pt-3 pb-1 text-[11px] font-medium text-zinc-400">Landmarks</div>
              {WORLD_LANDMARKS.map((lm) => {
                const active = selectedLandmarkId === lm.id;
                const disc = progress.discoveredLandmarkIds.includes(lm.id);
                return (
                  <button
                    key={lm.id}
                    type="button"
                    onClick={() => {
                      setSelectedLandmarkId(lm.id);
                      setSelectedEventId(null);
                    }}
                    className={`w-full text-left px-3 py-2 rounded-lg transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                      active ? 'bg-sky-500/18 text-white' : 'hover:bg-white/6 text-zinc-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold truncate">{lm.name}</div>
                      <div className="text-[11px] text-zinc-400">{lm.biome}</div>
                    </div>
                    <span className={`text-[10px] shrink-0 ${disc ? 'text-sky-400' : 'text-zinc-500'}`}>
                      {disc ? 'Found' : 'Hidden'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
