// Complete Jellyshot animation catalog:
// - Procedural locomotion & island behaviors coupled with live viscoelastic Jell-O jiggle physics
// - 100% deterministically simulated volumetric soft-body flying-back & hit reactions (NO manual keyframes!)
// - 8-way favored heading rules & anti-snap bake plan for game/jelly-model.js.
import * as THREE from 'three';
import {
  createSoftBodyTemplate,
  simulateHitClip,
  applySimulatedClipFrame,
  evaluatePoseWithJiggle,
  OFFICIAL_PHYSICS_PARAMS,
} from './jelly-softbody.js';

export const FAVORED_HEADINGS = [0, 45, 90, 135, 180, 225, 270, 315];
export const DEFAULT_JIGGLE_INTENSITY = 0.5;

export const ANIMATIONS = [
  // Locomotion & Core (Procedural + Real Secondary Gelatin Jiggle)
  { id: 'ref',    name: 'Ref Pose',       cat: 'locomotion', duration: 1.00, loop: true, simulated: false, desc: 'Exact static CSS reference pose.' },
  { id: 'idle',   name: 'Idle Breath',    cat: 'locomotion', duration: 3.80, loop: true, simulated: false, desc: 'Soft gelatin breathing with natural blink, glance, and subtle crown jiggle.' },
  { id: 'walk',   name: 'Walk Hop',       cat: 'locomotion', duration: 0.90, loop: true, simulated: false, desc: 'Signature Jellyshot hop with touchdown belly ripples and floppy crown lag.' },
  { id: 'scurry', name: 'Panicked Flee',  cat: 'locomotion', duration: 0.56, loop: true, simulated: false, desc: 'Fast nervous escape hops with jiggly upper dome whip and startled eyes.' },
  { id: 'sneak',  name: 'Crouched Sneak', cat: 'locomotion', duration: 1.10, loop: true, simulated: false, desc: 'Low squashed tiptoe steps with cautious eye glances.' },
  { id: 'turn8',  name: '8-Way Patrol',   cat: 'locomotion', duration: 6.40, loop: true, simulated: false, desc: 'Smoothly transitions between 8 favored 45° bake directions with rotational jiggle.' },

  // Island Behaviors (Procedural + Real Secondary Gelatin Jiggle)
  { id: 'waving',     name: 'Wave Hello',     cat: 'behavior', duration: 1.60, loop: true, simulated: false, desc: 'Friendly wave with jiggly gelatin bounce while cradling the lime cup.' },
  { id: 'cheering',   name: 'Cheer Jump',     cat: 'behavior', duration: 1.20, loop: true, simulated: false, desc: 'Upbeat bounce with landing jelly wobble and raised arms.' },
  { id: 'dancing',    name: 'Beach Dance',    cat: 'behavior', duration: 2.10, loop: true, simulated: false, desc: 'Rhythmic beach groove driving juicy hip & dome gelatin sway.' },
  { id: 'chatting',   name: 'Chat & Gesture', cat: 'behavior', duration: 2.20, loop: true, simulated: false, desc: 'Casual conversation sway with expressive hand gestures and wobble.' },
  { id: 'sipping',    name: 'Sip Drink',      cat: 'behavior', duration: 2.60, loop: true, simulated: false, desc: 'Brings the lime cup toward face for a happy sip.' },
  { id: 'napping',    name: 'Napping',        cat: 'behavior', duration: 3.20, loop: true, simulated: false, desc: 'Tilted drowsy nap with closed eyes and slow deep breathing.' },
  { id: 'sunbathing', name: 'Sunbathing',     cat: 'behavior', duration: 3.20, loop: true, simulated: false, desc: 'Flattened relaxed lounge in the sun with arms spread.' },
  { id: 'startled',   name: 'Startled',       cat: 'behavior', duration: 1.40, loop: true, simulated: false, desc: 'Witness shock recoil hop with bugged-out eyes and after-jiggle.' },

  // Flying Back & Hit Reactions (100% Volumetric Soft-Body Simulated — Zero Manual Keyframes!)
  { id: 'fly_back_center', name: 'Chest Fly-Back',   cat: 'hit', duration: 1.65, loop: false, simulated: true, desc: 'Simulated soft-body chest shot: real bullet scoop, volumetric squish, floor bounce & wobble.' },
  { id: 'fly_back_high',   name: 'Headshot Flip',    cat: 'hit', duration: 1.75, loop: false, simulated: true, desc: 'Simulated crown hit whips the soft-body dome into a tumbling backflip and pancake splat.' },
  { id: 'fly_back_low',    name: 'Low Trip Slam',    cat: 'hit', duration: 1.60, loop: false, simulated: true, desc: 'Simulated low base sweep flips feet backward so the jelly slams and ripples on the floor.' },
  { id: 'fly_bank_left',   name: 'Left Flank Bank',  cat: 'hit', duration: 1.65, loop: false, simulated: true, desc: 'Simulated left-flank billiard deflection launching diagonally with floppy arm drag.' },
  { id: 'fly_bank_right',  name: 'Right Flank Bank', cat: 'hit', duration: 1.65, loop: false, simulated: true, desc: 'Simulated right-flank billiard deflection with cup flying loose on impact.' },
  { id: 'fly_spin_out',    name: 'Glancing Spin',    cat: 'hit', duration: 1.65, loop: false, simulated: true, desc: 'Simulated grazing edge shot spinning rapidly before flopping like Jell-O.' },
  { id: 'fly_wall_splat',  name: 'Backstop Splat',   cat: 'hit', duration: 1.65, loop: false, simulated: true, desc: 'Simulated hard torso blast flattening flat against a backstop wall before peeling off.' },
  { id: 'dazed_twitch',    name: 'Dazed Twitch',     cat: 'hit', duration: 1.80, loop: true,  simulated: true, desc: 'Simulated wounded post-landing soft-body shudders and involuntary jelly spasms.' },
  { id: 'swell_pop',       name: 'Pre-Pop Swell',    cat: 'hit', duration: 0.90, loop: false, simulated: true, desc: 'Simulated hydrostatic overpressure swelling & high-frequency lattice tremors before POP.' },
];

