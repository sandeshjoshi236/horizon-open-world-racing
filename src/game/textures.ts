import { DynamicTexture, Scene, Texture } from '@babylonjs/core';

export interface ProceduralTexturePack {
  asphaltAlbedo: DynamicTexture;
  asphaltBump: DynamicTexture;
  dirtAlbedo: DynamicTexture;
  terrainDetail: DynamicTexture;
  terrainBump: DynamicTexture;
  buildingAlbedo: DynamicTexture;
  buildingEmissive: DynamicTexture;
  carbonAlbedo: DynamicTexture;
  smokePuff: DynamicTexture;
  rainStreak: DynamicTexture;
  sparkGlow: DynamicTexture;
  dashboardTex: DynamicTexture;
  checkeredTex: DynamicTexture;
}

function makeCanvasTex(name: string, size: number, scene: Scene, hasAlpha = false): [DynamicTexture, CanvasRenderingContext2D] {
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, true);
  tex.hasAlpha = hasAlpha;
  tex.anisotropicFilteringLevel = 8;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  return [tex, ctx];
}

export function createProceduralTextures(scene: Scene): ProceduralTexturePack {
  // 1. Asphalt Albedo (realistic aggregate noise + dual center lines + crisp shoulders)
  const [asphaltAlbedo, actx] = makeCanvasTex('asphaltAlbedo', 512, scene);
  actx.fillStyle = '#2d3036';
  actx.fillRect(0, 0, 512, 512);
  // Subtle wheel-track wear
  const wearGrad = actx.createLinearGradient(0, 0, 512, 0);
  wearGrad.addColorStop(0.0, 'rgba(18,20,24,0.35)');
  wearGrad.addColorStop(0.22, 'rgba(10,12,15,0.22)');
  wearGrad.addColorStop(0.36, 'rgba(20,22,26,0.08)');
  wearGrad.addColorStop(0.5, 'rgba(40,42,48,0.12)');
  wearGrad.addColorStop(0.64, 'rgba(20,22,26,0.08)');
  wearGrad.addColorStop(0.78, 'rgba(10,12,15,0.22)');
  wearGrad.addColorStop(1.0, 'rgba(18,20,24,0.35)');
  actx.fillStyle = wearGrad;
  actx.fillRect(0, 0, 512, 512);
  // Aggregate speckles
  for (let i = 0; i < 16000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 30 + Math.floor(Math.random() * 44);
    actx.fillStyle = `rgba(${v},${v + 2},${v + 4},0.48)`;
    actx.fillRect(x, y, Math.random() < 0.7 ? 2 : 1, Math.random() < 0.7 ? 2 : 1);
  }
  // White shoulder stripes
  actx.fillStyle = 'rgba(232,235,238,0.88)';
  actx.fillRect(18, 0, 10, 512);
  actx.fillRect(484, 0, 10, 512);
  // Warm amber center dashed stripes
  actx.fillStyle = 'rgba(240,180,55,0.92)';
  for (let y = 0; y < 512; y += 128) {
    actx.fillRect(250, y + 18, 12, 72);
  }
  // Subtle edge dirt transition
  asphaltAlbedo.wrapU = Texture.CLAMP_ADDRESSMODE;
  asphaltAlbedo.wrapV = Texture.WRAP_ADDRESSMODE;
  asphaltAlbedo.update();

  // 2. Asphalt Bump Map
  const [asphaltBump, abctx] = makeCanvasTex('asphaltBump', 512, scene);
  abctx.fillStyle = '#808080';
  abctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 20000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 70 + Math.floor(Math.random() * 115);
    abctx.fillStyle = `rgb(${v},${v},${v})`;
    abctx.fillRect(x, y, 2, 2);
  }
  asphaltBump.wrapU = Texture.CLAMP_ADDRESSMODE;
  asphaltBump.wrapV = Texture.WRAP_ADDRESSMODE;
  asphaltBump.update();

  // 3. Dirt Rally Road Albedo
  const [dirtAlbedo, dctx] = makeCanvasTex('dirtAlbedo', 512, scene);
  dctx.fillStyle = '#8e6c4b';
  dctx.fillRect(0, 0, 512, 512);
  const rutGrad = dctx.createLinearGradient(0, 0, 512, 0);
  rutGrad.addColorStop(0.0, 'rgba(92,66,44,0.45)');
  rutGrad.addColorStop(0.28, 'rgba(62,45,30,0.28)');
  rutGrad.addColorStop(0.5, 'rgba(156,120,84,0.22)');
  rutGrad.addColorStop(0.72, 'rgba(62,45,30,0.28)');
  rutGrad.addColorStop(1.0, 'rgba(92,66,44,0.45)');
  dctx.fillStyle = rutGrad;
  dctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 14000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const l = Math.random() > 0.5 ? 'rgba(190,152,110,0.28)' : 'rgba(64,45,30,0.28)';
    dctx.fillStyle = l;
    dctx.fillRect(x, y, 2 + Math.random() * 3, 2 + Math.random() * 2);
  }
  dirtAlbedo.wrapU = Texture.CLAMP_ADDRESSMODE;
  dirtAlbedo.wrapV = Texture.WRAP_ADDRESSMODE;
  dirtAlbedo.update();

  // 4. Terrain Detail Overlay (multiplies gently over vertex colors for grass/rock/sand crispness)
  const [terrainDetail, tdctx] = makeCanvasTex('terrainDetail', 512, scene);
  tdctx.fillStyle = '#dedede';
  tdctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 18000; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const v = 185 + Math.floor(Math.random() * 68);
    tdctx.fillStyle = `rgba(${v},${v},${v},0.42)`;
    tdctx.fillRect(x, y, 3, 3);
  }
  terrainDetail.uScale = 52;
  terrainDetail.vScale = 52;
  terrainDetail.wrapU = Texture.WRAP_ADDRESSMODE;
  terrainDetail.wrapV = Texture.WRAP_ADDRESSMODE;
  terrainDetail.update();

  // 5. Terrain Micro Bump
  const [terrainBump, tbctx] = makeCanvasTex('terrainBump', 256, scene);
  tbctx.fillStyle = '#808080';
  tbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    const v = 80 + Math.floor(Math.random() * 96);
    tbctx.fillStyle = `rgb(${v},${v},${v})`;
    tbctx.fillRect(x, y, 2, 2);
  }
  terrainBump.uScale = 64;
  terrainBump.vScale = 64;
  terrainBump.wrapU = Texture.WRAP_ADDRESSMODE;
  terrainBump.wrapV = Texture.WRAP_ADDRESSMODE;
  terrainBump.update();

  // 6. Modern City Skyscraper Facade + Night Emissive Windows
  const [buildingAlbedo, bctx] = makeCanvasTex('buildingAlbedo', 512, scene);
  const [buildingEmissive, bectx] = makeCanvasTex('buildingEmissive', 512, scene);
  bctx.fillStyle = '#252b34';
  bctx.fillRect(0, 0, 512, 512);
  bectx.fillStyle = '#000000';
  bectx.fillRect(0, 0, 512, 512);
  const cols = 8;
  const rows = 16;
  const cw = 512 / cols;
  const rh = 512 / rows;
  for (let r = 0; r < rows; r++) {
    // Concrete floor band
    bctx.fillStyle = '#3c434f';
    bctx.fillRect(0, r * rh, 512, 6);
    for (let c = 0; c < cols; c++) {
      const wx = c * cw + 8;
      const wy = r * rh + 9;
      const ww = cw - 16;
      const wh = rh - 14;
      const shade = 48 + Math.floor(Math.random() * 34);
      bctx.fillStyle = `rgb(${shade},${shade + 12},${shade + 26})`;
      bctx.fillRect(wx, wy, ww, wh);
      // Random lit office windows for night emissive
      const litRoll = Math.random();
      if (litRoll > 0.42) {
        const warm = Math.random() > 0.35;
        bectx.fillStyle = warm
          ? `rgba(255, ${195 + Math.floor(Math.random() * 45)}, ${120 + Math.floor(Math.random() * 60)}, 0.92)`
          : `rgba(145, 205, 255, 0.85)`;
        bectx.fillRect(wx + 2, wy + 2, ww - 4, wh - 4);
      }
    }
  }
  buildingAlbedo.wrapU = Texture.WRAP_ADDRESSMODE;
  buildingAlbedo.wrapV = Texture.WRAP_ADDRESSMODE;
  buildingEmissive.wrapU = Texture.WRAP_ADDRESSMODE;
  buildingEmissive.wrapV = Texture.WRAP_ADDRESSMODE;
  buildingAlbedo.update();
  buildingEmissive.update();

  // 7. Carbon Fiber Weave
  const [carbonAlbedo, cctx] = makeCanvasTex('carbonAlbedo', 128, scene);
  cctx.fillStyle = '#181a1f';
  cctx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 8) {
    for (let x = 0; x < 128; x += 8) {
      cctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#24272f' : '#121418';
      cctx.fillRect(x, y, 6, 4);
      cctx.fillStyle = ((x + y) / 8) % 2 === 0 ? '#1b1d23' : '#2b2f38';
      cctx.fillRect(x, y + 4, 6, 4);
    }
  }
  carbonAlbedo.uScale = 4;
  carbonAlbedo.vScale = 4;
  carbonAlbedo.wrapU = Texture.WRAP_ADDRESSMODE;
  carbonAlbedo.wrapV = Texture.WRAP_ADDRESSMODE;
  carbonAlbedo.update();

  // 8. Soft Tire Smoke Puff
  const [smokePuff, sctx] = makeCanvasTex('smokePuff', 128, scene, true);
  sctx.clearRect(0, 0, 128, 128);
  const sg = sctx.createRadialGradient(64, 64, 8, 64, 64, 60);
  sg.addColorStop(0, 'rgba(240,242,245,0.82)');
  sg.addColorStop(0.45, 'rgba(218,222,228,0.44)');
  sg.addColorStop(1, 'rgba(200,205,212,0)');
  sctx.fillStyle = sg;
  sctx.fillRect(0, 0, 128, 128);
  smokePuff.update();

  // 9. Rain Streak
  const [rainStreak, rctx] = makeCanvasTex('rainStreak', 64, scene, true);
  rctx.clearRect(0, 0, 64, 64);
  const rg = rctx.createLinearGradient(32, 0, 32, 64);
  rg.addColorStop(0, 'rgba(190,220,255,0)');
  rg.addColorStop(0.5, 'rgba(215,235,255,0.75)');
  rg.addColorStop(1, 'rgba(190,220,255,0)');
  rctx.fillStyle = rg;
  rctx.fillRect(30, 0, 4, 64);
  rainStreak.update();

  // 10. Spark / Flame Glow
  const [sparkGlow, spctx] = makeCanvasTex('sparkGlow', 64, scene, true);
  spctx.clearRect(0, 0, 64, 64);
  const spg = spctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  spg.addColorStop(0, 'rgba(255,255,230,1)');
  spg.addColorStop(0.35, 'rgba(255,175,60,0.85)');
  spg.addColorStop(1, 'rgba(255,90,20,0)');
  spctx.fillStyle = spg;
  spctx.fillRect(0, 0, 64, 64);
  sparkGlow.update();

  // 11. Cockpit Digital Gauge Cluster
  const [dashboardTex, dashCtx] = makeCanvasTex('dashboardTex', 256, scene);
  dashCtx.fillStyle = '#090b10';
  dashCtx.fillRect(0, 0, 256, 256);
  dashCtx.strokeStyle = '#f59e0b';
  dashCtx.lineWidth = 6;
  dashCtx.beginPath();
  dashCtx.arc(128, 138, 78, Math.PI * 0.78, Math.PI * 2.18);
  dashCtx.stroke();
  dashCtx.strokeStyle = '#ef4444';
  dashCtx.beginPath();
  dashCtx.arc(128, 138, 78, Math.PI * 1.85, Math.PI * 2.22);
  dashCtx.stroke();
  dashCtx.fillStyle = '#e5e7eb';
  dashCtx.font = 'bold 28px monospace';
  dashCtx.textAlign = 'center';
  dashCtx.fillText('SOLARA', 128, 128);
  dashCtx.fillStyle = '#f59e0b';
  dashCtx.font = 'bold 20px monospace';
  dashCtx.fillText('SPORT+', 128, 165);
  dashboardTex.update();

  // 12. Checkered Festival Finish Banner
  const [checkeredTex, chCtx] = makeCanvasTex('checkeredTex', 256, scene);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      chCtx.fillStyle = ((x + y) / 32) % 2 === 0 ? '#f4f4f5' : '#18181b';
      chCtx.fillRect(x, y, 32, 32);
    }
  }
  checkeredTex.uScale = 3;
  checkeredTex.vScale = 1;
  checkeredTex.update();

  return {
    asphaltAlbedo,
    asphaltBump,
    dirtAlbedo,
    terrainDetail,
    terrainBump,
    buildingAlbedo,
    buildingEmissive,
    carbonAlbedo,
    smokePuff,
    rainStreak,
    sparkGlow,
    dashboardTex,
    checkeredTex,
  };
}
