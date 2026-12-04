// Owner-tuned official jelly physics, splatter and Voronoi break-apart settings (DEC-25, ART-24) and the
// deterministic pop burst layout, with no Three.js dependency, so the studio (jelly-softbody.js,
// jelly-physics-lab.js) and the island (game/island/jelly-world.js) share one source of truth.

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const OFFICIAL_PHYSICS_PARAMS = Object.freeze({
  impulse: 4.25,
  lift: 5.25,
  spin: 16,
  firmness: 0.12,
  jiggleDamping: 1.4,
  bounciness: 0.84,
  friction: 0.65,
  craterSize: 0.66,
  timeScale: 1,
  cupDetach: false,
  backWall: false,
  dropletCount: 58,
  burstSpread: 0.5,
  splatThickness: 1.6,
  lipRim: 0.8,
  glossStrength: 1.5,
  innerGlow: 0.4,
  swellMs: 0,
});

export const DEFAULT_SPLAT_DESIGN_PARAMS = Object.freeze({
  // Spread & drop geometry (all live in-place)
  dropSize: 2.2,
  dropSizeVar: 1,
  dropStretch: 0,
  spreadFalloff: 0.4,
  clusterTightness: 0.65,
  centerPoolSize: 1.7,
  centerLobes: 8,
  lobeReach: 0.65,
  microSpecks: 6,
  chunkCount: 0,
  chunkSize: 0.4,
  // Surface & directional lighting (all live in-place)
  splatMerge: 0.48,
  glossSize: 0.36,
  lightAngle: 88,
  lightElev: 58,
  shadowOpacity: 0.4,
});

export const DEFAULT_RUPTURE_PARAMS = Object.freeze({
  ruptureMs: 120,
  ruptureHandOff: 0.28,
  ruptureSwellBoost: 0.34,
  voronoiScale: 2.25,
  voronoiJitter: 1.0,
  voronoiWarp: 0.10,
  voronoiWarpFreq: 4.5,
  voronoiStretchY: 1.30,
  seamRandomness: 0.30,
  seamSplitCurve: 1.25,
  seamRimDark: 1.0,
  seamRimWidth: 0.02,
  seamPinkSheen: 0.30,
  eyePopPoint: 0.45,
  // Inward suction controls for deconstructing metaball particles
  particleInwardPull: 0,
  particleSuckMs: 0,
  particleSuckHeight: 0.55,
});

export const DEFAULT_PHYSICS_PARAMS = Object.freeze({
  ...OFFICIAL_PHYSICS_PARAMS,
  ...DEFAULT_SPLAT_DESIGN_PARAMS,
  ...DEFAULT_RUPTURE_PARAMS,
});

/**
 * Deterministically generate central pool lobes, droplet trajectories/landings,
 * micro-specks, and 3D jelly chunk placements from a seed and design params.
 */
