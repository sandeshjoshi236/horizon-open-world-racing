import { CarCustomization, VehicleSpec } from './types';
import { getEffectivePerformance } from './catalog';
import { WORLD_HALF, WATER_LEVEL, getDriveSurfaceHeight, getSurfaceNormal } from './terrain';
import { WorldCollider } from './worldBuilder';

export interface CarInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1..1 (left=-1, right=+1)
  handbrake: boolean;
  boost: boolean;
}

export interface CarPhysicsState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  heading: number; // radians, 0 = +Z
  angularVel: number;
  steerAngle: number; // radians visual
  wheelSpin: number; // radians cumulative
  rpm: number;
  gear: number; // -1=R, 0=N, 1..N
  shiftCooldown: number;
  speedMs: number;
  speedKmh: number;
  boostFuel: number; // 0..capacity
  isBoosting: boolean;
  isDrifting: boolean;
  driftAngleDeg: number;
  slipRatio: number; // 0..1+
  bodyPitch: number; // visual weight transfer squat/dive
  bodyRoll: number; // visual lateral body roll
  suspensionComp: number; // 0..1 bump
  surface: 'Asphalt' | 'Dirt' | 'Sand' | 'Grass' | 'Rock' | 'Snow';
  surfaceNormal: { x: number; y: number; z: number };
  collidedIntensity: number; // >0 on frame of impact
}

export function createInitialCarState(x: number, z: number, heading: number, spec: VehicleSpec): CarPhysicsState {
  const surf = getDriveSurfaceHeight(x, z);
  return {
    x,
    y: surf.height,
    z,
    vx: 0,
    vy: 0,
    vz: 0,
    heading,
    angularVel: 0,
    steerAngle: 0,
    wheelSpin: 0,
    rpm: spec.performance.idleRpm,
    gear: 1,
    shiftCooldown: 0,
    speedMs: 0,
    speedKmh: 0,
    boostFuel: spec.performance.boostCapacity,
    isBoosting: false,
    isDrifting: false,
    driftAngleDeg: 0,
    slipRatio: 0,
    bodyPitch: 0,
    bodyRoll: 0,
    suspensionComp: 0,
    surface: surf.surface,
    surfaceNormal: getSurfaceNormal(x, z),
    collidedIntensity: 0,
  };
}

