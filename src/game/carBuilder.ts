import {
  Color3,
  CreateBox,
  CreateCylinder,
  Mesh,
  PBRMaterial,
  Scene,
  SpotLight,
  StandardMaterial,
  TransformNode,
  Vector3,
} from '@babylonjs/core';
import { CarCustomization, VehicleSpec } from './types';
import { ProceduralTexturePack } from './textures';

export interface BuiltCar {
  root: TransformNode;
  bodyPivot: TransformNode; // pitches/rolls independently for weight transfer & suspension!
  wheelNodes: {
    pivot: TransformNode; // vertical suspension + front steering yaw
    spin: TransformNode; // rolling rotation
    baseX: number;
    baseY: number;
    baseZ: number;
    isFront: boolean;
  }[];
  steeringWheel: TransformNode;
  headlightMat: StandardMaterial;
  taillightMat: StandardMaterial;
  reverseMat: StandardMaterial;
  headlightSpots: SpotLight[];
  boostFlames: Mesh[];
  exhaustOffsets: Vector3[];
  paintMat: PBRMaterial;
  dispose: () => void;
}

export function buildVehicleMesh(
  scene: Scene,
  spec: VehicleSpec,
  customization: CarCustomization,
  textures: ProceduralTexturePack,
  isPlayer: boolean,
  namePrefix = 'car'
): BuiltCar {
  const disposables: { dispose: () => void }[] = [];
  const d = spec.dimensions;
  const c = customization;
  const kitWidthBonus = c.bodyKit === 'widebody' ? 0.14 : c.bodyKit === 'street' ? 0.05 : 0;
  const carW = d.width + kitWidthBonus;
  const carL = d.length;
  const isTruck = spec.vehicleClass === 'offroad';
  const isLmp = spec.vehicleClass === 'racing';
  const isSuper = spec.vehicleClass === 'supercar' || spec.vehicleClass === 'hypercar';
  const isMuscle = spec.vehicleClass === 'muscle';

  const root = new TransformNode(`${namePrefix}_root`, scene);
  const bodyPivot = new TransformNode(`${namePrefix}_bodyPivot`, scene);
  bodyPivot.parent = root;

  // PBR Automotive Clearcoat Paint
  const paintMat = new PBRMaterial(`${namePrefix}_paint`, scene);
  paintMat.albedoColor = Color3.FromHexString(c.colorHex);
  if (c.finish === 'metallic') {
    paintMat.metallic = 0.78;
    paintMat.roughness = 0.24;
    paintMat.clearCoat.isEnabled = true;
    paintMat.clearCoat.intensity = 1.0;
    paintMat.clearCoat.roughness = 0.06;
  } else if (c.finish === 'pearl') {
    paintMat.metallic = 0.58;
    paintMat.roughness = 0.18;
    paintMat.clearCoat.isEnabled = true;
    paintMat.clearCoat.intensity = 1.0;
    paintMat.clearCoat.roughness = 0.04;
    paintMat.clearCoat.isTintEnabled = true;
    paintMat.clearCoat.tintColor = new Color3(0.95, 0.92, 1.0);
  } else if (c.finish === 'matte') {
    paintMat.metallic = 0.18;
    paintMat.roughness = 0.68;
    paintMat.clearCoat.isEnabled = false;
  } else {
    paintMat.metallic = 0.12;
    paintMat.roughness = 0.16;
    paintMat.clearCoat.isEnabled = true;
    paintMat.clearCoat.intensity = 0.9;
    paintMat.clearCoat.roughness = 0.05;
  }

  const secondaryMat = new PBRMaterial(`${namePrefix}_sec`, scene);
  secondaryMat.albedoColor = Color3.FromHexString(c.secondaryHex);
  secondaryMat.metallic = 0.45;
  secondaryMat.roughness = 0.35;

  const carbonMat = new PBRMaterial(`${namePrefix}_carbon`, scene);
  carbonMat.albedoTexture = textures.carbonAlbedo;
  carbonMat.metallic = 0.35;
  carbonMat.roughness = 0.32;

  const darkTrimMat = new PBRMaterial(`${namePrefix}_trim`, scene);
  darkTrimMat.albedoColor = new Color3(0.06, 0.065, 0.075);
  darkTrimMat.metallic = 0.2;
  darkTrimMat.roughness = 0.62;

  const glassMat = new PBRMaterial(`${namePrefix}_glass`, scene);
  glassMat.albedoColor = new Color3(0.06, 0.09, 0.14);
  glassMat.metallic = 0.15;
  glassMat.roughness = 0.06;
  glassMat.alpha = isPlayer ? 0.38 : 0.72; // transparent on player so detailed cockpit shines!

  const interiorMat = new PBRMaterial(`${namePrefix}_interior`, scene);
  interiorMat.albedoColor = new Color3(0.11, 0.115, 0.13);
  interiorMat.roughness = 0.85;

  const dashScreenMat = new StandardMaterial(`${namePrefix}_dashScreen`, scene);
  dashScreenMat.diffuseTexture = textures.dashboardTex;
  dashScreenMat.emissiveTexture = textures.dashboardTex;
  dashScreenMat.emissiveColor = new Color3(0.95, 0.95, 0.95);

  const rimMat = new PBRMaterial(`${namePrefix}_rim`, scene);
  rimMat.albedoColor = Color3.FromHexString(c.rimColorHex);
  rimMat.metallic = 0.88;
  rimMat.roughness = 0.22;

  const caliperMat = new PBRMaterial(`${namePrefix}_caliper`, scene);
  caliperMat.albedoColor = Color3.FromHexString(c.caliperColorHex);
  caliperMat.metallic = 0.55;
  caliperMat.roughness = 0.28;

  const tireMat = new PBRMaterial(`${namePrefix}_tire`, scene);
  tireMat.albedoColor = new Color3(0.075, 0.078, 0.085);
  tireMat.metallic = 0.0;
  tireMat.roughness = 0.88;

  const rotorMat = new PBRMaterial(`${namePrefix}_rotor`, scene);
  rotorMat.albedoColor = new Color3(0.54, 0.56, 0.58);
  rotorMat.metallic = 0.85;
  rotorMat.roughness = 0.34;

  const headlightMat = new StandardMaterial(`${namePrefix}_hl`, scene);
  headlightMat.diffuseColor = new Color3(1, 0.98, 0.92);
  headlightMat.emissiveColor = new Color3(1.0, 0.95, 0.84);

  const taillightMat = new StandardMaterial(`${namePrefix}_tl`, scene);
  taillightMat.diffuseColor = new Color3(0.75, 0.04, 0.04);
  taillightMat.emissiveColor = new Color3(0.65, 0.02, 0.02);

  const reverseMat = new StandardMaterial(`${namePrefix}_rev`, scene);
  reverseMat.diffuseColor = new Color3(0.3, 0.3, 0.32);
  reverseMat.emissiveColor = new Color3(0, 0, 0);

  const flameMat = new StandardMaterial(`${namePrefix}_flame`, scene);
  flameMat.diffuseColor = new Color3(0.3, 0.72, 1.0);
  flameMat.emissiveColor = new Color3(0.25, 0.78, 1.0);
  flameMat.alpha = 0.86;

  disposables.push(
    paintMat,
    secondaryMat,
    carbonMat,
    darkTrimMat,
    glassMat,
    interiorMat,
    dashScreenMat,
    rimMat,
    caliperMat,
    tireMat,
    rotorMat,
    headlightMat,
    taillightMat,
    reverseMat,
    flameMat
  );

  const addBox = (
    name: string,
    w: number,
    h: number,
    l: number,
    x: number,
    y: number,
    z: number,
    mat: PBRMaterial | StandardMaterial,
    rx = 0,
    ry = 0,
    rz = 0,
    parent: TransformNode = bodyPivot
  ): Mesh => {
    const m = CreateBox(`${namePrefix}_${name}`, { width: w, height: h, depth: l }, scene);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.material = mat;
    m.parent = parent;
    disposables.push(m);
    return m;
  };

  const baseY = d.rideHeight;
  const lowerH = isTruck ? 0.56 : isLmp ? 0.34 : 0.44;
  const lowerY = baseY + lowerH * 0.5 + 0.04;

  // Underbody flat floor / splitter
  addBox('floor', carW * 0.92, 0.09, carL * 0.94, 0, baseY + 0.02, 0, darkTrimMat);

  // Front aggressive carbon splitter & side skirts when Street/Widebody kit
  if (c.bodyKit !== 'stock' || isSuper || isLmp) {
    addBox('splitter', carW * 1.01, 0.055, 0.55, 0, baseY + 0.015, carL * 0.48, carbonMat);
    addBox('skirtL', 0.14, 0.1, carL * 0.56, -carW * 0.48, baseY + 0.04, 0, carbonMat);
    addBox('skirtR', 0.14, 0.1, carL * 0.56, carW * 0.48, baseY + 0.04, 0, carbonMat);
    addBox('diffuser', carW * 0.82, 0.18, 0.28, 0, baseY + 0.08, -carL * 0.49, carbonMat);
  }

  // Sculpted lower main chassis
  addBox('chassis', carW * 0.88, lowerH, carL * 0.96, 0, lowerY, 0, paintMat);

  // Front sloped hood/bonnet
  const hoodLen = isSuper ? carL * 0.38 : isTruck ? carL * 0.34 : carL * 0.36;
  const hoodPitch = isSuper ? 0.16 : isLmp ? 0.19 : 0.08;
  addBox(
    'hood',
    carW * 0.82,
    0.16,
    hoodLen,
    0,
    lowerY + lowerH * 0.46,
    carL * 0.27,
    paintMat,
    hoodPitch
  );

  // Muscle hood scoop / blower intake
  if (isMuscle) {
    addBox('scoop', 0.62, 0.16, 0.95, 0, lowerY + lowerH * 0.58, carL * 0.26, secondaryMat);
    addBox('scoopLip', 0.56, 0.09, 0.08, 0, lowerY + lowerH * 0.58, carL * 0.72, darkTrimMat);
  }

  // Front grille & bumper intake
  addBox('grille', carW * 0.58, lowerH * 0.52, 0.12, 0, lowerY - 0.05, carL * 0.48, darkTrimMat);
  // Truck bull bar & roof rack
  if (isTruck) {
    addBox('bullbar', carW * 0.72, 0.28, 0.14, 0, lowerY + 0.05, carL * 0.52, darkTrimMat);
    addBox('bed', carW * 0.84, 0.28, carL * 0.34, 0, lowerY + lowerH * 0.46, -carL * 0.3, darkTrimMat);
  }

  // Rear deck / engine cover
  addBox('rearDeck', carW * 0.84, 0.18, carL * 0.28, 0, lowerY + lowerH * 0.48, -carL * 0.33, isSuper ? carbonMat : paintMat, -0.05);

  // LMP Shark Fin stabilizer
  if (isLmp) {
    addBox('sharkFin', 0.06, 0.42, 1.35, 0, lowerY + 0.55, -carL * 0.24, paintMat);
  }

  // Detailed Flared Wheel Arches + Dark Recessed Wheel Wells around all 4 wheels!
  const halfWb = d.wheelbase * 0.5;
  const halfTrack = d.trackWidth * 0.5 + kitWidthBonus * 0.45;
  const wheelCoords = [
    { x: -halfTrack, z: halfWb, isFront: true },
    { x: halfTrack, z: halfWb, isFront: true },
    { x: -halfTrack, z: -halfWb, isFront: false },
    { x: halfTrack, z: -halfWb, isFront: false },
  ];

  for (let i = 0; i < wheelCoords.length; i++) {
    const wc = wheelCoords[i];
    const signX = Math.sign(wc.x);
    const archR = d.wheelRadius + 0.09;
    // Recessed dark wheel well liner
    const well = CreateCylinder(`${namePrefix}_well${i}`, { diameter: archR * 1.92, height: d.wheelWidth + 0.16, tessellation: 14 }, scene);
    well.rotation.z = Math.PI / 2;
    well.position.set(wc.x - signX * 0.08, d.wheelRadius + 0.04, wc.z);
    well.material = darkTrimMat;
    well.parent = bodyPivot;
    disposables.push(well);

    // Flared sculptural wheel arch fender segments (top + front/rear lips)
    const archThick = c.bodyKit === 'widebody' ? 0.22 : 0.13;
    const archTop = CreateBox(`${namePrefix}_archTop${i}`, { width: archThick + 0.14, height: 0.12, depth: archR * 1.2 }, scene);
    archTop.position.set(wc.x + signX * 0.04, d.wheelRadius + archR + 0.01, wc.z);
    archTop.material = paintMat;
    archTop.parent = bodyPivot;
    const archFront = CreateBox(`${namePrefix}_archF${i}`, { width: archThick + 0.12, height: 0.1, depth: archR * 0.78 }, scene);
    archFront.position.set(wc.x + signX * 0.04, d.wheelRadius + archR * 0.62, wc.z + archR * 0.82);
    archFront.rotation.x = 0.85;
    archFront.material = paintMat;
    archFront.parent = bodyPivot;
    const archRear = CreateBox(`${namePrefix}_archR${i}`, { width: archThick + 0.12, height: 0.1, depth: archR * 0.78 }, scene);
    archRear.position.set(wc.x + signX * 0.04, d.wheelRadius + archR * 0.62, wc.z - archR * 0.82);
    archRear.rotation.x = -0.85;
    archRear.material = paintMat;
    archRear.parent = bodyPivot;
    disposables.push(archTop, archFront, archRear);
  }

  // Cabin Greenhouse & Detailed Cockpit Interior
  const cabinZ = isSuper ? 0.08 : isLmp ? 0.04 : -0.18;
  const cabinL = isTruck ? carL * 0.44 : isLmp ? carL * 0.36 : carL * 0.42;
  const cabinW = carW * (isLmp ? 0.68 : isTruck ? 0.84 : 0.78);
  const cabinH = isTruck ? 0.58 : isLmp ? 0.36 : isSuper ? 0.4 : 0.44;
  const cabinBaseY = lowerY + lowerH * 0.5;
  const roofY = cabinBaseY + cabinH;

  // Roof panel
  addBox('roof', cabinW * 0.86, 0.07, cabinL * (isSuper ? 0.54 : 0.64), 0, roofY, cabinZ - (isSuper ? 0.06 : 0.08), isSuper ? carbonMat : paintMat);

  // Windshield & rear glass (sloped!)
  addBox('windshield', cabinW * 0.86, cabinH * 1.15, 0.05, 0, cabinBaseY + cabinH * 0.48, cabinZ + cabinL * 0.42, glassMat, -0.78);
  addBox('rearGlass', cabinW * 0.82, cabinH * 1.1, 0.05, 0, cabinBaseY + cabinH * 0.48, cabinZ - cabinL * 0.44, glassMat, 0.82);

  // Side pillars (A & C pillars) so cockpit view feels authentic
  for (const s of [-1, 1]) {
    addBox(`aPillar${s}`, 0.07, cabinH * 1.28, 0.08, s * cabinW * 0.43, cabinBaseY + cabinH * 0.48, cabinZ + cabinL * 0.38, darkTrimMat, -0.74, 0, s * 0.14);
    addBox(`cPillar${s}`, 0.09, cabinH * 1.24, 0.18, s * cabinW * 0.42, cabinBaseY + cabinH * 0.48, cabinZ - cabinL * 0.38, paintMat, 0.78, 0, s * 0.14);
    // Side wing mirrors
    addBox(`mirrorArm${s}`, 0.18, 0.04, 0.05, s * (carW * 0.48), cabinBaseY + 0.06, cabinZ + cabinL * 0.28, darkTrimMat);
    addBox(`mirrorHousing${s}`, 0.18, 0.1, 0.12, s * (carW * 0.54), cabinBaseY + 0.09, cabinZ + cabinL * 0.26, paintMat);
  }

  // Interior Cockpit: Bucket Seats, Dashboard, Glowing Digital Gauge Cluster, Steering Wheel
  addBox('cockpitFloor', cabinW * 0.82, 0.05, cabinL * 0.72, 0, cabinBaseY - 0.12, cabinZ, interiorMat);
  addBox('dashboard', cabinW * 0.84, 0.22, 0.36, 0, cabinBaseY + 0.08, cabinZ + cabinL * 0.28, interiorMat);
  addBox('centerConsole', 0.22, 0.22, cabinL * 0.65, 0, cabinBaseY - 0.02, cabinZ - 0.02, carbonMat);
  // Digital gauge display screen inside cockpit
  addBox('gaugeScreen', 0.32, 0.12, 0.03, -0.26, cabinBaseY + 0.17, cabinZ + cabinL * 0.18, dashScreenMat);
  // Bucket seats
  for (const sx of [-0.34, 0.34]) {
    addBox(`seatBase${sx}`, 0.38, 0.1, 0.42, sx, cabinBaseY - 0.05, cabinZ - 0.14, interiorMat);
    addBox(`seatBack${sx}`, 0.38, 0.48, 0.09, sx, cabinBaseY + 0.18, cabinZ - 0.32, interiorMat, -0.18);
  }
  // Functional rotating Steering Wheel
  const steeringWheel = new TransformNode(`${namePrefix}_steerWheel`, scene);
  steeringWheel.parent = bodyPivot;
  steeringWheel.position.set(-0.26, cabinBaseY + 0.14, cabinZ + cabinL * 0.06);
  steeringWheel.rotation.x = 0.32;
  const swRim = CreateCylinder(`${namePrefix}_swRim`, { diameter: 0.32, height: 0.035, tessellation: 16 }, scene);
  swRim.rotation.x = Math.PI / 2;
  swRim.material = carbonMat;
  swRim.parent = steeringWheel;
  const swHub = CreateBox(`${namePrefix}_swHub`, { width: 0.16, height: 0.08, depth: 0.04 }, scene);
  swHub.material = secondaryMat;
  swHub.parent = steeringWheel;
  disposables.push(swRim, swHub);

  // Rearview mirror inside windshield
  addBox('rearviewMirror', 0.22, 0.06, 0.04, 0, roofY - 0.09, cabinZ + cabinL * 0.2, darkTrimMat);

  // Roll cage on Racing / Off-Road
  if (isTruck || isLmp) {
    for (const s of [-0.38, 0.38]) {
      addBox(`cage${s}`, 0.05, cabinH, 0.05, s, cabinBaseY + cabinH * 0.5, cabinZ - cabinL * 0.22, secondaryMat);
    }
  }

  // Customizable Rear Spoiler
  if (c.spoiler === 'lip') {
    addBox('spoilerLip', carW * 0.84, 0.08, 0.22, 0, lowerY + lowerH * 0.58, -carL * 0.45, carbonMat, 0.35);
  } else if (c.spoiler === 'gt_wing' || c.spoiler === 'time_attack') {
    const wingW = c.spoiler === 'time_attack' ? carW * 1.12 : carW * 0.96;
    const wingH = c.spoiler === 'time_attack' ? 0.58 : 0.42;
    for (const sx of [-0.52, 0.52]) {
      addBox(`wingPost${sx}`, 0.06, wingH, 0.24, sx, lowerY + lowerH * 0.5 + wingH * 0.5, -carL * 0.43, darkTrimMat);
    }
    addBox('wingBlade', wingW, 0.055, 0.34, 0, lowerY + lowerH * 0.5 + wingH, -carL * 0.45, carbonMat, -0.14);
    for (const s of [-1, 1]) {
      addBox(`endplate${s}`, 0.04, 0.26, 0.4, s * wingW * 0.5, lowerY + lowerH * 0.5 + wingH, -carL * 0.45, paintMat);
    }
  }

  // Emissive Headlights (front) & Full-Width / Dual Brake Taillights (rear)
  const hlY = lowerY + 0.08;
  for (const s of [-1, 1]) {
    addBox(`hl_${s}`, 0.38, 0.11, 0.1, s * carW * 0.31, hlY, carL * 0.48, headlightMat);
    addBox(`tl_${s}`, 0.44, 0.1, 0.1, s * carW * 0.3, hlY + 0.05, -carL * 0.485, taillightMat);
    addBox(`rev_${s}`, 0.14, 0.07, 0.09, s * carW * 0.12, hlY - 0.06, -carL * 0.485, reverseMat);
  }
  if (isSuper || isLmp) {
    // Sleek full-width lightbar across rear
    addBox('tlBar', carW * 0.72, 0.045, 0.08, 0, hlY + 0.05, -carL * 0.488, taillightMat);
  }

  // Exhaust tips & Boost Flame cones
  const exhaustOffsets: Vector3[] = [];
  const boostFlames: Mesh[] = [];
  for (const sx of [-0.32, 0.32]) {
    const tip = CreateCylinder(`${namePrefix}_ex${sx}`, { diameter: 0.11, height: 0.24, tessellation: 10 }, scene);
    tip.rotation.x = Math.PI / 2;
    tip.position.set(sx, baseY + 0.08, -carL * 0.5);
    tip.material = rotorMat;
    tip.parent = bodyPivot;
    disposables.push(tip);

    exhaustOffsets.push(new Vector3(sx, baseY + 0.08, -carL * 0.55));

    const flame = CreateCylinder(`${namePrefix}_fl${sx}`, { diameterTop: 0.01, diameterBottom: 0.16, height: 0.95, tessellation: 10 }, scene);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(sx, baseY + 0.08, -carL * 0.5 - 0.48);
    flame.material = flameMat;
    flame.setEnabled(false);
    flame.parent = bodyPivot;
    boostFlames.push(flame);
    disposables.push(flame);
  }

  // Real dynamic SpotLight headlight beams with distance falloff (only on player for GPU perf)
  const headlightSpots: SpotLight[] = [];
  if (isPlayer) {
    for (const s of [-1, 1]) {
      const spot = new SpotLight(
        `${namePrefix}_spot_${s}`,
        new Vector3(s * carW * 0.32, hlY, carL * 0.52),
        new Vector3(s * 0.04, -0.09, 1.0).normalize(),
        Math.PI * 0.34,
        10,
        scene
      );
      spot.diffuse = new Color3(1.0, 0.95, 0.86);
      spot.specular = new Color3(1.0, 0.95, 0.86);
      spot.intensity = 0; // turned up at dusk/night/fog/storm!
      spot.range = 125;
      spot.parent = bodyPivot;
      headlightSpots.push(spot);
      disposables.push(spot);
    }
  }

  // 4 Detailed Rotating Wheels with Independent Suspension, Brake Discs, Calipers & Rim Styles
  const wheelNodes: BuiltCar['wheelNodes'] = [];
  for (let i = 0; i < wheelCoords.length; i++) {
    const wc = wheelCoords[i];
    const signX = Math.sign(wc.x);
    const pivot = new TransformNode(`${namePrefix}_wpivot_${i}`, scene);
    pivot.parent = root;
    pivot.position.set(wc.x, d.wheelRadius, wc.z);

    // Non-rotating brake caliper mounted on knuckle
    const cal = CreateBox(`${namePrefix}_cal_${i}`, { width: 0.09, height: 0.2, depth: 0.14 }, scene);
    cal.position.set(signX * (d.wheelWidth * 0.22), 0.04, wc.isFront ? -d.wheelRadius * 0.48 : d.wheelRadius * 0.48);
    cal.material = caliperMat;
    cal.parent = pivot;
    disposables.push(cal);

    const spin = new TransformNode(`${namePrefix}_wspin_${i}`, scene);
    spin.parent = pivot;

    // Tire outer barrel
    const tire = CreateCylinder(`${namePrefix}_tire_${i}`, { diameter: d.wheelRadius * 2, height: d.wheelWidth, tessellation: 22 }, scene);
    tire.rotation.z = Math.PI / 2;
    tire.material = tireMat;
    tire.parent = spin;
    disposables.push(tire);

    // Inner brake rotor disc
    const rotor = CreateCylinder(`${namePrefix}_rotor_${i}`, { diameter: d.wheelRadius * 1.16, height: 0.06, tessellation: 16 }, scene);
    rotor.rotation.z = Math.PI / 2;
    rotor.position.x = signX * (d.wheelWidth * 0.14);
    rotor.material = rotorMat;
    rotor.parent = spin;
    disposables.push(rotor);

    // Rim lip barrel
    const rimOuter = CreateCylinder(`${namePrefix}_rimO_${i}`, { diameter: d.wheelRadius * 1.44, height: d.wheelWidth + 0.015, tessellation: 20 }, scene);
    rimOuter.rotation.z = Math.PI / 2;
    rimOuter.material = rimMat;
    rimOuter.parent = spin;
    disposables.push(rimOuter);

    // Outer center recess ring + style spokes
    const hubCap = CreateCylinder(`${namePrefix}_hub_${i}`, { diameter: d.wheelRadius * 0.38, height: 0.05, tessellation: 12 }, scene);
    hubCap.rotation.z = Math.PI / 2;
    hubCap.position.x = signX * (d.wheelWidth * 0.51);
    hubCap.material = darkTrimMat;
    hubCap.parent = spin;
    disposables.push(hubCap);

    const spokeCount = c.rimStyle === 'five_spoke' ? 5 : c.rimStyle === 'multispoke' ? 8 : 3;
    for (let s = 0; s < spokeCount; s++) {
      const ang = (s / spokeCount) * Math.PI * 2;
      const spoke = CreateBox(
        `${namePrefix}_sp_${i}_${s}`,
        {
          width: 0.035,
          height: c.rimStyle === 'aero' ? d.wheelRadius * 1.25 : d.wheelRadius * 1.32,
          depth: c.rimStyle === 'aero' ? 0.18 : 0.055,
        },
        scene
      );
      spoke.rotation.x = ang;
      spoke.position.x = signX * (d.wheelWidth * 0.49);
      spoke.material = c.rimStyle === 'aero' ? darkTrimMat : rimMat;
      spoke.parent = spin;
      disposables.push(spoke);
    }

    wheelNodes.push({
      pivot,
      spin,
      baseX: wc.x,
      baseY: d.wheelRadius,
      baseZ: wc.z,
      isFront: wc.isFront,
    });
  }

  return {
    root,
    bodyPivot,
    wheelNodes,
    steeringWheel,
    headlightMat,
    taillightMat,
    reverseMat,
    headlightSpots,
    boostFlames,
    exhaustOffsets,
    paintMat,
    dispose: () => {
      for (const item of disposables) {
        item.dispose();
      }
    },
  };
}
