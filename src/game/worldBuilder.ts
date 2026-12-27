import {
  Color3,
  CreateBox,
  CreateCylinder,
  CreateGround,
  CreateIcoSphere,
  CreateSphere,
  CreateTorus,
  Effect,
  Matrix,
  Mesh,
  MeshBuilder,
  PBRMaterial,
  Quaternion,
  Scene,
  ShaderMaterial,
  StandardMaterial,
  Texture,
  Vector3,
  VertexData,
} from '@babylonjs/core';
import { RACE_EVENTS, WORLD_LANDMARKS } from './catalog';
import {
  ROAD_PATHS,
  WORLD_HALF,
  WORLD_SIZE,
  WATER_LEVEL,
  getBiomeAt,
  getRoadInfo,
  getTerrainHeight,
} from './terrain';
import { ProceduralTexturePack } from './textures';

export interface WorldCollider {
  x: number;
  z: number;
  radius: number;
  height: number;
}

export interface BuiltWorld {
  skyMat: ShaderMaterial;
  waterMat: ShaderMaterial;
  roadMat: PBRMaterial;
  dirtRoadMat: PBRMaterial;
  buildingMat: PBRMaterial;
  lampBulbMat: StandardMaterial;
  terrainMat: PBRMaterial;
  colliders: WorldCollider[];
  landmarkBeacons: Map<string, Mesh>;
  eventBeacons: Map<string, Mesh>;
  checkpointRing: Mesh;
  checkpointBeams: Mesh[];
  festivalLights: Mesh[];
  dispose: () => void;
}