export const ANIMATIONS_BY_ID = Object.fromEntries(ANIMATIONS.map(a => [a.id, a]));

const SIMULATED_RECIPES = {
  fly_back_center: {
    mode: 'shot',
    duration: 1.65,
    seed: 1101,
    hitPoint: new THREE.Vector3(0.0, 0.86, 0.85),
    rayDir: new THREE.Vector3(0.0, -0.14, -1.0),
    shotOpts: { powerMul: 1.0, liftMul: 1.0, spinMul: 0.95, expr: 'dazed' },
  },
  fly_back_high: {
    mode: 'shot',
    duration: 1.75,
    seed: 2203,
    hitPoint: new THREE.Vector3(0.0, 1.42, 0.56),
    rayDir: new THREE.Vector3(0.0, -0.26, -1.0),
    shotOpts: { powerMul: 1.06, liftMul: 1.15, spinMul: 1.50, yankMul: 1.2, expr: 'dazed' },
  },
  fly_back_low: {
    mode: 'shot',
    duration: 1.60,
    seed: 3307,
    hitPoint: new THREE.Vector3(0.0, 0.28, 0.88),
    rayDir: new THREE.Vector3(0.0, 0.16, -1.0),
    shotOpts: { powerMul: 0.98, liftMul: 0.82, spinMul: 1.32, yankMul: 1.15, expr: 'dazed' },
  },
  fly_bank_left: {
    mode: 'shot',
    duration: 1.65,
    seed: 4409,
    hitPoint: new THREE.Vector3(-0.74, 0.82, 0.58),
    rayDir: new THREE.Vector3(0.42, -0.10, -0.90),
    shotOpts: { powerMul: 1.05, liftMul: 1.05, spinMul: 1.15, expr: 'dazed' },
  },
  fly_bank_right: {
    mode: 'shot',
    duration: 1.65,
    seed: 5511,
    hitPoint: new THREE.Vector3(0.74, 0.82, 0.58),
    rayDir: new THREE.Vector3(-0.42, -0.10, -0.90),
    shotOpts: { powerMul: 1.05, liftMul: 1.05, spinMul: 1.15, expr: 'dazed' },
  },
  fly_spin_out: {
    mode: 'shot',
    duration: 1.65,
    seed: 6613,
    hitPoint: new THREE.Vector3(0.84, 0.86, 0.36),
    rayDir: new THREE.Vector3(-0.28, -0.06, -0.96),
    shotOpts: { powerMul: 0.94, liftMul: 0.95, spinMul: 1.20, yawSpin: -11.5, expr: 'dazed' },
  },
  fly_wall_splat: {
    mode: 'shot',
    duration: 1.65,
    seed: 7717,
    hitPoint: new THREE.Vector3(0.0, 0.92, 0.86),
    rayDir: new THREE.Vector3(0.0, -0.04, -1.0),
    shotOpts: { powerMul: 1.38, liftMul: 0.96, spinMul: 0.80, expr: 'dazed' },
    overrides: { backWall: true, wallZ: -2.45, bounciness: 0.28 },
  },
  dazed_twitch: {
    mode: 'twitch',
    duration: 1.80,
    seed: 8819,
  },
  swell_pop: {
    mode: 'swell',
    duration: 0.90,
    seed: 9923,
    detachCup: false,
  },
};

