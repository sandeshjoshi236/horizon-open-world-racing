export type VehicleClass =
  | 'sports'
  | 'supercar'
  | 'hypercar'
  | 'muscle'
  | 'offroad'
  | 'racing';

export type PaintFinish = 'metallic' | 'gloss' | 'matte' | 'pearl';
export type RimStyle = 'multispoke' | 'five_spoke' | 'aero';
export type SpoilerStyle = 'none' | 'lip' | 'gt_wing' | 'time_attack';
export type BodyKitStyle = 'stock' | 'street' | 'widebody';

export type CameraMode = 'chase' | 'cockpit' | 'hood' | 'cinematic';
export type WeatherType = 'clear' | 'fog' | 'rain' | 'storm';
export type TimePreset = 'dawn' | 'noon' | 'golden' | 'night';
export type GameScreen = 'menu' | 'playing' | 'garage' | 'map' | 'paused';
export type GraphicsPreset = 'low' | 'medium' | 'high' | 'ultra';

export type BiomeType =
  | 'Ocean'
  | 'Coast'
  | 'City'
  | 'Festival'
  | 'Forest'
  | 'Desert'
  | 'Mountain'
  | 'Countryside';

export type EventType =
  | 'street'
  | 'highway'
  | 'drift'
  | 'drag'
  | 'circuit'
  | 'offroad'
  | 'timetrial'
  | 'checkpoint';

export interface UpgradeLevels {
  engine: number; // 0..3
  tires: number; // 0..3
  turbo: number; // 0..3
  suspension: number; // 0..3
  brakes: number; // 0..3
}

export interface CarCustomization {
  colorHex: string;
  secondaryHex: string;
  finish: PaintFinish;
  rimStyle: RimStyle;
  rimColorHex: string;
  caliperColorHex: string;
  spoiler: SpoilerStyle;
  bodyKit: BodyKitStyle;
  upgrades: UpgradeLevels;
}

export interface VehicleDimensions {
  length: number;
  width: number;
  height: number;
  wheelRadius: number;
  wheelWidth: number;
  wheelbase: number;
  trackWidth: number;
  rideHeight: number;
  cockpitOffsetY: number;
  cockpitOffsetZ: number;
  hoodOffsetY: number;
  hoodOffsetZ: number;
}

export interface VehiclePerformance {
  maxPowerHp: number;
  topSpeedKmh: number;
  acceleration: number; // m/s^2 base
  braking: number;
  grip: number; // lateral traction coeff
  driftFactor: number; // ease of sliding
  offroadGrip: number; // multiplier on dirt/sand/grass
  massKg: number;
  gearRatios: number[];
  redlineRpm: number;
  idleRpm: number;
  finalDrive: number;
  hasBoost: boolean;
  boostCapacity: number;
  boostPower: number;
  cylinderTone: 'v6' | 'v8' | 'v10' | 'v12' | 'turbo4' | 'lmp';
}

export interface VehicleSpec {
  id: string;
  name: string;
  brand: string;
  vehicleClass: VehicleClass;
  price: number;
  tagline: string;
  dimensions: VehicleDimensions;
  performance: VehiclePerformance;
  defaultCustomization: CarCustomization;
}

export interface WorldPoint {
  x: number;
  z: number;
}

export interface EventCheckpoint {
  x: number;
  z: number;
  width: number;
}

export interface RaceEvent {
  id: string;
  name: string;
  type: EventType;
  biome: BiomeType;
  description: string;
  laps: number;
  rewardCredits: number;
  opponentCount: number;
  targetScore?: number; // for drift challenge
  targetTimeSec?: number; // for time trial
  startPos: WorldPoint;
  startHeading: number;
  checkpoints: EventCheckpoint[];
}

export interface WorldLandmark {
  id: string;
  name: string;
  biome: BiomeType;
  x: number;
  z: number;
  rewardCredits: number;
  description: string;
}

export interface GraphicsSettings {
  preset: GraphicsPreset;
  shadows: boolean;
  reflections: boolean;
  particles: boolean;
  postProcessing: boolean;
  renderScale: number; // 0.65..1.25
  preferWebGPU: boolean;
}

export interface AudioSettings {
  masterVolume: number; // 0..1
  engineVolume: number; // 0..1
  musicEnabled: boolean;
  sfxEnabled: boolean;
}

export interface MapMarkerEntity {
  x: number;
  z: number;
  heading: number;
  kind: 'player' | 'opponent' | 'traffic';
  color?: string;
}

export interface ActiveEventHud {
  eventId: string;
  eventName: string;
  eventType: EventType;
  position: number;
  totalRacers: number;
  lap: number;
  totalLaps: number;
  checkpoint: number;
  totalCheckpoints: number;
  elapsedSec: number;
  driftScore: number;
  driftCombo: number;
  currentDriftPoints: number;
  targetScore?: number;
  targetTimeSec?: number;
  distanceRemainingM: number;
  finished: boolean;
  won: boolean;
  rewardEarned: number;
}

export interface DiscoveryToast {
  id: string;
  title: string;
  subtitle: string;
  credits?: number;
  timestamp: number;
}

export interface HudSnapshot {
  speedKmh: number;
  rpm: number;
  redlineRpm: number;
  gear: number; // -1 = R, 0 = N, 1..8
  boostPct: number; // 0..100
  isBoosting: boolean;
  isDrifting: boolean;
  driftAngleDeg: number;
  throttle: number;
  brake: number;
  steering: number;
  biome: BiomeType;
  surface: string;
  distanceKm: number;
  credits: number;
  timeOfDayHours: number; // 0..24
  weather: WeatherType;
  cameraMode: CameraMode;
  fps: number;
  backend: 'WebGPU' | 'WebGL2' | 'WebGL';
  playerX: number;
  playerZ: number;
  playerHeading: number;
  activeEvent: ActiveEventHud | null;
  activeCheckpoint: EventCheckpoint | null;
  nearbyEventId: string | null;
  discoveredCount: number;
  totalLandmarks: number;
  markers: MapMarkerEntity[];
  toast: DiscoveryToast | null;
  carName: string;
  carClass: VehicleClass;
  headlightsOn: boolean;
}

export interface SavedProgress {
  credits: number;
  selectedVehicleId: string;
  ownedVehicleIds: string[];
  customizations: Record<string, CarCustomization>;
  discoveredLandmarkIds: string[];
  bestTimesSec: Record<string, number>;
  bestDriftScores: Record<string, number>;
  completedEventIds: string[];
  totalDistanceKm: number;
  graphics: GraphicsSettings;
  audio: AudioSettings;
  timeOfDayHours: number;
  autoCycleTime: boolean;
  weather: WeatherType;
}