// Register custom GLSL shaders once
function registerWorldShaders() {
  if (!Effect.ShadersStore['solaraSkyVertexShader']) {
    Effect.ShadersStore['solaraSkyVertexShader'] = `
      precision highp float;
      attribute vec3 position;
      uniform mat4 worldViewProjection;
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = position;
        gl_Position = worldViewProjection * vec4(position, 1.0);
      }
    `;
  }

  if (!Effect.ShadersStore['solaraSkyFragmentShader']) {
    Effect.ShadersStore['solaraSkyFragmentShader'] = `
      precision highp float;
      varying vec3 vWorldDir;
      uniform vec3 uSunDir;
      uniform vec3 uMoonDir;
      uniform float uTime;
      uniform float uCloudCover;
      uniform float uDayFactor; // 1 = day, 0 = night
      uniform float uSunsetFactor;
      uniform float uStormFactor;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i);
        float b = hash(i + vec2(1.0, 0.0));
        float c = hash(i + vec2(0.0, 1.0));
        float d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }

      float fbm(vec2 p) {
        float v = 0.0;
        float a = 0.5;
        mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
        for (int i = 0; i < 5; i++) {
          v += a * noise(p);
          p = rot * p * 2.04 + vec2(1.7, 9.2);
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -0.2, 1.0);
        float up = max(dir.y, 0.0);

        // Day / Sunset / Night Rayleigh-inspired gradients
        vec3 dayZenith = vec3(0.16, 0.42, 0.82);
        vec3 dayHorizon = vec3(0.66, 0.80, 0.94);

        vec3 sunsetZenith = vec3(0.18, 0.22, 0.46);
        vec3 sunsetHorizon = vec3(0.98, 0.48, 0.20);

        vec3 nightZenith = vec3(0.015, 0.024, 0.062);
        vec3 nightHorizon = vec3(0.045, 0.068, 0.13);

        vec3 zenith = mix(nightZenith, dayZenith, uDayFactor);
        vec3 horizon = mix(nightHorizon, dayHorizon, uDayFactor);
        zenith = mix(zenith, sunsetZenith, uSunsetFactor);
        horizon = mix(horizon, sunsetHorizon, uSunsetFactor);

        // Overcast storm dimming
        vec3 stormCol = mix(vec3(0.06, 0.075, 0.10), vec3(0.32, 0.36, 0.42), uDayFactor);
        zenith = mix(zenith, stormCol * 0.7, uStormFactor * 0.78);
        horizon = mix(horizon, stormCol, uStormFactor * 0.72);

        float grad = pow(1.0 - up, 2.3);
        vec3 sky = mix(zenith, horizon, grad);

        // Mie forward scattering glow around sun
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunHalo = pow(sunDot, 7.0) * 0.42 * (0.4 + 0.6 * uSunsetFactor + 0.4 * uDayFactor);
        float sunDisc = smoothstep(0.9986, 0.9995, sunDot);
        vec3 sunColor = mix(vec3(1.0, 0.52, 0.18), vec3(1.0, 0.95, 0.85), 1.0 - uSunsetFactor);
        sky += sunColor * (sunHalo + sunDisc * 3.0) * (1.0 - uStormFactor * 0.75) * smoothstep(-0.08, 0.05, uSunDir.y);

        // Moon disc & cool lunar halo
        float moonDot = max(dot(dir, normalize(uMoonDir)), 0.0);
        float moonDisc = smoothstep(0.9988, 0.9994, moonDot);
        float moonHalo = pow(moonDot, 22.0) * 0.25;
        sky += vec3(0.68, 0.80, 1.0) * (moonDisc * 1.4 + moonHalo) * (1.0 - uDayFactor * 0.85) * (1.0 - uStormFactor * 0.7);

        // Night stars
        if (uDayFactor < 0.55 && dir.y > 0.03) {
          vec2 starUV = dir.xz / (dir.y + 0.18) * 90.0;
          float s = hash(floor(starUV));
          if (s > 0.9945) {
            float twinkle = 0.65 + 0.35 * sin(uTime * 2.5 + s * 200.0);
            float starAlpha = (1.0 - uDayFactor * 1.8) * smoothstep(0.03, 0.24, dir.y) * (1.0 - uStormFactor);
            sky += vec3(0.85, 0.91, 1.0) * twinkle * starAlpha * 0.9;
          }
        }

        // Raymarched-style layered volumetric FBM clouds catching sun & moonlight
        if (dir.y > 0.015) {
          vec2 p = dir.xz / (dir.y + 0.14) * 1.45;
          vec2 drift = vec2(uTime * 0.012, uTime * 0.004);
          float d1 = fbm(p + drift);
          float d2 = fbm(p * 1.9 - drift * 0.7);
          float density = smoothstep(0.54 - uCloudCover * 0.24, 0.82, d1 * 0.72 + d2 * 0.35);

          // Sample offset toward light for volumetric self-shadowing
          vec2 lightStep = normalize(mix(uMoonDir.xz, uSunDir.xz, uDayFactor) + vec2(0.0001)) * 0.16;
          float litSample = fbm(p + drift + lightStep);
          float silverLining = clamp((d1 - litSample) * 2.8 + 0.55, 0.12, 1.15);

          // Sunlit warm cloud rims & moonlit cool cloud silver edges
          vec3 cloudBaseDay = mix(vec3(0.68, 0.74, 0.84), vec3(0.99, 0.97, 0.95), silverLining);
          vec3 cloudBaseSunset = mix(vec3(0.32, 0.20, 0.34), vec3(1.0, 0.62, 0.32), silverLining);
          vec3 cloudBaseNight = mix(vec3(0.025, 0.035, 0.068), vec3(0.24, 0.34, 0.52), silverLining * (0.4 + pow(moonDot, 4.0) * 1.5));

          vec3 cloudCol = mix(cloudBaseNight, cloudBaseDay, uDayFactor);
          cloudCol = mix(cloudCol, cloudBaseSunset, uSunsetFactor);
          cloudCol = mix(cloudCol, vec3(0.18, 0.20, 0.24) * (0.35 + uDayFactor * 0.65), uStormFactor * 0.72);

          // Forward scatter rim near sun or moon
          cloudCol += sunColor * pow(sunDot, 5.0) * 0.55 * (1.0 - uStormFactor * 0.6) * smoothstep(-0.08, 0.08, uSunDir.y);
          cloudCol += vec3(0.55, 0.72, 1.0) * pow(moonDot, 6.0) * 0.45 * (1.0 - uDayFactor);

          float horizonFade = smoothstep(0.015, 0.22, elev);
          sky = mix(sky, cloudCol, density * horizonFade * (0.72 + uStormFactor * 0.26));
        }

        // Subtle atmospheric horizon band below 0
        if (dir.y < 0.0) {
          sky = mix(horizon, horizon * 0.55, clamp(-dir.y * 4.0, 0.0, 1.0));
        }

        gl_FragColor = vec4(sky, 1.0);
      }
    `;
  }

  if (!Effect.ShadersStore['solaraWaterVertexShader']) {
    Effect.ShadersStore['solaraWaterVertexShader'] = `
      precision highp float;
      attribute vec3 position;
      attribute vec2 uv;
      uniform mat4 world;
      uniform mat4 worldViewProjection;
      uniform float uTime;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vec3 p = position;
        p.y += sin(p.x * 0.045 + uTime * 1.1) * 0.22 + cos(p.z * 0.055 + uTime * 0.9) * 0.18;
        vec4 wp = world * vec4(p, 1.0);
        vWorldPos = wp.xyz;
        vUv = uv;
        gl_Position = worldViewProjection * vec4(p, 1.0);
      }
    `;
  }

  if (!Effect.ShadersStore['solaraWaterFragmentShader']) {
    Effect.ShadersStore['solaraWaterFragmentShader'] = `
      precision highp float;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      uniform vec3 uCamPos;
      uniform vec3 uSunDir;
      uniform vec3 uFogColor;
      uniform float uFogDensity;
      uniform float uTime;
      uniform float uDayFactor;
      uniform float uSunsetFactor;

      void main() {
        vec2 wp = vWorldPos.xz;
        float w1 = sin(wp.x * 0.11 + uTime * 1.45) * 0.055;
        float w2 = cos(wp.y * 0.14 - uTime * 1.15) * 0.05;
        float w3 = sin((wp.x + wp.y) * 0.23 + uTime * 2.1) * 0.032;
        vec3 N = normalize(vec3(w1 + w3, 1.0, w2 - w3));

        vec3 V = normalize(uCamPos - vWorldPos);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.0);
        fresnel = clamp(fresnel * 0.88 + 0.08, 0.0, 0.95);

        vec3 deepCol = mix(vec3(0.015, 0.04, 0.09), vec3(0.03, 0.20, 0.36), uDayFactor);
        vec3 shallowCol = mix(vec3(0.02, 0.08, 0.14), vec3(0.06, 0.48, 0.56), uDayFactor);
        float distCenter = length(wp);
        float shoreBlend = 1.0 - smoothstep(1060.0, 1560.0, distCenter);
        vec3 waterCol = mix(deepCol, shallowCol, shoreBlend);

        vec3 skyRefl = mix(vec3(0.04, 0.07, 0.14), vec3(0.55, 0.72, 0.92), uDayFactor);
        skyRefl = mix(skyRefl, vec3(0.95, 0.52, 0.26), uSunsetFactor * 0.85);
        vec3 col = mix(waterCol, skyRefl, fresnel);

        // Specular sun / moon glints across waves
        vec3 L = normalize(uSunDir.y > 0.0 ? uSunDir : vec3(-uSunDir.x, -uSunDir.y + 0.25, -uSunDir.z));
        vec3 H = normalize(L + V);
        float spec = pow(max(dot(N, H), 0.0), 180.0);
        vec3 specCol = uSunDir.y > 0.0
          ? mix(vec3(1.0, 0.92, 0.78), vec3(1.0, 0.55, 0.24), uSunsetFactor)
          : vec3(0.65, 0.82, 1.0);
        col += specCol * spec * 1.9;

        // Shoreline gentle foam ripple
        float foam = smoothstep(1380.0, 1280.0, distCenter) * smoothstep(980.0, 1140.0, distCenter);
        foam *= 0.2 + 0.2 * sin(distCenter * 0.18 - uTime * 2.2);
        col = mix(col, vec3(0.85, 0.92, 0.96), clamp(foam * uDayFactor, 0.0, 0.45));

        // Exponential distance fog matching scene atmosphere
        float d = length(uCamPos - vWorldPos);
        float fog = 1.0 - exp(-pow(d * uFogDensity, 1.7));
        col = mix(col, uFogColor, clamp(fog, 0.0, 1.0));

        gl_FragColor = vec4(col, 0.94);
      }
    `;
  }
}