export const BAKE_PLAN_SUMMARY = {
  title: 'Anti-Snap 8-Heading Bake & Soft-Body Gelatin Runtime Architecture',
  problem: [
    'Hit clips were previously baked at only 4 cardinal facings (0°, 90°, 180°, 270°) while walkers used 32 angles (11.25° steps). Shooting a jelly facing 45° or 135° snapped its visual angle up to 45° on frame 0.',
    'launch() also applied instant random scale (0.95–1.05×) and jumped straight from walking squash into an upright idle clip frame — and stiff keyframed motion did not read like real jiggly gelatin.',
  ],
  solution: [
    '100% Simulated Soft-Body Flying-Back Clips: Every hit animation (Chest, Headshot Flip, Low Trip, Bank L/R, Glancing Spin, Backstop Splat, Dazed Twitch, Pre-Pop Swell) is deterministically simulated using our 48-particle volumetric Shape-Matching gelatin solver + melon-baller bullet cratering.',
    'Real Jiggly Physics in Locomotion & Behaviors: Walk hops, idle breaths, beach dances, and panic flees run a viscoelastic 3-mode secondary Jell-O deformer so crowns lag, bellies ripple on landing, and eyes/arms ride the wobbling surface.',
    'Favored 8-Direction Locomotion (0°, 45°, 90°, 135°, 180°, 225°, 270°, 315°): Jellies smoothly turn between headings during travel and settle onto the 8 canonical 45° bake headings when cruising straight or standing.',
    '5 Unique + 3 Mirrored Hit Bakes & Exact Frame-0 Continuity: Frame 0 of every simulated shot matches the exact upright rest pose (0 crater, 0 offset), reducing heading mismatch from 45° down to ~0° with zero pop.',
  ],
  bakeMatrix: [
    { group: 'Locomotion & Behaviors (17 unique / 32 total)', frames: '16–24 frames + secondary Jell-O jiggle', notes: '18° camera pitch, glossy red jelly model + socketed cup/arms' },
    { group: 'Soft-Body Simulated Hits (5 unique / 8 total × 7 zones)', frames: '48–52 frames @ 30 fps', notes: 'Deterministically simulated volumetric gelatin trajectories with live bullet cratering' },
    { group: 'Splat & Burst FX (Rapier3D + Metaball GPU)', frames: 'Runtime heightfield + bouncing jelly chunks', notes: 'Tuned live in Physics & Splat Lab (raised lip, candy-pink specular, white pill, inner glow)' },
  ],
};

const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);
const smoothstep = (a, b, x) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;

export function nearestFavoredHeadingDeg(deg) {
  const n = ((deg % 360) + 360) % 360;
  return (Math.round(n / 45) * 45) % 360;
}

