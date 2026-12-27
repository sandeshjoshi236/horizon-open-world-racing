import {
  Color3,
  Color4,
  DefaultRenderingPipeline,
  DirectionalLight,
  Engine,
  FreeCamera,
  GlowLayer,
  HemisphericLight,
  Matrix,
  Quaternion,
  Scene,
  ShadowGenerator,
  Vector3,
  WebGPUEngine,
} from '@babylonjs/core';
import {
  RACE_EVENTS,
  VEHICLES,
  WORLD_LANDMARKS,
  getEffectivePerformance,
  getVehicleById,
  loadProgress,
  saveProgress,
} from './catalog';
import { SolaraAudioEngine } from './audio';
import { BuiltCar, buildVehicleMesh } from './carBuilder';
import { EffectsManager } from './effects';
import { CarInput, CarPhysicsState, createInitialCarState, stepCarPhysics } from './physics';
import { ROAD_PATHS, getBiomeAt, getDriveSurfaceHeight } from './terrain';
import { ProceduralTexturePack, createProceduralTextures } from './textures';
import {
  ActiveEventHud,
  AudioSettings,
  CameraMode,
  CarCustomization,
  DiscoveryToast,
  GameScreen,
  GraphicsPreset,
  GraphicsSettings,
  HudSnapshot,
  MapMarkerEntity,
  RaceEvent,
  SavedProgress,
  TimePreset,
  WeatherType,
} from './types';
import { BuiltWorld, buildOpenWorld } from './worldBuilder';

interface TrafficCar {
  mesh: BuiltCar;
  pathIndex: number;
  pointT: number; // continuous index along grand_loop
  laneOffset: number;
  speedMs: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  color: string;
}

interface OpponentCar {
  mesh: BuiltCar;
  x: number;
  y: number;
  z: number;
  heading: number;
  speedMs: number;
  checkpointIdx: number;
  lap: number;
  finished: boolean;
  skillMult: number;
  lateralOffset: number;
  color: string;
  progressScore: number;
}

interface ActiveEventState {
  event: RaceEvent;
  lap: number;
  checkpointIdx: number;
  elapsedSec: number;
  driftScore: number;
  driftCombo: number;
  currentDriftPoints: number;
  driftGraceTimer: number;
  finished: boolean;
  won: boolean;
  rewardEarned: number;
}

export class SolaraGameEngine {
  private canvas: HTMLCanvasElement;
  private engine!: Engine | WebGPUEngine;
  private scene!: Scene;
  private backend: 'WebGPU' | 'WebGL2' | 'WebGL' = 'WebGL2';
  private textures!: ProceduralTexturePack;
  private world!: BuiltWorld;
  private effects!: EffectsManager;
  private audio = new SolaraAudioEngine();

  private camera!: FreeCamera;
  private sunLight!: DirectionalLight;
  private hemiLight!: HemisphericLight;
  private shadowGen: ShadowGenerator | null = null;
  private pipeline: DefaultRenderingPipeline | null = null;
  private glowLayer: GlowLayer | null = null;

  private playerMesh!: BuiltCar;
  private playerState!: CarPhysicsState;
  private traffic: TrafficCar[] = [];
  private opponents: OpponentCar[] = [];

  private progress: SavedProgress;
  private screen: GameScreen = 'menu';
  private cameraMode: CameraMode = 'chase';
  private activeEvent: ActiveEventState | null = null;
  private toast: DiscoveryToast | null = null;

  private keys = new Set<string>();
  private garageOrbitAngle = 0.65;
  private garageOrbitPitch = 0.24;
  private garageDragging = false;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private menuOrbitAngle = 0.4;
  private cinematicAngle = 0;

  private simTime = 0;
  private lightningTimer = 6;
  private lightningFlash = 0;
  private hudEmitAcc = 0;
  private saveAcc = 0;
  private disposed = false;

  private camPosSmooth = new Vector3();
  private camLookSmooth = new Vector3();