// Deterministic pseudo-random generator for reproducible world props
function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function buildOpenWorld(scene: Scene, textures: ProceduralTexturePack): BuiltWorld {
  registerWorldShaders();
  const colliders: WorldCollider[] = [];
  const disposables: { dispose: () => void }[] = [];

  // 1. Procedural Sky Dome with Raymarched Clouds catching sun & moonlight
  const skyDome = CreateSphere('skyDome', { diameter: 9600, segments: 32, sideOrientation: Mesh.BACKSIDE }, scene);
  skyDome.infiniteDistance = true;
  skyDome.isPickable = false;
  const skyMat = new ShaderMaterial(
    'solaraSkyMat',
    scene,
    { vertex: 'solaraSky', fragment: 'solaraSky' },
    {
      attributes: ['position'],
      uniforms: [
        'worldViewProjection',
        'uSunDir',
        'uMoonDir',
        'uTime',
        'uCloudCover',
        'uDayFactor',
        'uSunsetFactor',
        'uStormFactor',
      ],
    }
  );
  skyMat.setVector3('uSunDir', new Vector3(0.6, 0.35, -0.5).normalize());
  skyMat.setVector3('uMoonDir', new Vector3(-0.6, 0.4, 0.5).normalize());
  skyMat.setFloat('uTime', 0);
  skyMat.setFloat('uCloudCover', 0.45);
  skyMat.setFloat('uDayFactor', 1);
  skyMat.setFloat('uSunsetFactor', 0.35);
  skyMat.setFloat('uStormFactor', 0);
  skyMat.backFaceCulling = false;
  skyDome.material = skyMat;
  disposables.push(skyDome, skyMat);

  // 2. Vast Ocean Water Plane
  const waterMesh = CreateGround('oceanWater', { width: 9200, height: 9200, subdivisions: 48 }, scene);
  waterMesh.position.y = WATER_LEVEL;
  waterMesh.receiveShadows = false;
  waterMesh.isPickable = false;
  const waterMat = new ShaderMaterial(
    'solaraWaterMat',
    scene,
    { vertex: 'solaraWater', fragment: 'solaraWater' },
    {
      attributes: ['position', 'uv'],
      uniforms: [
        'world',
        'worldViewProjection',
        'uCamPos',
        'uSunDir',
        'uFogColor',
        'uFogDensity',
        'uTime',
        'uDayFactor',
        'uSunsetFactor',
      ],
      needAlphaBlending: true,
    }
  );
  waterMat.setVector3('uCamPos', Vector3.Zero());
  waterMat.setVector3('uSunDir', new Vector3(0.6, 0.35, -0.5).normalize());
  waterMat.setVector3('uFogColor', new Vector3(0.65, 0.72, 0.82));
  waterMat.setFloat('uFogDensity', 0.00052);
  waterMat.setFloat('uTime', 0);
  waterMat.setFloat('uDayFactor', 1);
  waterMat.setFloat('uSunsetFactor', 0.35);
  waterMesh.material = waterMat;
  disposables.push(waterMesh, waterMat);

  // 3. High-Resolution Biome-Blended Open-World Terrain Mesh
  const segs = 160;
  const terrainMesh = new Mesh('terrainMesh', scene);
  const positions: number[] = [];
  const indices: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];

  for (let iz = 0; iz <= segs; iz++) {
    const vz = iz / segs;
    const z = -WORLD_HALF + vz * WORLD_SIZE;
    for (let ix = 0; ix <= segs; ix++) {
      const vx = ix / segs;
      const x = -WORLD_HALF + vx * WORLD_SIZE;
      const h = getTerrainHeight(x, z);
      positions.push(x, h, z);
      uvs.push(vx, vz);

      // Rich biome vertex coloring
      const biome = getBiomeAt(x, z, h);
      let r = 0.24, g = 0.39, b = 0.16; // lush countryside grass
      if (h < 1.2) {
        // Wet shore sand
        r = 0.56; g = 0.49; b = 0.36;
      } else if (h < 4.5) {
        // Golden beach sand
        r = 0.76; g = 0.67; b = 0.48;
      } else if (biome === 'Desert') {
        const d = Math.max(0, Math.min(1, (h - 8) / 22));
        r = 0.74 - d * 0.1;
        g = 0.56 - d * 0.12;
        b = 0.34 - d * 0.09;
      } else if (biome === 'Forest') {
        r = 0.15; g = 0.29; b = 0.12;
      } else if (biome === 'City' || biome === 'Festival') {
        r = 0.29; g = 0.31; b = 0.32;
      } else if (h > 64) {
        // Alpine snow peaks
        r = 0.86; g = 0.89; b = 0.93;
      } else if (h > 36 || biome === 'Mountain') {
        // Slate granite cliffs
        const s = (h - 30) / 40;
        r = 0.34 + s * 0.16;
        g = 0.33 + s * 0.15;
        b = 0.32 + s * 0.15;
      }
      // Subtle gravel shoulder blend near roads
      const road = getRoadInfo(x, z);
      if (road.shoulderFactor > 0.3) {
        const m = (road.shoulderFactor - 0.3) * 0.45;
        r = r * (1 - m) + 0.32 * m;
        g = g * (1 - m) + 0.30 * m;
        b = b * (1 - m) + 0.27 * m;
      }
      colors.push(r, g, b, 1.0);
    }
  }

  for (let iz = 0; iz < segs; iz++) {
    for (let ix = 0; ix < segs; ix++) {
      const a = iz * (segs + 1) + ix;
      const b = a + 1;
      const c = a + (segs + 1);
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const vdata = new VertexData();
  vdata.positions = positions;
  vdata.indices = indices;
  vdata.normals = normals;
  vdata.uvs = uvs;
  vdata.colors = colors;
  vdata.applyToMesh(terrainMesh, false);

  const terrainMat = new PBRMaterial('terrainMat', scene);
  terrainMat.albedoTexture = textures.terrainDetail;
  terrainMat.bumpTexture = textures.terrainBump;
  terrainMat.bumpTexture.level = 0.45;
  terrainMat.metallic = 0.0;
  terrainMat.roughness = 0.92;
  terrainMesh.material = terrainMat;
  terrainMesh.receiveShadows = true;
  terrainMesh.freezeWorldMatrix();
  disposables.push(terrainMesh, terrainMat);

  // 4. PBR Asphalt & Dirt Ribbon Road Network
  const roadMat = new PBRMaterial('asphaltRoadMat', scene);
  roadMat.albedoTexture = textures.asphaltAlbedo;
  roadMat.bumpTexture = textures.asphaltBump;
  roadMat.bumpTexture.level = 0.35;
  roadMat.metallic = 0.04;
  roadMat.roughness = 0.72; // dynamically lowered when raining for wet reflections!
  roadMat.backFaceCulling = false;

  const dirtRoadMat = new PBRMaterial('dirtRoadMat', scene);
  dirtRoadMat.albedoTexture = textures.dirtAlbedo;
  dirtRoadMat.bumpTexture = textures.terrainBump;
  dirtRoadMat.bumpTexture.level = 0.55;
  dirtRoadMat.metallic = 0.0;
  dirtRoadMat.roughness = 0.95;
  dirtRoadMat.backFaceCulling = false;
  disposables.push(roadMat, dirtRoadMat);

  for (const road of ROAD_PATHS) {
    const pts = road.points;
    const n = pts.length;
    const rPos: number[] = [];
    const rUvs: number[] = [];
    const rIdx: number[] = [];
    const halfW = road.width * 0.5;
    let distAcc = 0;

    const totalVerts = road.closed ? n + 1 : n;
    for (let i = 0; i < totalVerts; i++) {
      const curr = pts[i % n];
      const prev = pts[(i - 1 + n) % n];
      const next = pts[(i + 1) % n];
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const inv = 1 / Math.max(0.001, Math.hypot(tx, tz));
      const nx = -tz * inv;
      const nz = tx * inv;

      if (i > 0) {
        distAcc += Math.hypot(curr.x - prev.x, curr.z - prev.z);
      }
      const vCoord = distAcc / 18;
      const lift = 0.06;

      rPos.push(curr.x - nx * halfW, curr.y + lift, curr.z - nz * halfW);
      rPos.push(curr.x + nx * halfW, curr.y + lift, curr.z + nz * halfW);
      rUvs.push(0, vCoord, 1, vCoord);
    }

    for (let i = 0; i < totalVerts - 1; i++) {
      const base = i * 2;
      rIdx.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }

    const rNorms: number[] = [];
    VertexData.ComputeNormals(rPos, rIdx, rNorms);
    const rv = new VertexData();
    rv.positions = rPos;
    rv.indices = rIdx;
    rv.normals = rNorms;
    rv.uvs = rUvs;

    const rMesh = new Mesh(`road_${road.id}`, scene);
    rv.applyToMesh(rMesh);
    rMesh.material = road.kind === 'dirt' ? dirtRoadMat : roadMat;
    rMesh.receiveShadows = true;
    rMesh.freezeWorldMatrix();
    disposables.push(rMesh);
  }

  // 5. Coastal Suspension Bridge Towers & Cables spanning the Southeast Bay
  const bridgeMat = new PBRMaterial('bridgeSteelMat', scene);
  bridgeMat.albedoColor = new Color3(0.76, 0.24, 0.16); // iconic coastal red-orange steel
  bridgeMat.metallic = 0.72;
  bridgeMat.roughness = 0.36;
  const cableMat = new StandardMaterial('bridgeCableMat', scene);
  cableMat.diffuseColor = new Color3(0.65, 0.68, 0.72);
  disposables.push(bridgeMat, cableMat);

  const bridgeTowerPositions = [
    { x: 965, z: -420, rot: -0.25 },
    { x: 992, z: -215, rot: 0.08 },
  ];
  for (const bt of bridgeTowerPositions) {
    const deckY = 17.5;
    for (const side of [-10.5, 10.5]) {
      const ox = Math.cos(bt.rot) * side;
      const oz = Math.sin(bt.rot) * side;
      const pillar = CreateBox('bridgePillar', { width: 2.8, height: 68, depth: 3.4 }, scene);
      pillar.position.set(bt.x + ox, deckY + 12, bt.z + oz);
      pillar.rotation.y = bt.rot;
      pillar.material = bridgeMat;
      pillar.freezeWorldMatrix();
      colliders.push({ x: bt.x + ox, z: bt.z + oz, radius: 2.4, height: 68 });
      disposables.push(pillar);
    }
    const crossTop = CreateBox('bridgeCrossTop', { width: 24, height: 3.2, depth: 2.6 }, scene);
    crossTop.position.set(bt.x, deckY + 42, bt.z);
    crossTop.rotation.y = bt.rot;
    crossTop.material = bridgeMat;
    crossTop.freezeWorldMatrix();
    const crossMid = CreateBox('bridgeCrossMid', { width: 24, height: 2.4, depth: 2.2 }, scene);
    crossMid.position.set(bt.x, deckY + 26, bt.z);
    crossMid.rotation.y = bt.rot;
    crossMid.material = bridgeMat;
    crossMid.freezeWorldMatrix();
    disposables.push(crossTop, crossMid);
  }
  // Bridge main deck support slab over bay water
  const deckSlab = CreateBox('bridgeDeck', { width: 20, height: 1.6, depth: 340 }, scene);
  deckSlab.position.set(978, 16.9, -315);
  deckSlab.rotation.y = 0.14;
  deckSlab.material = bridgeMat;
  deckSlab.freezeWorldMatrix();
  disposables.push(deckSlab);

  // 6. Mountain Pass Scenic Tunnel Arch
  const tunnelMat = new PBRMaterial('tunnelMat', scene);
  tunnelMat.albedoColor = new Color3(0.32, 0.33, 0.35);
  tunnelMat.roughness = 0.85;
  const tunnelArch = CreateTorus('mountainTunnel', { diameter: 26, thickness: 4.5, tessellation: 24 }, scene);
  tunnelArch.position.set(740, getTerrainHeight(740, 760) + 1.5, 760);
  tunnelArch.rotation.set(Math.PI / 2, 0.65, 0);
  tunnelArch.scaling.set(1.0, 2.4, 0.82);
  tunnelArch.material = tunnelMat;
  tunnelArch.freezeWorldMatrix();
  disposables.push(tunnelMat, tunnelArch);

  // 7. Solara Festival Hub Arches, Stage Towers & Checkered Drag Gate
  const festLights: Mesh[] = [];
  const archMat = new PBRMaterial('festArchMat', scene);
  archMat.albedoColor = new Color3(0.14, 0.15, 0.18);
  archMat.metallic = 0.78;
  archMat.roughness = 0.32;
  const festGlowMat = new StandardMaterial('festGlowMat', scene);
  festGlowMat.diffuseColor = new Color3(1, 0.65, 0.15);
  festGlowMat.emissiveColor = new Color3(1, 0.56, 0.08);
  const bannerMat = new StandardMaterial('festBannerMat', scene);
  bannerMat.diffuseTexture = textures.checkeredTex;
  disposables.push(archMat, festGlowMat, bannerMat);

  const festArchPositions = [
    { x: -160, z: -240, y: 12 }, // Drag strip start
    { x: -160, z: 120, y: 12 }, // Main festival plaza
    { x: -160, z: 700, y: 12 }, // Drag finish
  ];
  for (const fa of festArchPositions) {
    for (const s of [-12.5, 12.5]) {
      const post = CreateBox('festPost', { width: 1.8, height: 11, depth: 2.2 }, scene);
      post.position.set(fa.x + s, fa.y + 5.5, fa.z);
      post.material = archMat;
      post.freezeWorldMatrix();
      colliders.push({ x: fa.x + s, z: fa.z, radius: 1.4, height: 11 });
      disposables.push(post);
    }
    const beam = CreateBox('festBeam', { width: 27, height: 2.2, depth: 2.4 }, scene);
    beam.position.set(fa.x, fa.y + 10.6, fa.z);
    beam.material = bannerMat;
    beam.freezeWorldMatrix();
    const strip = CreateBox('festLightStrip', { width: 25, height: 0.45, depth: 2.65 }, scene);
    strip.position.set(fa.x, fa.y + 9.25, fa.z);
    strip.material = festGlowMat;
    strip.freezeWorldMatrix();
    festLights.push(strip);
    disposables.push(beam, strip);
  }

  // Festival grandstands flanking main plaza
  const standMat = new PBRMaterial('standMat', scene);
  standMat.albedoColor = new Color3(0.24, 0.26, 0.30);
  standMat.roughness = 0.7;
  for (const sx of [-196, -124]) {
    const stand = CreateBox('grandstand', { width: 14, height: 9, depth: 74 }, scene);
    stand.position.set(sx, 16.5, 120);
    stand.material = standMat;
    stand.freezeWorldMatrix();
    colliders.push({ x: sx, z: 120, radius: 9, height: 9 });
    disposables.push(stand);
  }
  disposables.push(standMat);

  // 8. Modern City Skyscrapers (textured glass facades with night emissive windows!)
  const buildingMat = new PBRMaterial('cityBuildingMat', scene);
  buildingMat.albedoTexture = textures.buildingAlbedo;
  buildingMat.emissiveTexture = textures.buildingEmissive;
  buildingMat.emissiveColor = new Color3(0.2, 0.2, 0.2); // boosted dynamically at night!
  buildingMat.metallic = 0.48;
  buildingMat.roughness = 0.28;
  disposables.push(buildingMat);

  const rand = seededRandom(202605);
  const citySlots: { x: number; z: number; w: number; d: number; h: number }[] = [];
  for (let gx = -900; gx <= -450; gx += 58) {
    for (let gz = -180; gz <= 520; gz += 62) {
      const cx = gx + (rand() - 0.5) * 18;
      const cz = gz + (rand() - 0.5) * 18;
      const rInfo = getRoadInfo(cx, cz);
      if (rInfo.distance < rInfo.width * 0.5 + 19) continue;
      const centerDist = Math.hypot(cx + 690, cz - 190);
      if (centerDist > 340) continue;
      const w = 22 + rand() * 18;
      const d = 22 + rand() * 18;
      const h = 28 + Math.max(0, 1 - centerDist / 340) * 95 + rand() * 28;
      citySlots.push({ x: cx, z: cz, w, d, h });
    }
  }
  for (const b of citySlots) {
    const baseH = getTerrainHeight(b.x, b.z);
    const tower = CreateBox('skyscraper', { width: b.w, height: b.h, depth: b.d }, scene);
    tower.position.set(b.x, baseH + b.h * 0.5 - 1, b.z);
    tower.material = buildingMat;
    tower.receiveShadows = true;
    tower.freezeWorldMatrix();
    colliders.push({ x: b.x, z: b.z, radius: Math.max(b.w, b.d) * 0.52, height: b.h });
    disposables.push(tower);
  }

  // Sierra Old Village cottages
  const wallMat = new PBRMaterial('villageWall', scene);
  wallMat.albedoColor = new Color3(0.84, 0.78, 0.68);
  wallMat.roughness = 0.88;
  const roofMat = new PBRMaterial('villageRoof', scene);
  roofMat.albedoColor = new Color3(0.62, 0.28, 0.18);
  roofMat.roughness = 0.8;
  disposables.push(wallMat, roofMat);

  for (let i = 0; i < 24; i++) {
    const vx = 290 + rand() * 260;
    const vz = 80 + rand() * 280;
    const rInfo = getRoadInfo(vx, vz);
    if (rInfo.distance < rInfo.width * 0.5 + 14) continue;
    const vy = getTerrainHeight(vx, vz);
    const bw = 9 + rand() * 6;
    const bd = 8 + rand() * 5;
    const bh = 5.5 + rand() * 3;
    const house = CreateBox('house', { width: bw, height: bh, depth: bd }, scene);
    house.position.set(vx, vy + bh * 0.5 - 0.5, vz);
    house.rotation.y = rand() * Math.PI;
    house.material = wallMat;
    house.freezeWorldMatrix();
    const roof = CreateCylinder('roof', { diameterTop: 0.4, diameterBottom: bw * 1.45, height: 3.4, tessellation: 4 }, scene);
    roof.position.set(vx, vy + bh + 1.1, vz);
    roof.rotation.y = house.rotation.y + Math.PI / 4;
    roof.material = roofMat;
    roof.freezeWorldMatrix();
    colliders.push({ x: vx, z: vz, radius: bw * 0.55, height: bh });
    disposables.push(house, roof);
  }

  // 9. GPU-Instanced Forests (2,200+ Trees via ThinInstances!)
  const trunkMat = new PBRMaterial('treeTrunkMat', scene);
  trunkMat.albedoColor = new Color3(0.28, 0.20, 0.14);
  trunkMat.roughness = 0.94;
  const pineMat = new PBRMaterial('pineFoliageMat', scene);
  pineMat.albedoColor = new Color3(0.11, 0.28, 0.13);
  pineMat.roughness = 0.88;
  const broadMat = new PBRMaterial('broadFoliageMat', scene);
  broadMat.albedoColor = new Color3(0.20, 0.38, 0.14);
  broadMat.roughness = 0.86;
  const cactusMat = new PBRMaterial('cactusMat', scene);
  cactusMat.albedoColor = new Color3(0.22, 0.39, 0.18);
  cactusMat.roughness = 0.82;
  const rockMat = new PBRMaterial('boulderMat', scene);
  rockMat.albedoColor = new Color3(0.46, 0.42, 0.37);
  rockMat.roughness = 0.92;
  disposables.push(trunkMat, pineMat, broadMat, cactusMat, rockMat);

  const trunkBase = CreateCylinder('pineTrunkBase', { diameterTop: 0.45, diameterBottom: 0.85, height: 5.5, tessellation: 6 }, scene);
  trunkBase.material = trunkMat;
  const pineCone1 = CreateCylinder('pineCone1', { diameterTop: 0.1, diameterBottom: 5.2, height: 7.5, tessellation: 7 }, scene);
  pineCone1.material = pineMat;
  const pineCone2 = CreateCylinder('pineCone2', { diameterTop: 0.08, diameterBottom: 3.8, height: 6.2, tessellation: 7 }, scene);
  pineCone2.material = pineMat;
  const broadCrown = CreateIcoSphere('broadCrown', { radius: 3.4, subdivisions: 1 }, scene);
  broadCrown.material = broadMat;
  const cactusBase = CreateCylinder('cactusBase', { diameterTop: 0.65, diameterBottom: 0.72, height: 4.5, tessellation: 6 }, scene);
  cactusBase.material = cactusMat;
  const rockBase = CreateIcoSphere('rockBase', { radius: 2.2, subdivisions: 1 }, scene);
  rockBase.material = rockMat;

  const trunkMatrices: number[] = [];
  const pine1Matrices: number[] = [];
  const pine2Matrices: number[] = [];
  const broadMatrices: number[] = [];
  const cactusMatrices: number[] = [];
  const rockMatrices: number[] = [];

  const tmpMat = new Matrix();
  const tmpScale = new Vector3();
  const tmpPos = new Vector3();
  const tmpRot = new Quaternion();

  const pushMatrix = (arr: number[], x: number, y: number, z: number, sx: number, sy: number, sz: number, yaw: number) => {
    tmpScale.set(sx, sy, sz);
    tmpPos.set(x, y, z);
    Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, tmpRot);
    Matrix.ComposeToRef(tmpScale, tmpRot, tmpPos, tmpMat);
    arr.push(...tmpMat.m);
  };

  for (let i = 0; i < 4200; i++) {
    const x = (rand() * 2 - 1) * 1450;
    const z = (rand() * 2 - 1) * 1450;
    const h = getTerrainHeight(x, z);
    if (h < 2.2) continue;
    const road = getRoadInfo(x, z);
    if (road.distance < road.width * 0.5 + 8.5) continue;
    const biome = getBiomeAt(x, z, h);
    if (biome === 'City' || biome === 'Festival') continue;
    // Skip drag strip & village plaza
    if (Math.hypot(x + 160, z - 120) < 160) continue;

    const yaw = rand() * Math.PI * 2;
    if (biome === 'Forest' || (biome === 'Mountain' && h < 54)) {
      const s = 0.8 + rand() * 1.15;
      pushMatrix(trunkMatrices, x, h + 2.4 * s, z, s, s, s, yaw);
      pushMatrix(pine1Matrices, x, h + 6.4 * s, z, s, s, s, yaw);
      pushMatrix(pine2Matrices, x, h + 10.6 * s, z, s, s, s, yaw);
    } else if (biome === 'Countryside' && rand() < 0.65) {
      const s = 0.85 + rand() * 0.9;
      pushMatrix(trunkMatrices, x, h + 2.1 * s, z, s, s * 0.9, s, yaw);
      pushMatrix(broadMatrices, x, h + 5.8 * s, z, s * 1.15, s * 0.95, s * 1.15, yaw);
    } else if (biome === 'Desert') {
      if (rand() < 0.36) {
        const s = 0.7 + rand() * 1.2;
        pushMatrix(cactusMatrices, x, h + 2.0 * s, z, s, s, s, yaw);
      } else if (rand() < 0.25) {
        const s = 1.0 + rand() * 2.4;
        pushMatrix(rockMatrices, x, h + 0.5 * s, z, s * 1.2, s * 0.7, s, yaw);
      }
    } else if (biome === 'Coast' && h > 3.2 && rand() < 0.28) {
      // Coastal palm-ish tall silhouettes
      const s = 0.8 + rand() * 0.7;
      pushMatrix(trunkMatrices, x, h + 3.2 * s, z, s * 0.55, s * 1.5, s * 0.55, yaw);
      pushMatrix(broadMatrices, x, h + 7.2 * s, z, s * 1.25, s * 0.45, s * 1.25, yaw);
    } else if (h > 40 && rand() < 0.22) {
      const s = 1.2 + rand() * 2.8;
      pushMatrix(rockMatrices, x, h + 0.4 * s, z, s * 1.3, s * 0.8, s * 1.1, yaw);
    }
  }

  const applyThin = (mesh: Mesh, arr: number[]) => {
    if (arr.length > 0) {
      mesh.thinInstanceSetBuffer('matrix', new Float32Array(arr), 16, true);
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.receiveShadows = false;
      mesh.isPickable = false;
      disposables.push(mesh);
    } else {
      mesh.dispose();
    }
  };
  applyThin(trunkBase, trunkMatrices);
  applyThin(pineCone1, pine1Matrices);
  applyThin(pineCone2, pine2Matrices);
  applyThin(broadCrown, broadMatrices);
  applyThin(cactusBase, cactusMatrices);
  applyThin(rockBase, rockMatrices);

  // 10. Roadside Streetlamps along Grand Highway & City (ThinInstanced + emissive bulbs at night)
  const poleMat = new PBRMaterial('lampPoleMat', scene);
  poleMat.albedoColor = new Color3(0.26, 0.28, 0.32);
  poleMat.metallic = 0.7;
  poleMat.roughness = 0.4;
  const lampBulbMat = new StandardMaterial('lampBulbMat', scene);
  lampBulbMat.diffuseColor = new Color3(1, 0.92, 0.75);
  lampBulbMat.emissiveColor = new Color3(0.1, 0.08, 0.05); // brightened dynamically at night!
  disposables.push(poleMat, lampBulbMat);

  const poleBase = CreateCylinder('lampPoleBase', { diameter: 0.22, height: 8.5, tessellation: 6 }, scene);
  poleBase.material = poleMat;
  const bulbBase = CreateBox('lampBulbBase', { width: 1.5, height: 0.25, depth: 0.65 }, scene);
  bulbBase.material = lampBulbMat;

  const poleMatrices: number[] = [];
  const bulbMatrices: number[] = [];

  for (const road of ROAD_PATHS) {
    if (road.kind === 'dirt') continue;
    const step = road.kind === 'city' ? 2 : 3;
    for (let i = 0; i < road.points.length; i += step) {
      const p = road.points[i];
      const next = road.points[(i + 1) % road.points.length];
      const tx = next.x - p.x;
      const tz = next.z - p.z;
      const inv = 1 / Math.max(0.001, Math.hypot(tx, tz));
      const nx = -tz * inv;
      const nz = tx * inv;
      const side = (i % (step * 2) === 0 ? 1 : -1) * (road.width * 0.5 + 1.8);
      const lx = p.x + nx * side;
      const lz = p.z + nz * side;
      const yaw = Math.atan2(nx, nz);
      pushMatrix(poleMatrices, lx, p.y + 4.2, lz, 1, 1, 1, yaw);
      pushMatrix(bulbMatrices, lx - nx * Math.sign(side) * 0.9, p.y + 8.35, lz - nz * Math.sign(side) * 0.9, 1, 1, 1, yaw);
    }
  }
  applyThin(poleBase, poleMatrices);
  applyThin(bulbBase, bulbMatrices);

  // 11. Subtle Event Start & Landmark Discovery Beacon Columns
  const landmarkBeacons = new Map<string, Mesh>();
  const lmMat = new StandardMaterial('landmarkBeaconMat', scene);
  lmMat.diffuseColor = new Color3(0.08, 0.72, 0.95);
  lmMat.emissiveColor = new Color3(0.06, 0.55, 0.85);
  lmMat.alpha = 0.28;
  lmMat.backFaceCulling = false;
  disposables.push(lmMat);

  for (const lm of WORLD_LANDMARKS) {
    const y = getTerrainHeight(lm.x, lm.z);
    const beacon = CreateCylinder(`lm_${lm.id}`, { diameterTop: 2.2, diameterBottom: 7.5, height: 65, tessellation: 14 }, scene);
    beacon.position.set(lm.x, y + 32.5, lm.z);
    beacon.material = lmMat;
    beacon.isPickable = false;
    landmarkBeacons.set(lm.id, beacon);
    disposables.push(beacon);
  }

  const eventBeacons = new Map<string, Mesh>();
  const evMat = new StandardMaterial('eventBeaconMat', scene);
  evMat.diffuseColor = new Color3(0.96, 0.62, 0.06);
  evMat.emissiveColor = new Color3(0.96, 0.55, 0.05);
  evMat.alpha = 0.34;
  evMat.backFaceCulling = false;
  disposables.push(evMat);

  for (const ev of RACE_EVENTS) {
    const y = getTerrainHeight(ev.startPos.x, ev.startPos.z);
    const beacon = CreateCylinder(`ev_${ev.id}`, { diameterTop: 3.5, diameterBottom: 12, height: 55, tessellation: 16 }, scene);
    beacon.position.set(ev.startPos.x, y + 27.5, ev.startPos.z);
    beacon.material = evMat;
    beacon.isPickable = false;
    eventBeacons.set(ev.id, beacon);
    disposables.push(beacon);
  }

  // 12. Active Race Checkpoint Gate (ground ring + twin vertical flare pillars)
  const cpMat = new StandardMaterial('checkpointGateMat', scene);
  cpMat.diffuseColor = new Color3(1, 0.72, 0.14);
  cpMat.emissiveColor = new Color3(1, 0.62, 0.06);
  cpMat.alpha = 0.85;
  const checkpointRing = CreateTorus('checkpointRing', { diameter: 24, thickness: 1.0, tessellation: 32 }, scene);
  checkpointRing.material = cpMat;
  checkpointRing.setEnabled(false);

  const checkpointBeams: Mesh[] = [];
  for (let i = 0; i < 2; i++) {
    const b = CreateCylinder(`cpBeam_${i}`, { diameterTop: 1.4, diameterBottom: 2.0, height: 32, tessellation: 12 }, scene);
    b.material = cpMat;
    b.setEnabled(false);
    checkpointBeams.push(b);
    disposables.push(b);
  }
  disposables.push(cpMat, checkpointRing);

  return {
    skyMat,
    waterMat,
    roadMat,
    dirtRoadMat,
    buildingMat,
    lampBulbMat,
    terrainMat,
    colliders,
    landmarkBeacons,
    eventBeacons,
    checkpointRing,
    checkpointBeams,
    festivalLights: festLights,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
    },
  };
}

// Helper for building a small glowing horizon-line marker used in garage/menu
export function createGaragePlatform(scene: Scene): Mesh {
  const mat = new PBRMaterial('garageFloorMat', scene);
  mat.albedoColor = new Color3(0.11, 0.12, 0.14);
  mat.metallic = 0.35;
  mat.roughness = 0.25;
  const plat = MeshBuilder.CreateCylinder('garagePlat', { diameter: 9.5, height: 0.25, tessellation: 48 }, scene);
  plat.material = mat;
  plat.setEnabled(false);
  return plat;
}

export function clearUnusedTextureRef(_t: Texture): void {
  // noop helper
}