/* ---------------- Procedural Evaluator for Locomotion & Behaviors ---------------- */
export function evaluateProceduralPose(animId, t = 0) {
  const anim = ANIMATIONS_BY_ID[animId] ?? ANIMATIONS_BY_ID.ref;
  const duration = anim.duration;
  const lt = anim.loop ? ((t % duration) + duration) % duration : Math.min(Math.max(0, t), duration);
  const u = duration > 0 ? lt / duration : 0;

  let x = 0, y = 0, z = 0;
  let rx = 0, ry = 0, rz = 0;
  let sx = 1, sy = 1, sz = 1;
  let lf = 0, lo = 0, rf = 0, ro = 0;
  let blink = 0;
  let lookX = 0, lookY = 0;
  let expr = 'normal';

  switch (animId) {
    case 'ref':
      break;

    case 'idle': {
      const q = Math.sin(u * Math.PI * 2) * 0.030;
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      lo = 0.04 + Math.sin(u * Math.PI * 2) * 0.04;
      ro = 0.025 + Math.sin(u * Math.PI * 2 + 0.5) * 0.025;
      lf = Math.sin(u * Math.PI * 2) * 0.04;
      rf = Math.cos(u * Math.PI * 2) * 0.03;
      lookX = Math.sin(u * Math.PI * 2) * 0.04;
      lookY = Math.sin(u * Math.PI * 2) * 0.02;
      if (lt < 0.14) blink = Math.sin((lt / 0.14) * Math.PI);
      break;
    }

    case 'walk': {
      const s = u * Math.PI * 2;
      y = Math.abs(Math.sin(s)) * 0.19;
      const q = 0.070 * Math.cos(2 * Math.PI * u) + 0.030 * Math.cos(4 * Math.PI * u - 0.7);
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      rz = Math.sin(s) * 0.068;
      ry = Math.sin(s + 0.5) * 0.085;
      lf = Math.sin(s) * 0.36;
      rf = -Math.sin(s) * 0.22;
      lo = 0.09 + Math.abs(Math.sin(s)) * 0.08;
      ro = 0.04 + Math.abs(Math.sin(s)) * 0.04;
      break;
    }

    case 'scurry': {
      const s = u * Math.PI * 2;
      y = Math.abs(Math.sin(s)) * 0.24;
      const q = 0.095 * Math.cos(2 * Math.PI * u);
      sy = 1 - q;
      sx = sz = 1 + q * 0.7;
      rx = 0.14;
      rz = Math.sin(s) * 0.12;
      ry = Math.sin(s) * 0.18;
      lf = 0.45 + Math.sin(s) * 0.45;
      rf = 0.35 - Math.sin(s) * 0.35;
      lo = 0.42 + Math.abs(Math.sin(s)) * 0.22;
      ro = 0.28 + Math.abs(Math.sin(s)) * 0.18;
      expr = 'startled';
      lookX = Math.sin(s * 2.0) * 0.06;
      break;
    }

    case 'sneak': {
      const s = u * Math.PI * 2;
      y = Math.abs(Math.sin(s)) * 0.07;
      sy = 0.86 - Math.cos(2 * s) * 0.04;
      sx = sz = 1.10 + Math.cos(2 * s) * 0.03;
      rx = 0.10;
      rz = Math.sin(s) * 0.05;
      lf = Math.sin(s) * 0.24;
      rf = -Math.sin(s) * 0.15;
      lo = 0.05;
      ro = 0.03;
      lookX = Math.sin(s) * 0.11;
      lookY = 0.04;
      break;
    }

    case 'turn8': {
      const seg = Math.floor(u * 4);
      const su = (u * 4) % 1;
      const h0 = seg * (Math.PI / 4);
      const h1 = (seg + 1) * (Math.PI / 4);
      const turnT = smoothstep(0.55, 0.92, su);
      ry = lerp(h0, h1, turnT);
      const hopEnv = smoothstep(0.50, 0.60, su) * (1 - smoothstep(0.88, 0.98, su));
      const s = su * Math.PI * 6;
      y = Math.abs(Math.sin(s)) * 0.14 * hopEnv;
      const q = (Math.cos(2 * s) * 0.06) * hopEnv + Math.sin(u * Math.PI * 8) * 0.025 * (1 - hopEnv);
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      lf = Math.sin(s) * 0.30 * hopEnv;
      rf = -Math.sin(s) * 0.18 * hopEnv;
      lo = 0.06 + 0.08 * hopEnv;
      ro = 0.03 + 0.04 * hopEnv;
      break;
    }

    case 'waving': {
      const s = u * Math.PI * 2;
      y = Math.max(0, Math.sin(s)) * 0.05;
      const q = Math.sin(s) * 0.03;
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      rz = -0.06;
      lf = 0.35;
      lo = 1.45 + Math.sin(s * 2) * 0.32;
      ro = 0.04;
      expr = 'happy';
      break;
    }

    case 'cheering': {
      const k = Math.abs(Math.sin(u * Math.PI * 2));
      y = k * 0.28;
      const q = (0.5 - k) * 0.11;
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      lf = rf = 0.25;
      lo = 1.35 + k * 0.30;
      ro = 0.95 + k * 0.25;
      expr = 'happy';
      break;
    }

    case 'dancing': {
      const s = u * Math.PI * 2;
      y = Math.abs(Math.sin(s * 2)) * 0.19;
      const q = -Math.max(0, 0.08 - y * 0.5) * 0.85;
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      ry = Math.sin(s) * 0.40;
      rz = Math.sin(s) * 0.13;
      lo = 0.85 + Math.sin(s * 2) * 0.55;
      ro = 0.55 - Math.sin(s * 2) * 0.35;
      expr = 'happy';
      break;
    }

    case 'chatting': {
      const s = u * Math.PI * 2;
      y = Math.max(0, Math.sin(s * 2)) * 0.04;
      rz = Math.sin(s) * 0.08;
      ry = Math.sin(s * 0.5) * 0.16;
      lf = 0.30 + Math.sin(s * 2) * 0.28;
      lo = 0.22 + Math.cos(s * 2) * 0.15;
      rf = 0.18 + Math.sin(s * 2 + 1.1) * 0.15;
      ro = 0.12;
      lookX = Math.sin(s) * 0.05;
      break;
    }

    case 'sipping': {
      const lift = smoothstep(0.15, 0.42, u) * (1 - smoothstep(0.68, 0.92, u));
      rf = 0.95 * lift;
      ro = -0.35 * lift;
      rx = -0.06 * lift;
      rz = 0.05 * lift;
      sy = 1 - Math.sin(u * Math.PI * 2) * 0.025;
      sx = sz = 1 + (1 - sy) * 0.65;
      expr = lift > 0.5 ? 'happy' : 'normal';
      lookX = 0.07 * lift;
      lookY = -0.04 * lift;
      break;
    }

    case 'napping': {
      const b = Math.sin(u * Math.PI * 2) * 0.05;
      sy = 0.94 - b;
      sx = sz = 1.04 + b * 0.6;
      rz = 0.11;
      rx = 0.06;
      lo = ro = -0.02;
      expr = 'closed';
      break;
    }

    case 'sunbathing': {
      const b = Math.sin(u * Math.PI * 2) * 0.025;
      sy = 0.78 - b;
      sx = sz = 1.18 + b * 0.5;
      lo = 0.75;
      ro = 0.55;
      expr = 'closed';
      break;
    }

    case 'startled': {
      const env = smoothstep(0.0, 0.14, u) * (1 - smoothstep(0.65, 1.0, u));
      const jump = Math.sin(clamp01(u / 0.55) * Math.PI) * (u < 0.55 ? 1 : 0);
      y = jump * 0.28;
      const q = jump * -0.10 + (1 - jump) * env * 0.06;
      sy = 1 - q;
      sx = sz = 1 + q * 0.65;
      rx = -0.12 * env;
      lo = 0.95 * env;
      ro = 0.75 * env;
      lf = 0.25 * env;
      rf = 0.20 * env;
      expr = env > 0.15 ? 'startled' : 'normal';
      break;
    }
  }

  return {
    x,
    y,
    z,
    rx,
    ry,
    rz,
    sx,
    sy,
    sz,
    armL: [lf, lo],
    armR: [rf, ro],
    eyeLook: [lookX, lookY],
    blink,
    expr,
  };
}