  private onHudUpdate: (snap: HudSnapshot) => void;
  private onProgressChange: (progress: SavedProgress) => void;

  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundResize: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerUp: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    onHudUpdate: (snap: HudSnapshot) => void,
    onProgressChange: (progress: SavedProgress) => void
  ) {
    this.canvas = canvas;
    this.onHudUpdate = onHudUpdate;
    this.onProgressChange = onProgressChange;
    this.progress = loadProgress();
    this.audio.applySettings(this.progress.audio);

    this.boundKeyDown = (e) => this.handleKeyDown(e);
    this.boundKeyUp = (e) => this.keys.delete(e.code);
    this.boundResize = () => this.engine?.resize();
    this.boundPointerDown = (e) => {
      if (this.screen === 'garage') {
        this.garageDragging = true;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
      }
      this.audio.unlock();
    };
    this.boundPointerMove = (e) => {
      if (this.screen === 'garage' && this.garageDragging) {
        const dx = e.clientX - this.lastPointerX;
        const dy = e.clientY - this.lastPointerY;
        this.lastPointerX = e.clientX;
        this.lastPointerY = e.clientY;
        this.garageOrbitAngle -= dx * 0.008;
        this.garageOrbitPitch = Math.max(0.08, Math.min(0.62, this.garageOrbitPitch + dy * 0.005));
      }
    };
    this.boundPointerUp = () => {
      this.garageDragging = false;
    };
  }

  public async init(): Promise<void> {
    // 1. Try WebGPU first if preferred & supported, else clean WebGL2/WebGL fallback
    let usedWebGPU = false;
    if (this.progress.graphics.preferWebGPU && typeof navigator !== 'undefined' && 'gpu' in navigator) {
      try {
        const supported = await WebGPUEngine.IsSupportedAsync;
        if (supported) {
          const wgpu = new WebGPUEngine(this.canvas, {
            antialias: true,
            adaptToDeviceRatio: true,
          });
          await wgpu.initAsync();
          this.engine = wgpu;
          this.backend = 'WebGPU';
          usedWebGPU = true;
        }
      } catch {
        usedWebGPU = false;
      }
    }

    if (!usedWebGPU) {
      const gl = new Engine(this.canvas, true, {
        preserveDrawingBuffer: false,
        stencil: true,
        powerPreference: 'high-performance',
        adaptToDeviceRatio: true,
      });
      this.engine = gl;
      this.backend = gl.webGLVersion >= 2 ? 'WebGL2' : 'WebGL';
    }

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.08, 0.1, 0.14, 1);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogColor = new Color3(0.65, 0.72, 0.82);
    this.scene.fogDensity = 0.00052;

    // 2. Camera
    this.camera = new FreeCamera('mainCam', new Vector3(-160, 18, -960), this.scene);
    this.camera.fov = 0.92;
    this.camera.minZ = 0.25;
    this.camera.maxZ = 12000;

    // 3. Lighting Rig (Sun Directional + Sky/Ground Hemispheric)
    this.hemiLight = new HemisphericLight('hemiLight', new Vector3(0, 1, 0), this.scene);
    this.hemiLight.intensity = 0.65;
    this.hemiLight.diffuse = new Color3(0.84, 0.9, 1.0);
    this.hemiLight.groundColor = new Color3(0.32, 0.28, 0.24);

    this.sunLight = new DirectionalLight('sunLight', new Vector3(-0.6, -0.5, 0.6), this.scene);
    this.sunLight.position = new Vector3(120, 140, -120);
    this.sunLight.intensity = 2.4;
    this.sunLight.diffuse = new Color3(1.0, 0.93, 0.82);
    this.sunLight.specular = new Color3(1.0, 0.95, 0.88);

    // 4. Procedural PBR Textures & Massive Open World
    this.textures = createProceduralTextures(this.scene);
    this.world = buildOpenWorld(this.scene, this.textures);
    this.effects = new EffectsManager(this.scene, this.textures);

    // 5. Post-processing & Dynamic Shadows
    this.setupGraphicsPipeline();

    // 6. Spawn Hero Player Vehicle overlooking the stunning Southern Coastal Highway!
    const startSpec = getVehicleById(this.progress.selectedVehicleId);
    this.playerState = createInitialCarState(-160, -960, Math.PI * 0.5, startSpec);
    this.rebuildPlayerCar();
    this.camPosSmooth.set(this.playerState.x - 10, this.playerState.y + 4, this.playerState.z);
    this.camLookSmooth.set(this.playerState.x + 8, this.playerState.y + 1.5, this.playerState.z);

    // 7. Ambient Open-World Highway Traffic
    this.spawnTraffic();

    // 8. Input Listeners & Render Loop
    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('resize', this.boundResize);
    this.canvas.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerup', this.boundPointerUp);

    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());

    this.applyGraphicsSettings(this.progress.graphics);
    this.onProgressChange({ ...this.progress });
    this.emitHud();

    this.engine.runRenderLoop(() => {
      if (this.disposed) return;
      const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
      this.tick(dt);
      this.scene.render();
    });
  }

  private setupGraphicsPipeline(): void {
    try {
      this.glowLayer = new GlowLayer('glow', this.scene, {
        mainTextureFixedSize: 512,
        blurKernelSize: 32,
      });
      this.glowLayer.intensity = 0.42;
    } catch {
      this.glowLayer = null;
    }

    try {
      const pipeline = new DefaultRenderingPipeline('defaultPipeline', true, this.scene, [this.camera]);
      pipeline.fxaaEnabled = true;
      pipeline.bloomEnabled = true;
      pipeline.bloomThreshold = 0.85;
      pipeline.bloomWeight = 0.28;
      pipeline.bloomKernel = 48;
      pipeline.sharpenEnabled = true;
      pipeline.sharpen.edgeAmount = 0.18;
      pipeline.imageProcessingEnabled = true;
      pipeline.imageProcessing.toneMappingEnabled = true;
      pipeline.imageProcessing.toneMappingType = 1; // ACES Filmic
      pipeline.imageProcessing.contrast = 1.08;
      pipeline.imageProcessing.exposure = 1.02;
      pipeline.imageProcessing.vignetteEnabled = true;
      pipeline.imageProcessing.vignetteWeight = 1.6;
      this.pipeline = pipeline;
    } catch {
      this.pipeline = null;
    }
  }

  public applyGraphicsSettings(settings: GraphicsSettings): void {
    this.progress.graphics = { ...settings };
    this.engine.setHardwareScalingLevel(1 / Math.max(0.65, Math.min(1.25, settings.renderScale)));

    if (settings.shadows) {
      if (!this.shadowGen) {
        const res = settings.preset === 'ultra' ? 2048 : settings.preset === 'high' ? 1536 : 1024;
        this.shadowGen = new ShadowGenerator(res, this.sunLight);
        this.shadowGen.useBlurExponentialShadowMap = true;
        this.shadowGen.blurKernel = 12;
        this.shadowGen.darkness = 0.42;
      }
      if (this.playerMesh) {
        this.playerMesh.root.getChildMeshes().forEach((m) => this.shadowGen?.addShadowCaster(m));
      }
    } else if (this.shadowGen) {
      this.shadowGen.dispose();
      this.shadowGen = null;
    }

    if (this.pipeline) {
      this.pipeline.bloomEnabled = settings.postProcessing;
      this.pipeline.sharpenEnabled = settings.postProcessing;
      this.pipeline.fxaaEnabled = settings.preset !== 'low';
    }
    if (this.glowLayer) {
      this.glowLayer.isEnabled = settings.postProcessing;
    }
    this.effects?.setEnabled(settings.particles);

    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  public setGraphicsPreset(preset: GraphicsPreset): void {
    const map: Record<GraphicsPreset, Partial<GraphicsSettings>> = {
      low: { shadows: false, reflections: false, particles: false, postProcessing: false, renderScale: 0.78 },
      medium: { shadows: true, reflections: true, particles: true, postProcessing: false, renderScale: 0.9 },
      high: { shadows: true, reflections: true, particles: true, postProcessing: true, renderScale: 1.0 },
      ultra: { shadows: true, reflections: true, particles: true, postProcessing: true, renderScale: 1.15 },
    };
    this.applyGraphicsSettings({ ...this.progress.graphics, preset, ...map[preset] });
  }

  public applyAudioSettings(audio: AudioSettings): void {
    this.progress.audio = { ...audio };
    this.audio.applySettings(audio);
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  private rebuildPlayerCar(): void {
    if (this.playerMesh) {
      this.playerMesh.dispose();
    }
    const spec = getVehicleById(this.progress.selectedVehicleId);
    const cust = this.progress.customizations[spec.id] ?? spec.defaultCustomization;
    this.playerMesh = buildVehicleMesh(this.scene, spec, cust, this.textures, true, 'player');
    if (this.shadowGen) {
      this.playerMesh.root.getChildMeshes().forEach((m) => this.shadowGen?.addShadowCaster(m));
    }
    this.syncCarTransform(this.playerMesh, this.playerState);
  }

  private spawnTraffic(): void {
    const loop = ROAD_PATHS.find((r) => r.id === 'grand_loop');
    if (!loop) return;
    const colors = ['#cbd5e1', '#334155', '#991b1b', '#1d4ed8', '#b45309', '#115e59', '#f8fafc', '#475569'];
    const count = 14;
    for (let i = 0; i < count; i++) {
      const spec = VEHICLES[i % 5 === 4 ? 4 : i % 4];
      const cust: CarCustomization = {
        ...spec.defaultCustomization,
        colorHex: colors[i % colors.length],
        spoiler: 'none',
        bodyKit: 'stock',
        finish: 'metallic',
      };
      const mesh = buildVehicleMesh(this.scene, spec, cust, this.textures, false, `traffic_${i}`);
      const t = (i / count) * loop.points.length;
      const idx = Math.floor(t);
      const pt = loop.points[idx];
      this.traffic.push({
        mesh,
        pathIndex: 0,
        pointT: t,
        laneOffset: i % 2 === 0 ? 4.2 : -4.2,
        speedMs: (i % 2 === 0 ? 1 : -1) * (16 + (i % 4) * 3.5),
        x: pt.x,
        y: pt.y,
        z: pt.z,
        heading: 0,
        color: cust.colorHex,
      });
    }
  }

  private spawnOpponents(ev: RaceEvent): void {
    this.clearOpponents();
    if (ev.opponentCount <= 0) return;
    const palette = ['#dc2626', '#2563eb', '#f59e0b', '#10b981', '#e4e4e7'];
    for (let i = 0; i < ev.opponentCount; i++) {
      const spec = ev.type === 'offroad' ? VEHICLES[4] : VEHICLES[(i + 1) % VEHICLES.length];
      const cust: CarCustomization = {
        ...spec.defaultCustomization,
        colorHex: palette[i % palette.length],
        spoiler: 'gt_wing',
        finish: 'pearl',
      };
      const mesh = buildVehicleMesh(this.scene, spec, cust, this.textures, false, `opp_${i}`);
      const row = Math.floor(i / 2) + 1;
      const side = i % 2 === 0 ? -4.2 : 4.2;
      const rightX = Math.cos(ev.startHeading);
      const rightZ = -Math.sin(ev.startHeading);
      const fwdX = Math.sin(ev.startHeading);
      const fwdZ = Math.cos(ev.startHeading);
      const ox = ev.startPos.x + rightX * side - fwdX * row * 6.5;
      const oz = ev.startPos.z + rightZ * side - fwdZ * row * 6.5;
      const oy = getDriveSurfaceHeight(ox, oz).height;
      mesh.root.position.set(ox, oy, oz);
      mesh.root.rotation.set(0, ev.startHeading, 0);

      this.opponents.push({
        mesh,
        x: ox,
        y: oy,
        z: oz,
        heading: ev.startHeading,
        speedMs: 0,
        checkpointIdx: 0,
        lap: 1,
        finished: false,
        skillMult: 0.84 + i * 0.045,
        lateralOffset: (i - 2) * 2.4,
        color: cust.colorHex,
        progressScore: 0,
      });
    }
  }

  private clearOpponents(): void {
    for (const o of this.opponents) o.mesh.dispose();
    this.opponents = [];
  }

  private handleKeyDown(e: KeyboardEvent): void {
    this.audio.unlock();
    this.keys.add(e.code);

    if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight' || e.code === 'Space') {
      e.preventDefault();
    }

    if (e.code === 'KeyC' && this.screen === 'playing') {
      this.cycleCamera();
    } else if (e.code === 'KeyM' && (this.screen === 'playing' || this.screen === 'map')) {
      this.setScreen(this.screen === 'map' ? 'playing' : 'map');
    } else if ((e.code === 'Escape' || e.code === 'KeyP') && this.screen !== 'menu') {
      this.setScreen(this.screen === 'playing' ? 'paused' : 'playing');
    } else if (e.code === 'KeyR' && this.screen === 'playing') {
      this.resetCarPosition();
    } else if (e.code === 'Enter' && this.screen === 'playing' && !this.activeEvent) {
      const nearby = this.findNearbyEventId();
      if (nearby) this.startEvent(nearby);
    }
  }

  // --- Public UI API ---
  public setScreen(screen: GameScreen): void {
    this.audio.unlock();
    this.screen = screen;
    if (screen === 'garage') {
      this.garageOrbitAngle = this.playerState.heading + 0.7;
    }
    this.emitHud();
  }

  public startGame(): void {
    this.audio.unlock();
    this.screen = 'playing';
    this.emitHud();
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['chase', 'cockpit', 'hood', 'cinematic'];
    const next = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.cameraMode = next;
    this.emitHud();
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.emitHud();
  }

  public selectVehicle(vehicleId: string): void {
    if (!VEHICLES.some((v) => v.id === vehicleId)) return;
    this.progress.selectedVehicleId = vehicleId;
    this.rebuildPlayerCar();
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
    this.emitHud();
  }

  public updateCustomization(vehicleId: string, partial: Partial<CarCustomization>): void {
    const spec = getVehicleById(vehicleId);
    const prev = this.progress.customizations[vehicleId] ?? spec.defaultCustomization;
    this.progress.customizations[vehicleId] = {
      ...prev,
      ...partial,
      upgrades: { ...prev.upgrades, ...(partial.upgrades ?? {}) },
    };
    if (this.progress.selectedVehicleId === vehicleId) {
      this.rebuildPlayerCar();
    }
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  public purchaseUpgrade(vehicleId: string, key: keyof CarCustomization['upgrades'], cost: number): boolean {
    const spec = getVehicleById(vehicleId);
    const cust = this.progress.customizations[vehicleId] ?? spec.defaultCustomization;
    const curLvl = cust.upgrades[key];
    if (curLvl >= 3 || this.progress.credits < cost) return false;
    this.progress.credits -= cost;
    cust.upgrades[key] = curLvl + 1;
    this.progress.customizations[vehicleId] = { ...cust, upgrades: { ...cust.upgrades } };
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
    this.audio.playCheckpoint();
    return true;
  }

  public setTimePreset(preset: TimePreset): void {
    const hours: Record<TimePreset, number> = {
      dawn: 6.3,
      noon: 12.6,
      golden: 17.3,
      night: 22.8,
    };
    this.progress.timeOfDayHours = hours[preset];
    this.progress.autoCycleTime = false;
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  public setTimeOfDayHours(hours: number): void {
    this.progress.timeOfDayHours = ((hours % 24) + 24) % 24;
    this.progress.autoCycleTime = false;
    this.onProgressChange({ ...this.progress });
  }

  public setAutoCycleTime(auto: boolean): void {
    this.progress.autoCycleTime = auto;
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  public setWeather(weather: WeatherType): void {
    this.progress.weather = weather;
    saveProgress(this.progress);
    this.onProgressChange({ ...this.progress });
  }

  public fastTravel(x: number, z: number, heading = 0): void {
    const spec = getVehicleById(this.progress.selectedVehicleId);
    this.playerState = createInitialCarState(x, z, heading, spec);
    this.effects.clearSkids();
    this.syncCarTransform(this.playerMesh, this.playerState);
    this.camPosSmooth.set(x - Math.sin(heading) * 9, this.playerState.y + 3.5, z - Math.cos(heading) * 9);
    this.camLookSmooth.set(x + Math.sin(heading) * 6, this.playerState.y + 1.2, z + Math.cos(heading) * 6);
    this.screen = 'playing';
    this.emitHud();
  }

  public resetCarPosition(): void {
    const spec = getVehicleById(this.progress.selectedVehicleId);
    this.playerState = createInitialCarState(this.playerState.x, this.playerState.z, this.playerState.heading, spec);
    this.effects.clearSkids();
    this.syncCarTransform(this.playerMesh, this.playerState);
  }

  public startEvent(eventId: string): void {
    const ev = RACE_EVENTS.find((e) => e.id === eventId);
    if (!ev) return;
    this.audio.unlock();
    const spec = getVehicleById(this.progress.selectedVehicleId);
    this.playerState = createInitialCarState(ev.startPos.x, ev.startPos.z, ev.startHeading, spec);
    this.effects.clearSkids();
    this.activeEvent = {
      event: ev,
      lap: 1,
      checkpointIdx: 0,
      elapsedSec: 0,
      driftScore: 0,
      driftCombo: 1,
      currentDriftPoints: 0,
      driftGraceTimer: 0,
      finished: false,
      won: false,
      rewardEarned: 0,
    };
    this.spawnOpponents(ev);
    this.screen = 'playing';
    this.camPosSmooth.set(
      ev.startPos.x - Math.sin(ev.startHeading) * 9.5,
      this.playerState.y + 3.8,
      ev.startPos.z - Math.cos(ev.startHeading) * 9.5
    );
    this.pushToast(ev.name, `${ev.type.toUpperCase()} · ${ev.laps} lap${ev.laps > 1 ? 's' : ''}`);
    this.emitHud();
  }

  public leaveEvent(): void {
    this.activeEvent = null;
    this.clearOpponents();
    this.world.checkpointRing.setEnabled(false);
    this.world.checkpointBeams.forEach((b) => b.setEnabled(false));
    this.emitHud();
  }

  public restartEvent(): void {
    if (this.activeEvent) {
      this.startEvent(this.activeEvent.event.id);
    } else {
      this.resetCarPosition();
      this.screen = 'playing';
    }
  }

  private pushToast(title: string, subtitle: string, credits?: number): void {
    this.toast = {
      id: `${Date.now()}_${Math.random()}`,
      title,
      subtitle,
      credits,
      timestamp: Date.now(),
    };
  }

  private findNearbyEventId(): string | null {
    for (const ev of RACE_EVENTS) {
      const d = Math.hypot(this.playerState.x - ev.startPos.x, this.playerState.z - ev.startPos.z);
      if (d < 28) return ev.id;
    }
    return null;
  }

  // --- Main Simulation Tick ---
  private tick(dt: number): void {
    this.simTime += dt;

    // 1. Dynamic Day/Night Cycle & Weather Atmosphere
    if (this.progress.autoCycleTime && this.screen === 'playing') {
      this.progress.timeOfDayHours = (this.progress.timeOfDayHours + dt * 0.06) % 24; // ~6.6 min full day cycle
    }
    const { isNight, wetFactor } = this.updateAtmosphere(dt);

    // 2. Player Controls & Driving Physics
    const input: CarInput =
      this.screen === 'playing' && (!this.activeEvent || !this.activeEvent.finished)
        ? {
            throttle: this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0,
            brake: this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0,
            steer:
              (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
              (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0),
            handbrake: this.keys.has('Space'),
            boost: this.keys.has('ShiftLeft') || this.keys.has('ShiftRight'),
          }
        : { throttle: 0, brake: 0, steer: 0, handbrake: true, boost: false };

    const spec = getVehicleById(this.progress.selectedVehicleId);
    const cust = this.progress.customizations[spec.id] ?? spec.defaultCustomization;

    if (this.screen === 'playing') {
      stepCarPhysics(this.playerState, input, spec, cust, this.world.colliders, wetFactor, dt);
      this.progress.totalDistanceKm += (this.playerState.speedMs * dt) / 1000;
      if (this.playerState.collidedIntensity > 0.1) {
        this.audio.playCollision(this.playerState.collidedIntensity);
      }
      this.checkLandmarks();
      this.updateActiveEvent(dt);
    }

    // 3. Update Hero Vehicle Visuals (Suspension, Wheels, Steering, Headlights, Brake Lights, Boost Flames)
    this.syncCarTransform(this.playerMesh, this.playerState);
    this.updateCarLightsAndFx(this.playerMesh, input, isNight || this.progress.weather !== 'clear', dt);

    // 4. Traffic & AI Race Opponents
    this.updateTraffic(dt, isNight);
    this.updateOpponents(dt, isNight);

    // 5. Tire Smoke, Skid Marks, Rain & Sparks
    const sinH = Math.sin(this.playerState.heading);
    const cosH = Math.cos(this.playerState.heading);
    const halfTrack = spec.dimensions.trackWidth * 0.5;
    const halfWb = spec.dimensions.wheelbase * 0.5;
    const rearL = new Vector3(
      this.playerState.x - cosH * halfTrack - sinH * halfWb,
      this.playerState.y + 0.16,
      this.playerState.z + sinH * halfTrack - cosH * halfWb
    );
    const rearR = new Vector3(
      this.playerState.x + cosH * halfTrack - sinH * halfWb,
      this.playerState.y + 0.16,
      this.playerState.z - sinH * halfTrack - cosH * halfWb
    );
    this.effects.update({
      rearLeft: rearL,
      rearRight: rearR,
      slipRatio: this.playerState.slipRatio,
      isOffroad: this.playerState.surface !== 'Asphalt',
      surface: this.playerState.surface,
      speedKmh: this.playerState.speedKmh,
      collidedIntensity: this.playerState.collidedIntensity,
      carPos: new Vector3(this.playerState.x, this.playerState.y, this.playerState.z),
      weather: this.progress.weather,
      dt,
    });

    // 6. Camera System (Menu Vista, Garage Turntable, Chase, Cockpit, Hood, Cinematic)
    this.updateCamera(dt, spec);

    // 7. Audio Engine
    const perf = getEffectivePerformance(spec, cust);
    this.audio.update({
      rpm: this.playerState.rpm,
      redlineRpm: perf.redlineRpm,
      throttle: input.throttle,
      gear: this.playerState.gear,
      speedKmh: this.playerState.speedKmh,
      slipRatio: this.playerState.slipRatio,
      isOffroad: this.playerState.surface !== 'Asphalt',
      isBoosting: this.playerState.isBoosting,
      weather: this.progress.weather,
      cylinderTone: perf.cylinderTone,
      active: this.screen === 'playing',
    });

    // 8. Throttled Toast Expiration & Periodic Save & HUD Snapshot Emit
    if (this.toast && Date.now() - this.toast.timestamp > 3800) {
      this.toast = null;
    }

    this.saveAcc += dt;
    if (this.saveAcc > 10) {
      this.saveAcc = 0;
      saveProgress(this.progress);
    }

    this.hudEmitAcc += dt;
    if (this.hudEmitAcc >= 0.045) {
      this.hudEmitAcc = 0;
      this.emitHud();
    }
  }

  private updateAtmosphere(dt: number): { isNight: boolean; wetFactor: number } {
    const h = this.progress.timeOfDayHours;
    // Sun angle around sky dome (6 = sunrise, 12 = zenith, 18 = sunset)
    const sunAngle = ((h - 6) / 24) * Math.PI * 2;
    const sunY = Math.sin(sunAngle);
    const sunX = Math.cos(sunAngle);
    const sunDir = new Vector3(sunX * 0.92, sunY, -0.35).normalize();
    const moonDir = sunDir.scale(-1).normalize();

    const dayFactor = Math.max(0, Math.min(1, (sunY + 0.14) / 0.55));
    const sunsetFactor = Math.max(0, 1 - Math.abs(sunY - 0.08) / 0.24) * (sunY > -0.22 ? 1 : 0);
    const isNight = dayFactor < 0.35;

    const weather = this.progress.weather;
    const stormFactor = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.58 : weather === 'fog' ? 0.35 : 0;
    const wetFactor = weather === 'storm' ? 1.0 : weather === 'rain' ? 0.72 : 0;

    // Storm lightning flashes!
    if (weather === 'storm') {
      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningFlash = 1.0;
        this.lightningTimer = 4 + Math.random() * 7;
      }
      this.lightningFlash = Math.max(0, this.lightningFlash - dt * 4.5);
    } else {
      this.lightningFlash = 0;
    }

    // Update sky & ocean GLSL shaders
    this.world.skyMat.setVector3('uSunDir', sunDir);
    this.world.skyMat.setVector3('uMoonDir', moonDir);
    this.world.skyMat.setFloat('uTime', this.simTime);
    this.world.skyMat.setFloat('uCloudCover', weather === 'clear' ? 0.42 : weather === 'fog' ? 0.65 : 0.9);
    this.world.skyMat.setFloat('uDayFactor', dayFactor);
    this.world.skyMat.setFloat('uSunsetFactor', sunsetFactor);
    this.world.skyMat.setFloat('uStormFactor', stormFactor);

    // Dynamic atmospheric fog matching sky horizon
    const fogDay = new Color3(0.66, 0.78, 0.92);
    const fogSunset = new Color3(0.92, 0.54, 0.28);
    const fogNight = new Color3(0.035, 0.055, 0.11);
    const fogCol = Color3.Lerp(fogNight, fogDay, dayFactor);
    Color3.LerpToRef(fogCol, fogSunset, sunsetFactor * 0.85, fogCol);
    if (stormFactor > 0.1) {
      Color3.LerpToRef(fogCol, new Color3(0.28, 0.32, 0.38).scale(0.35 + dayFactor * 0.65), stormFactor * 0.72, fogCol);
    }
    this.scene.fogColor.copyFrom(fogCol);
    this.scene.clearColor = new Color4(fogCol.r, fogCol.g, fogCol.b, 1);

    const fogDens =
      weather === 'fog' ? 0.0022 : weather === 'storm' ? 0.0014 : weather === 'rain' ? 0.00095 : 0.00046;
    this.scene.fogDensity = fogDens;

    this.world.waterMat.setVector3('uCamPos', this.camera.position);
    this.world.waterMat.setVector3('uSunDir', sunDir);
    this.world.waterMat.setVector3('uFogColor', new Vector3(fogCol.r, fogCol.g, fogCol.b));
    this.world.waterMat.setFloat('uFogDensity', fogDens);
    this.world.waterMat.setFloat('uTime', this.simTime);
    this.world.waterMat.setFloat('uDayFactor', dayFactor);
    this.world.waterMat.setFloat('uSunsetFactor', sunsetFactor);

    // Dynamic wet road glossy reflections during Rain/Storm!
    this.world.roadMat.roughness = 0.72 - wetFactor * 0.5;
    this.world.roadMat.metallic = 0.04 + wetFactor * 0.22;

    // Night emissive glow for skyscrapers & streetlamps
    const nightGlow = Math.max(0.08, (1 - dayFactor) * 1.45 + stormFactor * 0.35);
    this.world.buildingMat.emissiveColor.set(nightGlow, nightGlow * 0.94, nightGlow * 0.85);
    this.world.lampBulbMat.emissiveColor.set(nightGlow * 1.3, nightGlow * 1.05, nightGlow * 0.65);

    // Sun & Moon directional light following player for crisp local shadows
    const activeDir = sunY > -0.05 ? sunDir : moonDir;
    this.sunLight.direction.copyFrom(activeDir.scale(-1));
    this.sunLight.position.set(
      this.playerState.x + activeDir.x * 160,
      this.playerState.y + Math.max(40, activeDir.y * 160),
      this.playerState.z + activeDir.z * 160
    );

    const sunIntensity =
      (sunY > -0.05 ? 0.8 + dayFactor * 2.1 : 0.45) * (1 - stormFactor * 0.55) + this.lightningFlash * 3.8;
    this.sunLight.intensity = sunIntensity;
    if (sunY > -0.05) {
      Color3.LerpToRef(new Color3(1.0, 0.95, 0.86), new Color3(1.0, 0.56, 0.26), sunsetFactor, this.sunLight.diffuse);
    } else {
      this.sunLight.diffuse.set(0.55, 0.68, 0.98);
    }
    this.hemiLight.intensity = 0.22 + dayFactor * 0.58 + this.lightningFlash * 1.2;

    return { isNight, wetFactor };
  }

  private syncCarTransform(car: BuiltCar, st: CarPhysicsState): void {
    car.root.position.set(st.x, st.y, st.z);

    // Align chassis smoothly with terrain slope normal + heading yaw
    const fwdX = Math.sin(st.heading);
    const fwdZ = Math.cos(st.heading);
    const n = st.surfaceNormal;
    const slopePitch = Math.atan2(-(n.x * fwdX + n.z * fwdZ), n.y) * 0.85;
    const rightX = Math.cos(st.heading);
    const rightZ = -Math.sin(st.heading);
    const slopeRoll = Math.atan2(n.x * rightX + n.z * rightZ, n.y) * 0.85;

    if (!car.root.rotationQuaternion) car.root.rotationQuaternion = new Quaternion();
    Quaternion.RotationYawPitchRollToRef(st.heading, slopePitch, slopeRoll, car.root.rotationQuaternion);

    // Body pivot adds dynamic weight transfer squat/dive, lateral roll & suspension dip!
    car.bodyPivot.position.y = -st.suspensionComp * 0.08;
    car.bodyPivot.rotation.set(st.bodyPitch, 0, st.bodyRoll);

    // Functional Steering Wheel inside cockpit
    car.steeringWheel.rotation.z = -st.steerAngle * 2.1;

    // 4 Independent Suspension Wheels + Front Steering Knuckles + Rolling Spin
    for (const w of car.wheelNodes) {
      w.pivot.position.y = w.baseY + st.suspensionComp * 0.05;
      w.pivot.rotation.y = w.isFront ? st.steerAngle : 0;
      w.spin.rotation.x = st.wheelSpin;
    }
  }

  private updateCarLightsAndFx(car: BuiltCar, input: CarInput, headlightsOn: boolean, _dt: number): void {
    const hlEmit = headlightsOn ? 2.2 : 0.35;
    car.headlightMat.emissiveColor.set(hlEmit, hlEmit * 0.95, hlEmit * 0.84);

    for (const spot of car.headlightSpots) {
      spot.intensity = headlightsOn ? 7.5 : 0;
    }

    const braking = input.brake > 0.1 || input.handbrake;
    const tlEmit = braking ? 2.6 : headlightsOn ? 0.95 : 0.38;
    car.taillightMat.emissiveColor.set(tlEmit, tlEmit * 0.05, tlEmit * 0.05);

    const revEmit = this.playerState.gear === -1 ? 1.8 : 0;
    car.reverseMat.emissiveColor.set(revEmit, revEmit, revEmit);

    for (const flame of car.boostFlames) {
      flame.setEnabled(this.playerState.isBoosting);
      if (this.playerState.isBoosting) {
        const flicker = 0.85 + Math.random() * 0.55;
        flame.scaling.set(1, flicker, 1);
      }
    }
  }

  private updateTraffic(dt: number, isNight: boolean): void {
    const loop = ROAD_PATHS.find((r) => r.id === 'grand_loop');
    if (!loop) return;
    const n = loop.points.length;

    for (const t of this.traffic) {
      // Advance along spline by arc estimate
      t.pointT = (t.pointT + (t.speedMs * dt) / 14 + n) % n;
      const i0 = Math.floor(t.pointT) % n;
      const i1 = (i0 + 1) % n;
      const frac = t.pointT - Math.floor(t.pointT);
      const p0 = loop.points[i0];
      const p1 = loop.points[i1];

      const tx = p1.x - p0.x;
      const tz = p1.z - p0.z;
      const len = Math.max(0.001, Math.hypot(tx, tz));
      const nx = -tz / len;
      const nz = tx / len;

      t.x = p0.x + tx * frac + nx * t.laneOffset;
      t.z = p0.z + tz * frac + nz * t.laneOffset;
      t.y = p0.y + (p1.y - p0.y) * frac;
      t.heading = Math.atan2(tx * Math.sign(t.speedMs), tz * Math.sign(t.speedMs));

      t.mesh.root.position.set(t.x, t.y, t.z);
      t.mesh.root.rotation.set(0, t.heading, 0);
      const hl = isNight ? 1.8 : 0.25;
      t.mesh.headlightMat.emissiveColor.set(hl, hl * 0.94, hl * 0.82);

      // Gentle player-traffic collision
      const dx = this.playerState.x - t.x;
      const dz = this.playerState.z - t.z;
      const minD = 3.6;
      if (Math.abs(dx) < minD && Math.abs(dz) < minD) {
        const d = Math.hypot(dx, dz);
        if (d < minD && d > 0.01) {
          const rx = dx / d;
          const rz = dz / d;
          this.playerState.x += rx * (minD - d);
          this.playerState.z += rz * (minD - d);
          const vn = this.playerState.vx * rx + this.playerState.vz * rz;
          if (vn < 0) {
            this.playerState.vx -= 1.3 * vn * rx;
            this.playerState.vz -= 1.3 * vn * rz;
            this.playerState.collidedIntensity = Math.max(this.playerState.collidedIntensity, Math.min(1, -vn / 14));
          }
        }
      }
    }
  }

  private updateOpponents(dt: number, isNight: boolean): void {
    if (!this.activeEvent || this.opponents.length === 0) return;
    const ev = this.activeEvent.event;
    const cps = ev.checkpoints;

    for (const o of this.opponents) {
      if (o.finished) continue;
      const targetCp = cps[o.checkpointIdx % cps.length];
      const tx = targetCp.x + o.lateralOffset - o.x;
      const tz = targetCp.z - o.z;
      const dist = Math.hypot(tx, tz);

      if (dist < targetCp.width * 0.85) {
        o.checkpointIdx++;
        if (o.checkpointIdx >= cps.length) {
          o.checkpointIdx = 0;
          o.lap++;
          if (o.lap > ev.laps) {
            o.finished = true;
          }
        }
      }

      const desiredHeading = Math.atan2(tx, tz);
      let dH = desiredHeading - o.heading;
      while (dH > Math.PI) dH -= Math.PI * 2;
      while (dH < -Math.PI) dH += Math.PI * 2;
      o.heading += Math.max(-2.6 * dt, Math.min(2.6 * dt, dH * 3.4 * dt));

      // Smart rubber-banding speed target so races stay thrilling
      const baseMax = ev.type === 'drag' ? 78 : ev.type === 'offroad' ? 46 : 64;
      const turnSlow = Math.max(0.45, 1 - Math.abs(dH) * 0.65);
      const targetSpeed = baseMax * o.skillMult * turnSlow;
      o.speedMs += (targetSpeed - o.speedMs) * Math.min(1, dt * 1.45);

      o.x += Math.sin(o.heading) * o.speedMs * dt;
      o.z += Math.cos(o.heading) * o.speedMs * dt;
      o.y = getDriveSurfaceHeight(o.x, o.z).height;

      o.progressScore = o.lap * 10000 + o.checkpointIdx * 1000 - dist;
      o.mesh.root.position.set(o.x, o.y, o.z);
      o.mesh.root.rotation.set(0, o.heading, 0);
      const hl = isNight ? 1.8 : 0.25;
      o.mesh.headlightMat.emissiveColor.set(hl, hl * 0.94, hl * 0.82);
    }
  }

  private checkLandmarks(): void {
    for (const lm of WORLD_LANDMARKS) {
      if (this.progress.discoveredLandmarkIds.includes(lm.id)) continue;
      const d = Math.hypot(this.playerState.x - lm.x, this.playerState.z - lm.z);
      if (d < 48) {
        this.progress.discoveredLandmarkIds.push(lm.id);
        this.progress.credits += lm.rewardCredits;
        this.audio.playCheckpoint();
        this.pushToast(`Discovered: ${lm.name}`, lm.description, lm.rewardCredits);
        saveProgress(this.progress);
        this.onProgressChange({ ...this.progress });
      }
    }
  }

  private updateActiveEvent(dt: number): void {
    const ae = this.activeEvent;
    if (!ae || ae.finished) return;

    ae.elapsedSec += dt;

    // Live drift combo scoring in Drift events!
    if (ae.event.type === 'drift') {
      if (this.playerState.isDrifting && this.playerState.speedKmh > 25) {
        const gain = this.playerState.driftAngleDeg * this.playerState.speedKmh * 0.42 * dt;
        ae.currentDriftPoints += gain;
        ae.driftCombo = Math.min(5, 1 + Math.floor(ae.currentDriftPoints / 1200));
        ae.driftGraceTimer = 1.6;
      } else if (ae.currentDriftPoints > 0) {
        ae.driftGraceTimer -= dt;
        if (ae.driftGraceTimer <= 0) {
          ae.driftScore += Math.round(ae.currentDriftPoints * ae.driftCombo);
          ae.currentDriftPoints = 0;
          ae.driftCombo = 1;
        }
      }
    }

    const cp = ae.event.checkpoints[ae.checkpointIdx];
    const cpY = getDriveSurfaceHeight(cp.x, cp.z).height;
    this.world.checkpointRing.setEnabled(true);
    this.world.checkpointRing.position.set(cp.x, cpY + 0.5, cp.z);
    this.world.checkpointRing.scaling.setAll(cp.width / 24);
    this.world.checkpointRing.rotation.y += dt * 1.4;
    this.world.checkpointBeams[0].setEnabled(true);
    this.world.checkpointBeams[1].setEnabled(true);
    this.world.checkpointBeams[0].position.set(cp.x - cp.width * 0.48, cpY + 16, cp.z);
    this.world.checkpointBeams[1].position.set(cp.x + cp.width * 0.48, cpY + 16, cp.z);

    const dist = Math.hypot(this.playerState.x - cp.x, this.playerState.z - cp.z);
    if (dist < cp.width * 0.85) {
      this.audio.playCheckpoint();
      ae.checkpointIdx++;
      if (ae.checkpointIdx >= ae.event.checkpoints.length) {
        ae.checkpointIdx = 0;
        ae.lap++;
        if (ae.lap > ae.event.laps) {
          // Finish bank any pending drift points
          if (ae.currentDriftPoints > 0) {
            ae.driftScore += Math.round(ae.currentDriftPoints * ae.driftCombo);
            ae.currentDriftPoints = 0;
          }
          ae.finished = true;
          const pos = this.computeRacePosition();
          if (ae.event.type === 'drift') {
            ae.won = ae.driftScore >= (ae.event.targetScore ?? 8000);
          } else if (ae.event.type === 'timetrial') {
            ae.won = ae.elapsedSec <= (ae.event.targetTimeSec ?? 60);
          } else {
            ae.won = pos === 1;
          }
          ae.rewardEarned = ae.won ? ae.event.rewardCredits : Math.round(ae.event.rewardCredits * 0.45);
          this.progress.credits += ae.rewardEarned;
          if (!this.progress.completedEventIds.includes(ae.event.id)) {
            this.progress.completedEventIds.push(ae.event.id);
          }
          const prevBest = this.progress.bestTimesSec[ae.event.id];
          if (!prevBest || ae.elapsedSec < prevBest) {
            this.progress.bestTimesSec[ae.event.id] = ae.elapsedSec;
          }
          if (ae.event.type === 'drift') {
            const prevD = this.progress.bestDriftScores[ae.event.id] ?? 0;
            if (ae.driftScore > prevD) this.progress.bestDriftScores[ae.event.id] = ae.driftScore;
          }
          saveProgress(this.progress);
          this.onProgressChange({ ...this.progress });
          this.world.checkpointRing.setEnabled(false);
          this.world.checkpointBeams.forEach((b) => b.setEnabled(false));
        }
      }
    }
  }

  private computeRacePosition(): number {
    const ae = this.activeEvent;
    if (!ae || this.opponents.length === 0) return 1;
    const cp = ae.event.checkpoints[ae.checkpointIdx % ae.event.checkpoints.length];
    const dist = Math.hypot(this.playerState.x - cp.x, this.playerState.z - cp.z);
    const myScore = ae.lap * 10000 + ae.checkpointIdx * 1000 - dist;
    let rank = 1;
    for (const o of this.opponents) {
      if (o.progressScore > myScore) rank++;
    }
    return rank;
  }

  private updateCamera(dt: number, spec: (typeof VEHICLES)[number]): void {
    const st = this.playerState;
    const sinH = Math.sin(st.heading);
    const cosH = Math.cos(st.heading);

    if (this.screen === 'menu') {
      // Sweeping low-angle hero orbit overlooking coastal highway & glowing car!
      this.menuOrbitAngle += dt * 0.14;
      const dist = 8.4;
      const tx = st.x + Math.sin(this.menuOrbitAngle) * dist;
      const tz = st.z + Math.cos(this.menuOrbitAngle) * dist;
      const ty = st.y + 2.35 + Math.sin(this.simTime * 0.45) * 0.35;
      this.camera.position.set(tx, ty, tz);
      this.camera.setTarget(new Vector3(st.x, st.y + 0.95, st.z));
      this.camera.fov = 0.78;
      return;
    }

    if (this.screen === 'garage') {
      // Smooth interactive orbit turntable around player's live customized 3D car
      if (!this.garageDragging) {
        this.garageOrbitAngle += dt * 0.18;
      }
      const dist = 7.4;
      const tx = st.x + Math.sin(this.garageOrbitAngle) * Math.cos(this.garageOrbitPitch) * dist;
      const tz = st.z + Math.cos(this.garageOrbitAngle) * Math.cos(this.garageOrbitPitch) * dist;
      const ty = st.y + 0.8 + Math.sin(this.garageOrbitPitch) * dist;
      Vector3.LerpToRef(this.camera.position, new Vector3(tx, ty, tz), Math.min(1, dt * 8), this.camera.position);
      this.camera.setTarget(new Vector3(st.x, st.y + 0.75, st.z));
      this.camera.fov = 0.76;
      return;
    }

    const d = spec.dimensions;
    const speedFovBonus = Math.min(0.24, (st.speedKmh / 340) * 0.24) + (st.isBoosting ? 0.08 : 0);

    if (this.cameraMode === 'cockpit') {
      // Inside detailed interior looking over steering wheel & hood
      const offX = -cosH * 0.26;
      const offZ = sinH * 0.26;
      const pos = new Vector3(
        st.x + sinH * d.cockpitOffsetZ + offX,
        st.y + d.cockpitOffsetY,
        st.z + cosH * d.cockpitOffsetZ + offZ
      );
      const look = new Vector3(st.x + sinH * 28, st.y + d.cockpitOffsetY - 0.1, st.z + cosH * 28);
      this.camera.position.copyFrom(pos);
      this.camera.setTarget(look);
      this.camera.fov = 1.02 + speedFovBonus * 0.6;
      return;
    }

    if (this.cameraMode === 'hood') {
      const pos = new Vector3(st.x + sinH * d.hoodOffsetZ, st.y + d.hoodOffsetY, st.z + cosH * d.hoodOffsetZ);
      const look = new Vector3(st.x + sinH * 36, st.y + d.hoodOffsetY - 0.12, st.z + cosH * 36);
      this.camera.position.copyFrom(pos);
      this.camera.setTarget(look);
      this.camera.fov = 0.98 + speedFovBonus * 0.75;
      return;
    }

    if (this.cameraMode === 'cinematic') {
      this.cinematicAngle += dt * 0.55;
      const rad = 11.5;
      const desired = new Vector3(
        st.x + Math.sin(this.cinematicAngle + st.heading) * rad,
        st.y + 3.2 + Math.sin(this.simTime * 0.8) * 1.1,
        st.z + Math.cos(this.cinematicAngle + st.heading) * rad
      );
      Vector3.LerpToRef(this.camPosSmooth, desired, Math.min(1, dt * 6), this.camPosSmooth);
      Vector3.LerpToRef(this.camLookSmooth, new Vector3(st.x, st.y + 1.0, st.z), Math.min(1, dt * 9), this.camLookSmooth);
      this.camera.position.copyFrom(this.camPosSmooth);
      this.camera.setTarget(this.camLookSmooth);
      this.camera.fov = 0.8 + speedFovBonus * 0.5;
      return;
    }

    // Third-person Chase Camera with dynamic drift lag & speed pullback
    const chaseDist = 7.4 + Math.min(2.4, st.speedKmh / 140) + (st.isBoosting ? 1.1 : 0);
    const chaseH = 2.65 + (spec.vehicleClass === 'offroad' ? 0.65 : 0);
    const desiredPos = new Vector3(
      st.x - sinH * chaseDist,
      Math.max(getDriveSurfaceHeight(st.x - sinH * chaseDist, st.z - cosH * chaseDist).height + 1.2, st.y + chaseH),
      st.z - cosH * chaseDist
    );
    const desiredLook = new Vector3(st.x + sinH * 6.5, st.y + 1.25, st.z + cosH * 6.5);

    Vector3.LerpToRef(this.camPosSmooth, desiredPos, Math.min(1, dt * 8.5), this.camPosSmooth);
    Vector3.LerpToRef(this.camLookSmooth, desiredLook, Math.min(1, dt * 12), this.camLookSmooth);
    this.camera.position.copyFrom(this.camPosSmooth);
    this.camera.setTarget(this.camLookSmooth);
    this.camera.fov += (0.9 + speedFovBonus - this.camera.fov) * Math.min(1, dt * 6);
  }

  private emitHud(): void {
    const spec = getVehicleById(this.progress.selectedVehicleId);
    const cust = this.progress.customizations[spec.id] ?? spec.defaultCustomization;
    const perf = getEffectivePerformance(spec, cust);

    let aeHud: ActiveEventHud | null = null;
    let activeCp = null;
    if (this.activeEvent) {
      const ae = this.activeEvent;
      const cp = ae.event.checkpoints[ae.checkpointIdx % ae.event.checkpoints.length];
      activeCp = cp;
      aeHud = {
        eventId: ae.event.id,
        eventName: ae.event.name,
        eventType: ae.event.type,
        position: this.computeRacePosition(),
        totalRacers: this.opponents.length + 1,
        lap: Math.min(ae.lap, ae.event.laps),
        totalLaps: ae.event.laps,
        checkpoint: Math.min(ae.checkpointIdx + 1, ae.event.checkpoints.length),
        totalCheckpoints: ae.event.checkpoints.length,
        elapsedSec: ae.elapsedSec,
        driftScore: ae.driftScore,
        driftCombo: ae.driftCombo,
        currentDriftPoints: Math.round(ae.currentDriftPoints),
        targetScore: ae.event.targetScore,
        targetTimeSec: ae.event.targetTimeSec,
        distanceRemainingM: Math.round(Math.hypot(this.playerState.x - cp.x, this.playerState.z - cp.z)),
        finished: ae.finished,
        won: ae.won,
        rewardEarned: ae.rewardEarned,
      };
    }

    const markers: MapMarkerEntity[] = [
      { x: this.playerState.x, z: this.playerState.z, heading: this.playerState.heading, kind: 'player' },
    ];
    for (const o of this.opponents) {
      markers.push({ x: o.x, z: o.z, heading: o.heading, kind: 'opponent', color: o.color });
    }
    for (const t of this.traffic) {
      markers.push({ x: t.x, z: t.z, heading: t.heading, kind: 'traffic' });
    }

    const sunAngle = ((this.progress.timeOfDayHours - 6) / 24) * Math.PI * 2;
    const isNight = Math.sin(sunAngle) < 0.16;

    this.onHudUpdate({
      speedKmh: Math.round(this.playerState.speedKmh),
      rpm: Math.round(this.playerState.rpm),
      redlineRpm: perf.redlineRpm,
      gear: this.playerState.gear,
      boostPct: Math.round((this.playerState.boostFuel / Math.max(1, perf.boostCapacity)) * 100),
      isBoosting: this.playerState.isBoosting,
      isDrifting: this.playerState.isDrifting,
      driftAngleDeg: Math.round(this.playerState.driftAngleDeg),
      throttle: this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0,
      brake: this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0,
      steering: this.playerState.steerAngle,
      biome: getBiomeAt(this.playerState.x, this.playerState.z, this.playerState.y),
      surface: this.playerState.surface,
      distanceKm: this.progress.totalDistanceKm,
      credits: this.progress.credits,
      timeOfDayHours: this.progress.timeOfDayHours,
      weather: this.progress.weather,
      cameraMode: this.cameraMode,
      fps: Math.round(this.engine?.getFps() ?? 60),
      backend: this.backend,
      playerX: this.playerState.x,
      playerZ: this.playerState.z,
      playerHeading: this.playerState.heading,
      activeEvent: aeHud,
      activeCheckpoint: activeCp,
      nearbyEventId: this.findNearbyEventId(),
      discoveredCount: this.progress.discoveredLandmarkIds.length,
      totalLandmarks: WORLD_LANDMARKS.length,
      markers,
      toast: this.toast,
      carName: spec.name,
      carClass: spec.vehicleClass,
      headlightsOn: isNight || this.progress.weather !== 'clear',
    });
  }

  public dispose(): void {
    this.disposed = true;
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('resize', this.boundResize);
    this.canvas.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerup', this.boundPointerUp);

    this.audio.dispose();
    this.effects?.dispose();
    this.playerMesh?.dispose();
    this.clearOpponents();
    for (const t of this.traffic) t.mesh.dispose();
    this.world?.dispose();
    this.shadowGen?.dispose();
    this.pipeline?.dispose();
    this.glowLayer?.dispose();
    this.scene?.dispose();
    this.engine?.dispose();
  }
}

// Re-export unused Matrix check helper cleanly
export const _mathRef = Matrix.Identity;
