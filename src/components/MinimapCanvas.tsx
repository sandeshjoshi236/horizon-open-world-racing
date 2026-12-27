import { useEffect, useRef } from 'react';
import { RACE_EVENTS, WORLD_LANDMARKS } from '../game/catalog';
import { ROAD_PATHS, WORLD_HALF, getBiomeAt, getTerrainHeight } from '../game/terrain';
import { EventCheckpoint, MapMarkerEntity } from '../game/types';

// Pre-bake static terrain biome backdrop once onto an offscreen canvas for blazing 60fps map rendering
let cachedTerrainCanvas: HTMLCanvasElement | null = null;

function getTerrainBackdrop(size = 512): HTMLCanvasElement {
  if (cachedTerrainCanvas) return cachedTerrainCanvas;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(size, size);

  for (let py = 0; py < size; py++) {
    const wz = WORLD_HALF - (py / size) * WORLD_HALF * 2;
    for (let px = 0; px < size; px++) {
      const wx = -WORLD_HALF + (px / size) * WORLD_HALF * 2;
      const h = getTerrainHeight(wx, wz);
      const biome = getBiomeAt(wx, wz, h);

      let r = 46, g = 74, b = 42;
      if (h < 0.2) {
        r = 16; g = 52; b = 78;
      } else if (h < 4.5) {
        r = 168; g = 148; b = 104;
      } else if (biome === 'Desert') {
        r = 162; g = 122; b = 76;
      } else if (biome === 'Forest') {
        r = 32; g = 62; b = 32;
      } else if (biome === 'City') {
        r = 68; g = 72; b = 82;
      } else if (biome === 'Festival') {
        r = 92; g = 84; b = 68;
      } else if (h > 64) {
        r = 212; g = 218; b = 228;
      } else if (biome === 'Mountain' || h > 36) {
        r = 94; g = 92; b = 90;
      }

      const shade = Math.max(0.75, Math.min(1.22, 0.88 + h * 0.004));
      const idx = (py * size + px) * 4;
      img.data[idx] = Math.min(255, r * shade);
      img.data[idx + 1] = Math.min(255, g * shade);
      img.data[idx + 2] = Math.min(255, b * shade);
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Draw road network onto cached map
  const toX = (wx: number) => ((wx + WORLD_HALF) / (WORLD_HALF * 2)) * size;
  const toY = (wz: number) => ((WORLD_HALF - wz) / (WORLD_HALF * 2)) * size;

  for (const road of ROAD_PATHS) {
    ctx.beginPath();
    road.points.forEach((p, i) => {
      if (i === 0) ctx.moveTo(toX(p.x), toY(p.z));
      else ctx.lineTo(toX(p.x), toY(p.z));
    });
    if (road.closed) ctx.closePath();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = road.kind === 'dirt' ? 2.5 : road.kind === 'drag' ? 4.5 : 3.8;
    ctx.strokeStyle = road.kind === 'dirt' ? 'rgba(195,155,105,0.85)' : 'rgba(225,228,234,0.9)';
    ctx.stroke();
  }

  cachedTerrainCanvas = c;
  return c;
}

interface MinimapProps {
  playerX: number;
  playerZ: number;
  playerHeading: number;
  markers: MapMarkerEntity[];
  activeCheckpoint: EventCheckpoint | null;
  discoveredIds?: string[];
  onClick?: () => void;
}

export function MinimapCanvas({
  playerX,
  playerZ,
  playerHeading,
  markers,
  activeCheckpoint,
  onClick,
}: MinimapProps) {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const w = canvas.width;
    const h = canvas.height;
    const bg = getTerrainBackdrop(512);
    const zoomWorldSpan = 960; // meters visible across minimap

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(0, 0, w, h, 10);
    ctx.clip();

    // Fill ocean outside world bounds
    ctx.fillStyle = '#0c2336';
    ctx.fillRect(0, 0, w, h);

    const scale = w / zoomWorldSpan;
    const mapX = ((playerX + WORLD_HALF) / (WORLD_HALF * 2)) * bg.width;
    const mapY = ((WORLD_HALF - playerZ) / (WORLD_HALF * 2)) * bg.height;
    const srcSpan = (zoomWorldSpan / (WORLD_HALF * 2)) * bg.width;

    ctx.drawImage(
      bg,
      mapX - srcSpan / 2,
      mapY - srcSpan / 2,
      srcSpan,
      srcSpan,
      0,
      0,
      w,
      h
    );

    const toLocal = (wx: number, wz: number) => ({
      x: w * 0.5 + (wx - playerX) * scale,
      y: h * 0.5 - (wz - playerZ) * scale,
    });

    // Landmark pins
    ctx.fillStyle = '#38bdf8';
    for (const lm of WORLD_LANDMARKS) {
      const p = toLocal(lm.x, lm.z);
      if (p.x < -6 || p.x > w + 6 || p.y < -6 || p.y > h + 6) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // Event start pins
    ctx.fillStyle = '#f59e0b';
    for (const ev of RACE_EVENTS) {
      const p = toLocal(ev.startPos.x, ev.startPos.z);
      if (p.x < -6 || p.x > w + 6 || p.y < -6 || p.y > h + 6) continue;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }

    // Active race checkpoint ring
    if (activeCheckpoint) {
      const p = toLocal(activeCheckpoint.x, activeCheckpoint.z);
      const clampedX = Math.max(8, Math.min(w - 8, p.x));
      const clampedY = Math.max(8, Math.min(h - 8, p.y));
      ctx.strokeStyle = '#fbbf24';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(clampedX, clampedY, 6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Traffic & Opponents
    for (const m of markers) {
      if (m.kind === 'player') continue;
      const p = toLocal(m.x, m.z);
      if (p.x < -6 || p.x > w + 6 || p.y < -6 || p.y > h + 6) continue;
      ctx.fillStyle = m.kind === 'opponent' ? m.color ?? '#ef4444' : 'rgba(226,232,240,0.65)';
      ctx.beginPath();
      ctx.arc(p.x, p.y, m.kind === 'opponent' ? 4 : 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player directional chevron
    ctx.save();
    ctx.translate(w * 0.5, h * 0.5);
    ctx.rotate(playerHeading);
    ctx.fillStyle = '#f59e0b';
    ctx.strokeStyle = '#09090b';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3.5);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    ctx.restore();
  }, [playerX, playerZ, playerHeading, markers, activeCheckpoint]);

  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open world map"
      className="relative group block rounded-[11px] overflow-hidden border border-white/15 bg-zinc-950/70 shadow-2xl transition-transform hover:scale-[1.02] cursor-pointer focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <canvas ref={ref} width={186} height={140} className="block w-[186px] h-[140px]" />
    </button>
  );
}

export { getTerrainBackdrop };