/* ---------------- Lazy Deterministic Soft-Body Clip Cache ---------------- */
const simClipCache = new Map();
let cachedPhysParams = { ...OFFICIAL_PHYSICS_PARAMS };

export function invalidateSimulatedClips(physPatch = {}) {
  Object.assign(cachedPhysParams, physPatch);
  simClipCache.clear();
}

export function getSimulatedClip(animId, jelly) {
  const recipe = SIMULATED_RECIPES[animId];
  if (!recipe) return null;
  let clip = simClipCache.get(animId);
  if (!clip) {
    const template = createSoftBodyTemplate(jelly);
    clip = simulateHitClip(template, recipe, cachedPhysParams, 30);
    simClipCache.set(animId, clip);
  }
  return clip;
}

/* ---------------- Unified Studio Pose Driver ---------------- */
export function applyAnimation(jelly, animId, t = 0, opts = {}) {
  const anim = ANIMATIONS_BY_ID[animId] ?? ANIMATIONS_BY_ID.ref;
  const headingDeg = opts.headingDeg ?? 0;
  const template = createSoftBodyTemplate(jelly);
  jelly.setFaceTime?.(t);

  if (anim.simulated) {
    const clip = getSimulatedClip(anim.id, jelly);
    const lt = anim.loop
      ? ((t % anim.duration) + anim.duration) % anim.duration
      : Math.min(Math.max(0, t), anim.duration);
    applySimulatedClipFrame(template, jelly, clip, lt, headingDeg);
    if (opts.faceOverride && opts.faceOverride !== 'auto') {
      jelly.setExpression(opts.faceOverride);
    }
    return;
  }

  const jiggleIntensity = opts.jiggleIntensity ?? DEFAULT_JIGGLE_INTENSITY;
  evaluatePoseWithJiggle(
    evaluateProceduralPose,
    anim.id,
    t,
    anim.duration,
    anim.loop,
    { headingDeg, intensity: jiggleIntensity },
    template,
    jelly,
  );
  if (opts.faceOverride && opts.faceOverride !== 'auto') {
    jelly.setExpression(opts.faceOverride);
  }
}
