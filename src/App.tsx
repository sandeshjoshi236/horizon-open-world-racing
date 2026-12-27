import { useEffect, useRef, useState } from 'react';
import { GarageModal } from './components/GarageModal';
import { HudOverlay } from './components/HudOverlay';
import { MainMenu } from './components/MainMenu';
import { PauseSettingsModal } from './components/PauseSettingsModal';
import { WorldMapModal } from './components/WorldMapModal';
import { createDefaultProgress } from './game/catalog';
import { SolaraGameEngine } from './game/engine';
import { GameScreen, HudSnapshot, SavedProgress } from './game/types';

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<SolaraGameEngine | null>(null);

  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [screen, setScreen] = useState<GameScreen>('menu');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [progress, setProgress] = useState<SavedProgress>(() => createDefaultProgress());

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new SolaraGameEngine(
      canvas,
      (snap) => setHud(snap),
      (prog) => setProgress(prog)
    );
    engineRef.current = engine;

    let cancelled = false;
    engine
      .init()
      .then(() => {
        if (!cancelled) setReady(true);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to initialize 3D WebGL/WebGPU engine.');
        }
      });

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const changeScreen = (next: GameScreen) => {
    setScreen(next);
    engineRef.current?.setScreen(next);
  };

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-zinc-950">
      {/* Live Full-Viewport 3D Babylon.js Canvas */}
      <canvas
        ref={canvasRef}
        className="block w-full h-full outline-none touch-none"
      />

      {/* Sleek Loading Overlay */}
      {!ready && !error && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 text-white">
          <div className="font-display text-4xl font-bold tracking-wider">Solara Horizon</div>
          <div className="mt-4 w-48 h-1 rounded-full bg-white/12 overflow-hidden">
            <div className="h-full w-2/3 bg-amber-500 animate-pulse" />
          </div>
          <p className="mt-3 text-xs text-zinc-400">Building open world, shaders, and forests</p>
        </div>
      )}

      {/* WebGL/WebGPU Error Fallback */}
      {error && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-zinc-950 p-6 text-center">
          <div className="font-display text-2xl font-bold text-white">Graphics Context Unavailable</div>
          <p className="mt-2 max-w-md text-sm text-zinc-400">{error}</p>
        </div>
      )}

      {/* Active Screen Overlays */}
      {ready && hud && screen === 'menu' && (
        <MainMenu
          hud={hud}
          onPlay={() => changeScreen('playing')}
          onOpenGarage={() => changeScreen('garage')}
          onOpenMap={() => changeScreen('map')}
          onOpenSettings={() => changeScreen('paused')}
        />
      )}

      {ready && hud && screen === 'playing' && (
        <HudOverlay
          hud={hud}
          onOpenMap={() => changeScreen('map')}
          onOpenGarage={() => changeScreen('garage')}
          onOpenPause={() => changeScreen('paused')}
          onCycleCamera={() => engineRef.current?.cycleCamera()}
          onStartEvent={(id) => {
            engineRef.current?.startEvent(id);
            setScreen('playing');
          }}
          onLeaveEvent={() => engineRef.current?.leaveEvent()}
          onRestartEvent={() => engineRef.current?.restartEvent()}
        />
      )}

      {ready && screen === 'garage' && (
        <GarageModal
          progress={progress}
          onSelectVehicle={(id) => engineRef.current?.selectVehicle(id)}
          onUpdateCustomization={(id, p) => engineRef.current?.updateCustomization(id, p)}
          onPurchaseUpgrade={(id, key, cost) =>
            engineRef.current?.purchaseUpgrade(id, key, cost) ?? false
          }
          onDrive={() => changeScreen('playing')}
          onBack={() => changeScreen('playing')}
        />
      )}

      {ready && hud && screen === 'map' && (
        <WorldMapModal
          hud={hud}
          progress={progress}
          onStartEvent={(id) => {
            engineRef.current?.startEvent(id);
            setScreen('playing');
          }}
          onFastTravel={(x, z) => {
            engineRef.current?.fastTravel(x, z);
            setScreen('playing');
          }}
          onClose={() => changeScreen('playing')}
        />
      )}

      {ready && hud && screen === 'paused' && (
        <PauseSettingsModal
          hud={hud}
          progress={progress}
          onResume={() => changeScreen('playing')}
          onRestart={() => {
            engineRef.current?.restartEvent();
            setScreen('playing');
          }}
          onOpenGarage={() => changeScreen('garage')}
          onOpenMap={() => changeScreen('map')}
          onReturnMenu={() => changeScreen('menu')}
          onSetTimePreset={(p) => engineRef.current?.setTimePreset(p)}
          onSetTimeHours={(h) => engineRef.current?.setTimeOfDayHours(h)}
          onSetAutoCycle={(auto) => engineRef.current?.setAutoCycleTime(auto)}
          onSetWeather={(w) => engineRef.current?.setWeather(w)}
          onSetGraphicsPreset={(p) => engineRef.current?.setGraphicsPreset(p)}
          onUpdateGraphics={(g) => engineRef.current?.applyGraphicsSettings(g)}
          onUpdateAudio={(a) => engineRef.current?.applyAudioSettings(a)}
        />
      )}
    </div>
  );
}
