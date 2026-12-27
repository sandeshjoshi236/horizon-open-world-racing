import {
  Color4,
  CreatePlane,
  Mesh,
  ParticleSystem,
  Scene,
  StandardMaterial,
  Vector3,
  Color3,
} from '@babylonjs/core';
import { ProceduralTexturePack } from './textures';
import { WeatherType } from './types';
import { getDriveSurfaceHeight } from './terrain';

interface SkidSegment {
  mesh: Mesh;
  age: number;
}

export class EffectsManager {
  private smokeSysL: ParticleSystem;
  private smokeSysR: ParticleSystem;
  private sparkSys: ParticleSystem;
  private rainSys: ParticleSystem;
  private skidPool: SkidSegment[] = [];
  private skidIdx = 0;
  private skidMat: StandardMaterial;
  private lastRearL: Vector3 | null = null;
  private lastRearR: Vector3 | null = null;
  private maxSkids = 160;
  private enabled = true;

  constructor(scene: Scene, textures: ProceduralTexturePack) {
    // Tire smoke / off-road dust emitters (rear left + rear right)
    const createSmoke = (name: string) => {
      const ps = new ParticleSystem(name, 220, scene);
      ps.particleTexture = textures.smokePuff;
      ps.color1 = new Color4(0.92, 0.93, 0.96, 0.55);
      ps.color2 = new Color4(0.75, 0.77, 0.82, 0.42);
      ps.colorDead = new Color4(0.6, 0.62, 0.66, 0);
      ps.minSize = 0.65;
      ps.maxSize = 2.6;
      ps.minLifeTime = 0.45;
      ps.maxLifeTime = 1.15;
      ps.emitRate = 0;
      ps.gravity = new Vector3(0, 1.4, 0);
      ps.minEmitPower = 0.8;
      ps.maxEmitPower = 2.6;
      ps.direction1 = new Vector3(-0.7, 0.5, -0.7);
      ps.direction2 = new Vector3(0.7, 1.3, 0.7);
      ps.start();
      return ps;
    };
    this.smokeSysL = createSmoke('tireSmokeL');
    this.smokeSysR = createSmoke('tireSmokeR');

    // Collision sparks
    this.sparkSys = new ParticleSystem('collisionSparks', 120, scene);
    this.sparkSys.particleTexture = textures.sparkGlow;
    this.sparkSys.color1 = new Color4(1.0, 0.88, 0.4, 1);
    this.sparkSys.color2 = new Color4(1.0, 0.45, 0.1, 0.9);
    this.sparkSys.colorDead = new Color4(0.8, 0.2, 0.0, 0);
    this.sparkSys.minSize = 0.12;
    this.sparkSys.maxSize = 0.32;
    this.sparkSys.minLifeTime = 0.18;
    this.sparkSys.maxLifeTime = 0.45;
    this.sparkSys.emitRate = 0;
    this.sparkSys.gravity = new Vector3(0, -14, 0);
    this.sparkSys.minEmitPower = 4;
    this.sparkSys.maxEmitPower = 11;
    this.sparkSys.start();

    // Dynamic 3D Rain streaks following player camera
    this.rainSys = new ParticleSystem('rainSystem', 650, scene);
    this.rainSys.particleTexture = textures.rainStreak;
    this.rainSys.color1 = new Color4(0.78, 0.88, 1.0, 0.52);
    this.rainSys.color2 = new Color4(0.66, 0.78, 0.96, 0.38);
    this.rainSys.colorDead = new Color4(0.6, 0.72, 0.92, 0);
    this.rainSys.minSize = 0.4;
    this.rainSys.maxSize = 0.95;
    this.rainSys.minScaleX = 0.12;
    this.rainSys.maxScaleX = 0.18;
    this.rainSys.minScaleY = 2.6;
    this.rainSys.maxScaleY = 4.2;
    this.rainSys.minLifeTime = 0.35;
    this.rainSys.maxLifeTime = 0.65;
    this.rainSys.emitRate = 0;
    this.rainSys.minEmitBox = new Vector3(-28, 14, -28);
    this.rainSys.maxEmitBox = new Vector3(28, 22, 28);
    this.rainSys.direction1 = new Vector3(-1.5, -28, -1.5);
    this.rainSys.direction2 = new Vector3(1.5, -34, 1.5);
    this.rainSys.minEmitPower = 1;
    this.rainSys.maxEmitPower = 1.4;
    this.rainSys.start();

    // Reusable Skid Mark ribbon quad pool
    this.skidMat = new StandardMaterial('skidMarkMat', scene);
    this.skidMat.diffuseColor = new Color3(0.05, 0.05, 0.06);
    this.skidMat.specularColor = Color3.Black();
    this.skidMat.alpha = 0.62;
    this.skidMat.backFaceCulling = false;

    for (let i = 0; i < this.maxSkids; i++) {
      const q = CreatePlane(`skid_${i}`, { width: 0.34, height: 1.0 }, scene);
      q.rotation.x = Math.PI / 2;
      q.material = this.skidMat;
      q.setEnabled(false);
      q.isPickable = false;
      this.skidPool.push({ mesh: q, age: 0 });
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.smokeSysL.emitRate = 0;
      this.smokeSysR.emitRate = 0;
      this.rainSys.emitRate = 0;
    }
  }