export function stepCarPhysics(
  state: CarPhysicsState,
  input: CarInput,
  spec: VehicleSpec,
  customization: CarCustomization,
  colliders: WorldCollider[],
  wetRoadFactor: number, // 0 = dry, 1 = heavy storm
  dt: number
): void {
  const perf = getEffectivePerformance(spec, customization);
  const clampedDt = Math.min(dt, 0.045);
  state.collidedIntensity = 0;

  // Forward & Right basis vectors on XZ plane
  const sinH = Math.sin(state.heading);
  const cosH = Math.cos(state.heading);
  const fwdX = sinH;
  const fwdZ = cosH;
  const rightX = cosH;
  const rightZ = -sinH;

  // Decompose velocity into car-local longitudinal & lateral components
  let vFwd = state.vx * fwdX + state.vz * fwdZ;
  let vLat = state.vx * rightX + state.vz * rightZ;

  // Sample terrain surface beneath car
  const surf = getDriveSurfaceHeight(state.x, state.z);
  state.surface = surf.surface;
  const isOffroad = surf.surface !== 'Asphalt';

  // Effective traction multiplier combining surface, offroad vehicle affinity, and rain wetness
  const wetMult = isOffroad ? 1 - wetRoadFactor * 0.14 : 1 - wetRoadFactor * 0.24;
  const surfaceGrip = (isOffroad ? surf.gripMult * perf.offroadGrip : surf.gripMult) * wetMult;

  // Smooth visual steering angle with speed-sensitive reduction for stability at 300+ km/h
  const absSpeed = Math.abs(vFwd);
  const speedSteerScale = 1 / (1 + absSpeed * 0.024);
  const maxSteer = 0.56 * (0.42 + 0.58 * speedSteerScale);
  const targetSteer = input.steer * maxSteer;
  state.steerAngle += (targetSteer - state.steerAngle) * Math.min(1, clampedDt * 12);

  // Boost / Nitro management (regenerates slowly + faster when drifting!)
  const wantsBoost = input.boost && perf.hasBoost && input.throttle > 0.1 && state.boostFuel > 4 && vFwd >= -2;
  state.isBoosting = wantsBoost;
  if (wantsBoost) {
    state.boostFuel = Math.max(0, state.boostFuel - 28 * clampedDt);
  } else {
    const driftBonus = state.isDrifting ? 18 : 0;
    state.boostFuel = Math.min(perf.boostCapacity, state.boostFuel + (5.5 + driftBonus) * clampedDt);
  }

  // Longitudinal engine thrust & gear simulation
  const topSpeedMs = (perf.topSpeedKmh * (state.isBoosting ? 1.15 : 1.0)) / 3.6;
  const gearRatios = perf.gearRatios;

  let accelFwd = 0;
  let reversing = false;

  if (input.brake > 0.05 && vFwd > 1.5) {
    // Active braking
    accelFwd -= perf.braking * input.brake * Math.min(1.15, surfaceGrip + 0.1);
  } else if (input.brake > 0.05 && vFwd <= 1.5) {
    // Reverse gear
    reversing = true;
    state.gear = -1;
    const revMax = 19; // ~68 km/h
    const revTaper = Math.max(0, 1 - Math.max(0, -vFwd) / revMax);
    accelFwd -= perf.acceleration * 0.58 * input.brake * revTaper;
  }

  if (input.throttle > 0.05 && !reversing) {
    if (state.gear <= 0) state.gear = 1;
    // Slight torque curve peaking in mid-high RPM
    const speedRatio = Math.max(0, Math.min(1.15, vFwd / topSpeedMs));
    const powerTaper = Math.max(0.18, 1 - Math.pow(speedRatio, 1.85));
    const boostMult = state.isBoosting ? perf.boostPower : 1.0;
    accelFwd += perf.acceleration * input.throttle * powerTaper * boostMult * (isOffroad ? Math.min(1.05, perf.offroadGrip + 0.12) : 1.0);
  }

  // Handbrake deceleration
  if (input.handbrake) {
    accelFwd -= Math.sign(vFwd) * Math.min(absSpeed * 2.2, 16);
  }

  // Slope gravity projection so climbing mountains feels real!
  const normal = getSurfaceNormal(state.x, state.z, 2.2);
  state.surfaceNormal = normal;
  const slopeAlongFwd = -(normal.x * fwdX + normal.z * fwdZ);
  accelFwd += slopeAlongFwd * 9.81 * 0.65;

  // Aerodynamic drag + rolling resistance
  const rollingDrag = isOffroad ? 0.58 / Math.max(0.65, perf.offroadGrip) : 0.22;
  const aeroDrag = 0.00145 * vFwd * absSpeed;
  vFwd += (accelFwd - aeroDrag - vFwd * rollingDrag * (input.throttle > 0.05 ? 0.35 : 1.0)) * clampedDt;

  // Automatic transmission shifting & realistic RPM
  state.shiftCooldown = Math.max(0, state.shiftCooldown - clampedDt);
  if (!reversing) {
    const speedNorm = Math.max(0, vFwd / (perf.topSpeedKmh / 3.6));
    const idealGearFloat = speedNorm * gearRatios.length;
    if (state.shiftCooldown <= 0) {
      if (state.rpm > perf.redlineRpm * 0.92 && state.gear < gearRatios.length && vFwd > 6) {
        state.gear++;
        state.shiftCooldown = 0.24;
      } else if (state.rpm < perf.redlineRpm * 0.42 && state.gear > 1 && idealGearFloat < state.gear - 0.5) {
        state.gear--;
        state.shiftCooldown = 0.2;
      }
    }
    const maxGearSpeed = (topSpeedMs * state.gear) / gearRatios.length;
    const gearMinSpeed = (topSpeedMs * Math.max(0, state.gear - 1)) / gearRatios.length * 0.72;
    const gRatio = Math.max(0, Math.min(1.06, (vFwd - gearMinSpeed) / Math.max(5, maxGearSpeed - gearMinSpeed)));
    const targetRpm =
      state.gear === 1 && absSpeed < 4
        ? perf.idleRpm + input.throttle * 2600
        : perf.idleRpm + 1400 + gRatio * (perf.redlineRpm - perf.idleRpm - 1400);
    state.rpm += (targetRpm - state.rpm) * Math.min(1, clampedDt * 12);
  } else {
    const targetRpm = perf.idleRpm + Math.min(1, absSpeed / 18) * (perf.redlineRpm * 0.72);
    state.rpm += (targetRpm - state.rpm) * Math.min(1, clampedDt * 10);
  }

  // Clamp top speed cleanly
  if (vFwd > topSpeedMs * 1.04) {
    vFwd += (topSpeedMs * 1.04 - vFwd) * clampedDt * 4;
  }

  // Yaw / steering rate with juicy drift responsiveness
  const speedTurnFactor = Math.min(1, absSpeed / 5.5) * Math.sign(vFwd >= -0.2 ? 1 : -1);
  const steerYawTarget =
    input.steer *
    speedTurnFactor *
    (input.handbrake ? 2.85 * perf.driftFactor : 1.75 + 0.55 * speedSteerScale) *
    (isOffroad ? 0.94 : 1.0);
  state.angularVel += (steerYawTarget - state.angularVel) * Math.min(1, clampedDt * (input.handbrake ? 6.5 : 8.5));
  state.heading += state.angularVel * clampedDt;

  // Pacejka-inspired Lateral Grip (allows smooth, controllable Horizon-style drifts!)
  const slipAngleRad = Math.atan2(vLat, Math.max(2.5, absSpeed));
  state.driftAngleDeg = Math.abs((slipAngleRad * 180) / Math.PI);

  const driftGripDrop = input.handbrake ? 0.24 : state.driftAngleDeg > 14 ? 0.58 / perf.driftFactor : 1.0;
  const latGripStrength = perf.grip * surfaceGrip * driftGripDrop * 7.4;

  // Slightly kick rear outward when handbraking during turn
  if (input.handbrake && absSpeed > 8) {
    vLat -= input.steer * 6.5 * perf.driftFactor * clampedDt;
  }

  // Lateral friction damping
  vLat *= Math.exp(-latGripStrength * clampedDt);

  // Determine drifting & slip ratio for tire smoke, skid marks, audio & scoring
  const hardBraking = input.brake > 0.7 && absSpeed > 14;
  state.slipRatio = Math.min(
    1.25,
    (Math.abs(vLat) / 11.5) * (absSpeed > 6 ? 1 : 0) + (input.handbrake && absSpeed > 6 ? 0.7 : 0) + (hardBraking ? 0.55 : 0)
  );
  state.isDrifting = absSpeed > 10 && (state.driftAngleDeg > 11 || (input.handbrake && Math.abs(vLat) > 2.2));

  // Recombine velocity into world XZ
  const nSin = Math.sin(state.heading);
  const nCos = Math.cos(state.heading);
  state.vx = nSin * vFwd + nCos * vLat;
  state.vz = nCos * vFwd - nSin * vLat;

  // Integrate XZ position
  state.x += state.vx * clampedDt;
  state.z += state.vz * clampedDt;

  // Island outer coastline guardrail soft bounce so player can't drive off the world
  const maxBound = WORLD_HALF - 190;
  const distFromCenter = Math.hypot(state.x, state.z);
  if (distFromCenter > maxBound) {
    const nx = state.x / distFromCenter;
    const nz = state.z / distFromCenter;
    state.x = nx * maxBound;
    state.z = nz * maxBound;
    const dot = state.vx * nx + state.vz * nz;
    if (dot > 0) {
      state.vx -= 1.45 * dot * nx;
      state.vz -= 1.45 * dot * nz;
      state.collidedIntensity = Math.max(state.collidedIntensity, Math.min(1, dot / 25));
    }
  }

  // Static collider checks (skyscrapers, bridge towers, village houses, grandstands)
  const carRadius = spec.dimensions.width * 0.58 + 0.3;
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    const dx = state.x - c.x;
    const dz = state.z - c.z;
    const minDist = c.radius + carRadius;
    const dSq = dx * dx + dz * dz;
    if (dSq < minDist * minDist && dSq > 0.0001) {
      const d = Math.sqrt(dSq);
      const nx = dx / d;
      const nz = dz / d;
      const push = minDist - d;
      state.x += nx * push;
      state.z += nz * push;
      const vn = state.vx * nx + state.vz * nz;
      if (vn < 0) {
        state.vx -= 1.42 * vn * nx;
        state.vz -= 1.42 * vn * nz;
        state.vx *= 0.78;
        state.vz *= 0.78;
        state.collidedIntensity = Math.max(state.collidedIntensity, Math.min(1, -vn / 18));
      }
    }
  }

  // Vertical ground/suspension tracking (keep nicely above water on beaches)
  const newSurf = getDriveSurfaceHeight(state.x, state.z);
  const groundY = Math.max(WATER_LEVEL + 0.2, newSurf.height);
  const prevY = state.y;
  const dyGround = groundY - state.y;
  if (dyGround > -0.25) {
    // Firmly tracking terrain with springy bump feel
    state.y += dyGround * Math.min(1, clampedDt * 18);
    state.vy = (state.y - prevY) / Math.max(0.008, clampedDt);
  } else {
    // Momentary air time over dunes / mountain crests!
    state.vy -= 18 * clampedDt;
    state.y += state.vy * clampedDt;
    if (state.y < groundY) {
      state.y = groundY;
      state.vy = 0;
    }
  }

  // Suspension compression & longitudinal/lateral weight transfer for vivid body feel
  const targetComp = Math.max(-0.2, Math.min(0.6, (state.y - prevY) * -1.4));
  state.suspensionComp += (targetComp - state.suspensionComp) * Math.min(1, clampedDt * 10);

  const pitchTarget = Math.max(-0.065, Math.min(0.065, accelFwd * -0.0024));
  const rollTarget = Math.max(-0.085, Math.min(0.085, -vLat * 0.0055 + input.steer * Math.min(1, absSpeed / 30) * 0.04));
  state.bodyPitch += (pitchTarget - state.bodyPitch) * Math.min(1, clampedDt * 8);
  state.bodyRoll += (rollTarget - state.bodyRoll) * Math.min(1, clampedDt * 8);

  // Wheel rolling speed & HUD telemetry
  state.speedMs = Math.hypot(state.vx, state.vz);
  state.speedKmh = state.speedMs * 3.6;
  state.wheelSpin += (vFwd / Math.max(0.25, spec.dimensions.wheelRadius)) * clampedDt;
}