export function computeBurstLayout(origin, dir, seed = 4201, rawParams = {}) {
  const p = { ...DEFAULT_PHYSICS_PARAMS, ...rawParams };
  const rand = mulberry32(seed);
  const ox = origin?.x ?? 0;
  const oy = origin?.y ?? 0.85;
  const oz = origin?.z ?? 0;

  const dLen = Math.hypot(dir?.x ?? 0, dir?.z ?? -1);
  const dirX = dLen > 1e-4 ? (dir.x ?? 0) / dLen : 0;
  const dirZ = dLen > 1e-4 ? (dir.z ?? -1) / dLen : -1;
  const baseAngle = Math.atan2(dirZ, dirX);

  const centerStamps = [];
  if (p.centerPoolSize > 0.01) {
    const cs = p.centerPoolSize;
    centerStamps.push({
      x: ox,
      z: oz,
      rx: 1.08 * cs,
      rz: 0.92 * cs,
      angle: rand() * Math.PI * 2,
      weight: 0.98,
    });
    const lobeCount = Math.max(0, Math.round(p.centerLobes));
    for (let i = 0; i < lobeCount; i++) {
      const a = (i / Math.max(1, lobeCount)) * Math.PI * 2 + (rand() - 0.5) * 0.55;
      const d = (0.34 + rand() * 0.52) * cs * p.lobeReach;
      centerStamps.push({
        x: ox + Math.cos(a) * d,
        z: oz + Math.sin(a) * d,
        rx: (0.44 + rand() * 0.26) * cs,
        rz: (0.32 + rand() * 0.20) * cs,
        angle: a,
        weight: 0.78,
      });
    }
  }

  // Pick 4 radial jet streams for natural asymmetric clustering
  const jets = [];
  for (let j = 0; j < 4; j++) {
    jets.push(baseAngle + (j / 4) * Math.PI * 2 + (rand() - 0.5) * 0.75);
  }

  const tight = clamp01(p.clusterTightness);
  const falloffExp = 1.85 - 1.45 * clamp01(p.spreadFalloff);
  const spread = Math.max(0.05, p.burstSpread);
  const g = 18.5;
  const y0 = Math.max(0.25, oy);

  const dropletDefs = [];
  const nDrops = Math.max(0, Math.round(p.dropletCount));
  for (let i = 0; i < nDrops; i++) {
    const uAngle = rand() * Math.PI * 2;
    const jet = jets[i % jets.length] + (rand() - 0.5) * 0.52;
    const cx = Math.cos(uAngle) * (1 - tight) + Math.cos(jet) * tight;
    const cz = Math.sin(uAngle) * (1 - tight) + Math.sin(jet) * tight;
    const theta = Math.atan2(cz, cx);

    const dist = (0.55 + Math.pow(rand(), falloffExp) * 4.35) * spread;
    const landX = ox + Math.cos(theta) * dist + dirX * (0.45 * spread);
    const landZ = oz + Math.sin(theta) * dist + dirZ * (0.45 * spread);

    const rawSize = 0.042 + rand() * 0.072;
    const sizeFactor = 1.0 + ((rawSize - 0.078) / 0.036) * p.dropSizeVar;
    const r = Math.max(0.022, 0.078 * sizeFactor * p.dropSize);

    const vy = 2.8 + rand() * 4.8;
    const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0.05, y0 - 0.02))) / g;
    const vx = (landX - ox) / tFlight;
    const vz = (landZ - oz) / tFlight;

    const spd = Math.hypot(vx, vz);
    const stretch = 1.0 + Math.min(2.2, spd * 0.22 * p.dropStretch);
    const baseR = r * 3.8;
    const angle = Math.atan2(-(landZ - oz), landX - ox);

    dropletDefs.push({
      landX,
      landZ,
      r,
      vx,
      vy,
      vz,
      rx: baseR * stretch,
      rz: baseR,
      angle,
      weight: 0.64,
    });
  }

  const microSpeckStamps = [];
  const nSpecks = Math.max(0, Math.round(p.microSpecks));
  const speckTight = clamp01(tight * 0.8 + 0.1);
  for (let i = 0; i < nSpecks; i++) {
    const uAngle = rand() * Math.PI * 2;
    const jet = jets[i % jets.length] + (rand() - 0.5) * 0.68;
    const cx = Math.cos(uAngle) * (1 - speckTight) + Math.cos(jet) * speckTight;
    const cz = Math.sin(uAngle) * (1 - speckTight) + Math.sin(jet) * speckTight;
    const theta = Math.atan2(cz, cx);

    const dist = (0.4 + Math.pow(rand(), 1.15) * 4.8) * Math.max(0.3, spread);
    const x = ox + Math.cos(theta) * dist + dirX * (0.35 * spread);
    const z = oz + Math.sin(theta) * dist + dirZ * (0.35 * spread);
    const r = (0.045 + rand() * 0.068) * (0.65 + 0.35 * p.dropSize);
    const stretch = 1.0 + rand() * 0.45 * p.dropStretch;

    microSpeckStamps.push({
      x,
      z,
      rx: r * stretch,
      rz: r,
      angle: Math.atan2(-(z - oz), x - ox),
      weight: 0.54,
    });
  }

  const chunkDefs = [];
  const nChunks = Math.max(0, Math.round(p.chunkCount));
  for (let i = 0; i < nChunks; i++) {
    const a = (i / Math.max(1, nChunks)) * Math.PI * 2 + (rand() - 0.5) * 0.4;
    const sp = (2.4 + rand() * 3.6) * Math.max(0.25, spread);
    const vy = 3.2 + rand() * 4.2;
    const sz = Math.max(0.04, (0.11 + rand() * 0.11) * p.chunkSize);
    const sx = (rand() - 0.5) * 0.35;
    const szOff = (rand() - 0.5) * 0.35;
    const vx = Math.cos(a) * sp;
    const vz = Math.sin(a) * sp;
    const tC = ((vy + Math.sqrt(vy * vy + 2 * g * 0.6)) / g) * 0.65;

    chunkDefs.push({
      sx,
      szOff,
      vx,
      vy,
      vz,
      angVel: {
        x: (rand() - 0.5) * 12,
        y: (rand() - 0.5) * 12,
        z: (rand() - 0.5) * 12,
      },
      landX: ox + sx + vx * tC,
      landZ: oz + szOff + vz * tC,
      rotEuler: [rand() * 3.14, rand() * 6.28, rand() * 3.14],
      sz,
    });
  }

  return {
    centerStamps,
    dropletDefs,
    microSpeckStamps,
    chunkDefs,
  };
}