  private placeSkid(from: Vector3, to: Vector3, width: number): void {
    const segLen = Vector3.Distance(from, to);
    if (segLen < 0.25 || segLen > 6.5) return;
    const seg = this.skidPool[this.skidIdx];
    this.skidIdx = (this.skidIdx + 1) % this.maxSkids;

    const midX = (from.x + to.x) * 0.5;
    const midZ = (from.z + to.z) * 0.5;
    const surfY = getDriveSurfaceHeight(midX, midZ).height + 0.095;
    const yaw = Math.atan2(to.x - from.x, to.z - from.z);

    seg.mesh.position.set(midX, surfY, midZ);
    seg.mesh.rotation.set(Math.PI / 2, yaw, 0);
    seg.mesh.scaling.set(width / 0.34, segLen * 1.15, 1);
    seg.mesh.setEnabled(true);
    seg.age = 0;
  }

  public update(params: {
    rearLeft: Vector3;
    rearRight: Vector3;
    slipRatio: number;
    isOffroad: boolean;
    surface: string;
    speedKmh: number;
    collidedIntensity: number;
    carPos: Vector3;
    weather: WeatherType;
    dt: number;
  }): void {
    if (!this.enabled) return;

    this.smokeSysL.emitter = params.rearLeft;
    this.smokeSysR.emitter = params.rearRight;

    // Color smoke white on asphalt, dusty tan on sand/dirt!
    if (params.surface === 'Sand' || params.surface === 'Dirt') {
      this.smokeSysL.color1 = new Color4(0.76, 0.62, 0.44, 0.5);
      this.smokeSysR.color1 = new Color4(0.76, 0.62, 0.44, 0.5);
    } else {
      this.smokeSysL.color1 = new Color4(0.94, 0.94, 0.96, 0.52);
      this.smokeSysR.color1 = new Color4(0.94, 0.94, 0.96, 0.52);
    }

    const smokeRate =
      params.slipRatio > 0.16 && params.speedKmh > 12
        ? Math.min(120, params.slipRatio * 115)
        : params.isOffroad && params.speedKmh > 40
        ? Math.min(55, (params.speedKmh - 30) * 0.42)
        : 0;

    this.smokeSysL.emitRate = smokeRate;
    this.smokeSysR.emitRate = smokeRate;

    // Twin skid marks painted onto road when drifting or braking hard on asphalt/dirt
    const leaveSkid = params.slipRatio > 0.28 && params.speedKmh > 18;
    if (leaveSkid) {
      if (this.lastRearL) {
        this.placeSkid(this.lastRearL, params.rearLeft, params.isOffroad ? 0.4 : 0.3);
      }
      if (this.lastRearR) {
        this.placeSkid(this.lastRearR, params.rearRight, params.isOffroad ? 0.4 : 0.3);
      }
      this.lastRearL = params.rearLeft.clone();
      this.lastRearR = params.rearRight.clone();
    } else {
      this.lastRearL = null;
      this.lastRearR = null;
    }

    // Impact sparks burst
    if (params.collidedIntensity > 0.08) {
      this.sparkSys.emitter = params.carPos.add(new Vector3(0, 0.6, 0));
      this.sparkSys.manualEmitCount = Math.floor(14 + params.collidedIntensity * 26);
    }

    // Rain & Storm particles tracking camera/car volume
    this.rainSys.emitter = params.carPos;
    this.rainSys.emitRate = params.weather === 'storm' ? 620 : params.weather === 'rain' ? 320 : 0;

    // Expire old skids gradually
    for (let i = 0; i < this.skidPool.length; i++) {
      const s = this.skidPool[i];
      if (s.mesh.isEnabled()) {
        s.age += params.dt;
        if (s.age > 18) s.mesh.setEnabled(false);
      }
    }
  }

  public clearSkids(): void {
    for (const s of this.skidPool) {
      s.mesh.setEnabled(false);
      s.age = 0;
    }
    this.lastRearL = null;
    this.lastRearR = null;
  }

  public dispose(): void {
    this.smokeSysL.dispose();
    this.smokeSysR.dispose();
    this.sparkSys.dispose();
    this.rainSys.dispose();
    this.skidMat.dispose();
    for (const s of this.skidPool) s.mesh.dispose();
  }
}
