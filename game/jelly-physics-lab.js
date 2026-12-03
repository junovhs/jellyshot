// Volumetric soft-body gelatin ragdoll + Rapier3D WASM prop/debris physics +
// GPU metaball heightfield liquid splat floor for Jellyshot Studio.
import * as THREE from 'three';
import { createSoftBodyTemplate, createSoftBodyInstance, OFFICIAL_PHYSICS_PARAMS } from './jelly-softbody.js';

const SPLAT_AREA = 18.0; // world units [-9.0, +9.0] in X and Z (no edge clipping)
const SPLAT_RES = 1024;
const WALL_Z = -3.55;

export { OFFICIAL_PHYSICS_PARAMS };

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
  particleInwardPull: 1.20,
  particleSuckMs: 90,
  particleSuckHeight: 0.55,
});

export const DEFAULT_PHYSICS_PARAMS = Object.freeze({
  ...OFFICIAL_PHYSICS_PARAMS,
  ...DEFAULT_SPLAT_DESIGN_PARAMS,
  ...DEFAULT_RUPTURE_PARAMS,
});

const RUPTURE_PARAM_KEYS = new Set(Object.keys(DEFAULT_RUPTURE_PARAMS));

const LAYOUT_PARAM_KEYS = new Set([
  'dropletCount',
  'burstSpread',
  'dropSize',
  'dropSizeVar',
  'dropStretch',
  'spreadFalloff',
  'clusterTightness',
  'centerPoolSize',
  'centerLobes',
  'lobeReach',
  'microSpecks',
  'chunkCount',
  'chunkSize',
]);

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }
function lerp(a, b, t) { return a + (b - a) * t; }

function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

export async function createPhysicsLab({ scene, renderer, jelly }) {
  const RAPIER_MOD = await import('@dimforge/rapier3d-compat');
  const RAPIER = RAPIER_MOD.default || RAPIER_MOD;
  await RAPIER.init();

  const params = { ...DEFAULT_PHYSICS_PARAMS };
  const labGroup = new THREE.Group();
  labGroup.name = 'PhysicsLabFX';
  labGroup.visible = false;
  scene.add(labGroup);

  // Volumetric multi-cluster gelatin solver for the approved glossy jelly model
  const softTemplate = createSoftBodyTemplate(jelly);
  const softBody = createSoftBodyInstance(softTemplate, { ...params, wallZ: WALL_Z });

  // Optional backstop wall visual
  const wallGeo = new THREE.PlaneGeometry(11.0, 4.4);
  const wallMat = new THREE.MeshBasicMaterial({
    color: '#e59a5e',
    transparent: true,
    opacity: 0.36,
    side: THREE.DoubleSide,
  });
  const wallMesh = new THREE.Mesh(wallGeo, wallMat);
  wallMesh.position.set(0, 2.2, WALL_Z - 0.02);
  wallMesh.visible = false;
  labGroup.add(wallMesh);

  /* ---------------- Offscreen Metaball Liquid Splat Heightfield ---------------- */
  const canHalfFloat = !!(
    renderer.capabilities.isWebGL2 &&
    (renderer.extensions.has('EXT_color_buffer_half_float') ||
      renderer.extensions.has('EXT_color_buffer_float'))
  );
  const accumScale = canHalfFloat ? 1.0 : 0.18;

  const splatRT = new THREE.WebGLRenderTarget(SPLAT_RES, SPLAT_RES, {
    type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const stampScene = new THREE.Scene();
  const stampCam = new THREE.OrthographicCamera(
    -SPLAT_AREA / 2, SPLAT_AREA / 2,
    SPLAT_AREA / 2, -SPLAT_AREA / 2,
    -1, 1,
  );
  const stampGeo = new THREE.PlaneGeometry(2, 2);

  const STAMP_POOL = 192;
  const stampMeshes = [];
  for (let i = 0; i < STAMP_POOL; i++) {
    const m = new THREE.Mesh(
      stampGeo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: {
          uWeight: { value: 0.6 },
          uAccumScale: { value: accumScale },
        },
        vertexShader: /* glsl */`
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uWeight;
          uniform float uAccumScale;
          varying vec2 vP;
          void main() {
            float d = dot(vP, vP);
            if (d >= 1.0) discard;
            float k = 1.0 - d;
            float w = k * k * k * uWeight * uAccumScale;
            gl_FragColor = vec4(w, w * 0.25, 0.0, w);
          }
        `,
      }),
    );
    m.visible = false;
    stampScene.add(m);
    stampMeshes.push(m);
  }
  const pendingStamps = [];
  const savedViewport = new THREE.Vector4();
  const savedClearColor = new THREE.Color();

  function queueStamp(x, z, rx, rz, angle = 0, weight = 0.65) {
    pendingStamps.push({ x, z, rx, rz, angle, weight });
  }

  function clearSplatBufferOnly() {
    const prevTarget = renderer.getRenderTarget();
    const prevScissor = renderer.getScissorTest();
    renderer.getViewport(savedViewport);
    renderer.getClearColor(savedClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setScissorTest(false);
    renderer.setRenderTarget(splatRT);
    renderer.setViewport(0, 0, SPLAT_RES, SPLAT_RES);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);

    renderer.setRenderTarget(prevTarget);
    renderer.setViewport(savedViewport);
    renderer.setScissorTest(prevScissor);
    renderer.setClearColor(savedClearColor, prevClearAlpha);
    pendingStamps.length = 0;
  }

  function flushStamps() {
    if (!pendingStamps.length) return;
    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevScissor = renderer.getScissorTest();
    renderer.getViewport(savedViewport);

    renderer.autoClear = false;
    renderer.setScissorTest(false);
    renderer.setRenderTarget(splatRT);
    renderer.setViewport(0, 0, SPLAT_RES, SPLAT_RES);

    while (pendingStamps.length) {
      const batch = pendingStamps.splice(0, STAMP_POOL);
      for (let i = 0; i < STAMP_POOL; i++) {
        const m = stampMeshes[i];
        if (i < batch.length) {
          const s = batch[i];
          // Top-down ortho maps world X -> X, world Z -> -Y
          m.position.set(s.x, -s.z, 0);
          m.scale.set(s.rx, s.rz, 1);
          m.rotation.z = s.angle;
          m.material.uniforms.uWeight.value = s.weight;
          m.visible = true;
        } else {
          m.visible = false;
        }
      }
      renderer.render(stampScene, stampCam);
    }

    renderer.setRenderTarget(prevTarget);
    renderer.setViewport(savedViewport);
    renderer.setScissorTest(prevScissor);
    renderer.autoClear = prevAutoClear;
  }

  clearSplatBufferOnly();

  // Glossy liquid splat floor plane matching the approved red jelly palette
  const splatFloorGeo = new THREE.PlaneGeometry(SPLAT_AREA, SPLAT_AREA);
  splatFloorGeo.rotateX(-Math.PI / 2);
  const splatFloorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uHeightTex: { value: splatRT.texture },
      uTexel: { value: 1.0 / SPLAT_RES },
      uAccumScale: { value: accumScale },
      uThickness: { value: params.splatThickness },
      uThreshold: { value: params.splatMerge },
      uLipRim: { value: params.lipRim },
      uGloss: { value: params.glossStrength },
      uGlossSize: { value: params.glossSize },
      uLightAngle: { value: (params.lightAngle * Math.PI) / 180 },
      uLightElev: { value: (params.lightElev * Math.PI) / 180 },
      uInnerGlow: { value: params.innerGlow },
      uShadowOpacity: { value: params.shadowOpacity },
      uScreenRightUV: { value: new THREE.Vector2(1, 0) },
      uScreenUpUV: { value: new THREE.Vector2(0, 1) },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uHeightTex;
      uniform float uTexel;
      uniform float uAccumScale;
      uniform float uThickness;
      uniform float uThreshold;
      uniform float uLipRim;
      uniform float uGloss;
      uniform float uGlossSize;
      uniform float uLightAngle;
      uniform float uLightElev;
      uniform float uInnerGlow;
      uniform float uShadowOpacity;
      uniform vec2 uScreenRightUV;
      uniform vec2 uScreenUpUV;
      varying vec2 vUv;

      float rawF(vec2 uv) {
        float border = smoothstep(0.0, 0.025, uv.x) * smoothstep(1.0, 0.975, uv.x)
                     * smoothstep(0.0, 0.025, uv.y) * smoothstep(1.0, 0.975, uv.y);
        return (texture2D(uHeightTex, clamp(uv, 0.0, 1.0)).a / max(0.01, uAccumScale)) * border;
      }

      float domeH(vec2 uv) {
        float f = rawF(uv);
        float T = max(0.06, uThreshold * 0.68);
        float e = max(0.0, f - T);
        float shaped = e / (e + 0.65);
        return pow(shaped, 0.58) * (0.55 + 0.45 * uThickness);
      }

      void main() {
        float T = max(0.06, uThreshold * 0.68);
        float f = rawF(vUv);

        vec2 l2 = vec2(cos(uLightAngle), sin(uLightAngle));
        vec3 L = normalize(vec3(cos(uLightElev) * l2.x, sin(uLightElev), cos(uLightElev) * l2.y));

        // Cast shadow strictly opposite the active light direction
        vec2 shOff = (uScreenRightUV * l2.x + uScreenUpUV * l2.y) * (0.0038 + 0.0028 * uThickness);
        float sh = rawF(vUv + shOff);
        float shadowCov = smoothstep(T - 0.024, T + 0.032, sh);

        float cov = smoothstep(T - 0.018, T + 0.018, f);

        // Raised dark-cherry rim lip on the bottom/front edge (screen-down side)
        vec2 lipStep = uScreenUpUV * (0.0020 * (0.45 + 0.55 * uThickness) * (0.25 + 0.75 * uLipRim));
        float fLip = max(rawF(vUv + lipStep), rawF(vUv + lipStep * 2.0));
        float lipCov = smoothstep(T - 0.018, T + 0.018, fLip);
        float allCov = max(cov, lipCov);

        if (allCov < 0.004 && shadowCov < 0.004) discard;

        vec4 shadowCol = vec4(0.86, 0.42, 0.27, uShadowOpacity) * shadowCov * (1.0 - allCov);
        if (allCov < 0.004) {
          gl_FragColor = shadowCol;
          return;
        }

        // Smooth non-clamping dome gradient projected onto camera screen axes
        float tx = uTexel * 1.8;
        float tl = domeH(vUv + vec2(-tx,  tx)), tc = domeH(vUv + vec2(0.0,  tx)), tr = domeH(vUv + vec2( tx,  tx));
        float ml = domeH(vUv + vec2(-tx,  0.0)),                                   mr = domeH(vUv + vec2( tx,  0.0));
        float bl = domeH(vUv + vec2(-tx, -tx)), bc = domeH(vUv + vec2(0.0, -tx)), br = domeH(vUv + vec2( tx, -tx));
        float gx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.25;
        float gy = ((tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br)) * 0.25;
        float gRight = dot(vec2(gx, gy), uScreenRightUV);
        float gUp    = dot(vec2(gx, gy), uScreenUpUV);

        float slopeGain = 2.6 + 1.8 * uThickness;
        vec3 N = normalize(vec3(-gRight * slopeGain, 1.0, -gUp * slopeGain));

        float e = max(0.0, f - T);
        float domeProfile = pow(e / (e + 0.65), 0.58);
        float thick = clamp(domeProfile * (0.75 + 0.25 * uThickness), 0.0, 1.0);

        // Directional cherry-red gelatin shading
        float ndl = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);
        vec3 col = mix(vec3(0.84, 0.03, 0.14), vec3(0.98, 0.19, 0.32), ndl * 0.65 + thick * 0.35);

        // Warm peach-coral subsurface inner glow weighted away from the upper-left specular
        float oppBias = 0.65 + 0.35 * clamp(dot(normalize(N.xz + vec2(1e-4)), -l2), -1.0, 1.0);
        float centerWarmth = smoothstep(0.24, 0.86, thick) * uInnerGlow * oppBias;
        col = mix(col, vec3(1.00, 0.54, 0.32), clamp(centerWarmth * 0.56, 0.0, 0.85));
        col = mix(col, vec3(1.00, 0.86, 0.58), clamp(smoothstep(0.62, 0.96, thick) * uInnerGlow * oppBias * 0.36, 0.0, 0.65));

        // Crisp upper-left stepped candy-pink specular halo & pure white pill
        float sp = dot(N, L);
        float pinkT = mix(0.925, 0.775, clamp(uGlossSize, 0.0, 1.0));
        float pillT = mix(0.974, 0.875, clamp(uGlossSize, 0.0, 1.0));
        float pinkZone = smoothstep(pinkT - 0.025, pinkT + 0.022, sp) * smoothstep(0.04, 0.20, thick);
        float whitePill = smoothstep(pillT - 0.014, pillT + 0.014, sp) * smoothstep(0.03, 0.14, thick);

        float glossBoost = clamp(uGloss, 0.0, 1.5);
        col = mix(col, vec3(1.00, 0.56, 0.72), clamp(pinkZone * 0.82 * glossBoost, 0.0, 0.95));
        col = mix(col, vec3(1.00, 0.99, 0.99), clamp(whitePill * glossBoost, 0.0, 1.0));

        // Subtle dark-cherry rim on the front/bottom thickness wall
        float edgeRim = (1.0 - smoothstep(0.0, 0.26, thick)) * uLipRim;
        col = mix(col, vec3(0.70, 0.022, 0.070), clamp(edgeRim * 0.65, 0.0, 0.85));

        vec3 wallCol = mix(vec3(0.84, 0.04, 0.14), vec3(0.66, 0.02, 0.065), clamp(uLipRim, 0.0, 1.0));
        vec3 finalCol = mix(wallCol, col, cov);

        vec4 outCol = vec4(finalCol, allCov);
        gl_FragColor = mix(shadowCol, outCol, allCov);
      }
    `,
  });
  const splatFloorMesh = new THREE.Mesh(splatFloorGeo, splatFloorMat);
  splatFloorMesh.name = 'LiquidSplatFloor';
  splatFloorMesh.position.set(0, 0.002, 0);
  splatFloorMesh.renderOrder = -1;
  splatFloorMesh.frustumCulled = false;
  labGroup.add(splatFloorMesh);

  /* ---------------- Airborne Screen-Space Metaball Liquid Spray & Shock Ring ---------------- */
  let airRT = new THREE.WebGLRenderTarget(512, 512, {
    type: canHalfFloat ? THREE.HalfFloatType : THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    depthBuffer: false,
    stencilBuffer: false,
  });

  const airStampScene = new THREE.Scene();
  const airStampCam = new THREE.OrthographicCamera(-1, 1, 1, -1, -1, 1);
  const AIR_STAMP_POOL = 192;
  const airStampMeshes = [];
  for (let i = 0; i < AIR_STAMP_POOL; i++) {
    const m = new THREE.Mesh(
      stampGeo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        uniforms: {
          uWeight: { value: 1.0 },
          uAccumScale: { value: accumScale },
        },
        vertexShader: /* glsl */`
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uWeight;
          uniform float uAccumScale;
          varying vec2 vP;
          void main() {
            float d = dot(vP, vP);
            if (d >= 1.0) discard;
            float k = 1.0 - d;
            float w = k * k * k * uWeight * uAccumScale;
            gl_FragColor = vec4(w, w * 0.25, 0.0, w);
          }
        `,
      }),
    );
    m.visible = false;
    airStampScene.add(m);
    airStampMeshes.push(m);
  }

  const airOverlayGeo = new THREE.PlaneGeometry(2, 2);
  const airOverlayMat = new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      uAirTex: { value: airRT.texture },
      uTexel: { value: new THREE.Vector2(1 / 512, 1 / 512) },
      uAccumScale: { value: accumScale },
      uLipRim: { value: params.lipRim },
      uGloss: { value: params.glossStrength },
      uGlossSize: { value: params.glossSize },
      uLightAngle: { value: (params.lightAngle * Math.PI) / 180 },
      uLightElev: { value: (params.lightElev * Math.PI) / 180 },
      uInnerGlow: { value: params.innerGlow },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = position.xy * 0.5 + 0.5;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform sampler2D uAirTex;
      uniform vec2 uTexel;
      uniform float uAccumScale;
      uniform float uLipRim;
      uniform float uGloss;
      uniform float uGlossSize;
      uniform float uLightAngle;
      uniform float uLightElev;
      uniform float uInnerGlow;
      varying vec2 vUv;

      float rawA(vec2 uv) {
        return texture2D(uAirTex, clamp(uv, 0.0, 1.0)).a / max(0.01, uAccumScale);
      }

      float SA(vec2 uv) {
        return 1.0 - exp(-rawA(uv) * 1.45);
      }

      void main() {
        float h = rawA(vUv);
        float T = 0.28;
        float topCov = smoothstep(T - 0.028, T + 0.028, h);
        vec2 lo = vec2(0.0, uTexel.y * 2.8 * (0.4 + 0.6 * uLipRim));
        float hLip = rawA(vUv + lo);
        float lipCov = smoothstep(T - 0.028, T + 0.028, hLip);
        float allCov = max(topCov, lipCov);
        if (allCov < 0.004) discard;

        vec2 tx = uTexel * 2.0;
        float tl = SA(vUv + vec2(-tx.x,  tx.y)), tc = SA(vUv + vec2(0.0,  tx.y)), tr = SA(vUv + vec2( tx.x,  tx.y));
        float ml = SA(vUv + vec2(-tx.x,  0.0 )),                                   mr = SA(vUv + vec2( tx.x,  0.0 ));
        float bl = SA(vUv + vec2(-tx.x, -tx.y)), bc = SA(vUv + vec2(0.0, -tx.y)), br = SA(vUv + vec2( tx.x, -tx.y));
        float hx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.25;
        float hy = ((tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br)) * 0.25;
        vec3 N = normalize(vec3(-hx * 2.9, -hy * 2.9, 1.0));

        vec2 l2 = vec2(cos(uLightAngle), sin(uLightAngle));
        vec3 L = normalize(vec3(cos(uLightElev) * l2.x, cos(uLightElev) * l2.y, sin(uLightElev)));
        float fres = 1.0 - clamp(N.z, 0.0, 1.0);
        float thick = clamp((h - T) * 0.88, 0.0, 1.0);
        float ndl = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);

        vec3 col = mix(vec3(0.84, 0.03, 0.14), vec3(0.98, 0.19, 0.32), ndl * 0.68 + thick * 0.32);
        col = mix(col, vec3(1.00, 0.54, 0.32), clamp(smoothstep(0.28, 0.88, thick) * uInnerGlow * 0.42, 0.0, 0.65));

        float sp = dot(N, L);
        float pinkT = mix(0.915, 0.765, clamp(uGlossSize, 0.0, 1.0));
        float pillT = mix(0.970, 0.870, clamp(uGlossSize, 0.0, 1.0));
        float pinkZone = smoothstep(pinkT - 0.025, pinkT + 0.022, sp) * smoothstep(0.04, 0.20, thick);
        float whitePill = smoothstep(pillT - 0.014, pillT + 0.014, sp) * smoothstep(0.03, 0.14, thick);
        float g = clamp(uGloss, 0.0, 1.5);
        col = mix(col, vec3(1.00, 0.56, 0.72), clamp(pinkZone * 0.82 * g, 0.0, 0.95));
        col = mix(col, vec3(1.00, 0.99, 0.99), clamp(whitePill * g, 0.0, 1.0));

        float thinRim = smoothstep(0.68, 0.88, fres) * smoothstep(-0.15, 0.45, N.y) * uLipRim;
        col = mix(col, vec3(0.70, 0.022, 0.070), clamp(thinRim * 0.60, 0.0, 0.80));

        vec3 wallCol = mix(vec3(0.84, 0.04, 0.14), vec3(0.66, 0.02, 0.065), clamp(uLipRim, 0.0, 1.0));
        vec3 finalCol = mix(wallCol, col, topCov);
        gl_FragColor = vec4(finalCol, allCov);
      }
    `,
  });
  const airOverlayMesh = new THREE.Mesh(airOverlayGeo, airOverlayMat);
  airOverlayMesh.name = 'AirMetaballOverlay';
  airOverlayMesh.renderOrder = 10;
  airOverlayMesh.frustumCulled = false;
  airOverlayMesh.visible = false;
  labGroup.add(airOverlayMesh);

  /* ---------------- Rapier3D Debris Chunks ---------------- */
  const dropGeo = new THREE.SphereGeometry(1, 16, 12);
  const chunkMat = new THREE.ShaderMaterial({
    uniforms: {
      uLightAngle: { value: (params.lightAngle * Math.PI) / 180 },
      uLightElev: { value: (params.lightElev * Math.PI) / 180 },
      uGloss: { value: params.glossStrength },
      uGlossSize: { value: params.glossSize },
    },
    vertexShader: /* glsl */`
      varying vec3 vVN;
      void main() {
        vVN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightAngle;
      uniform float uLightElev;
      uniform float uGloss;
      uniform float uGlossSize;
      varying vec3 vVN;
      void main() {
        vec3 N = normalize(vVN);
        float fres = 1.0 - clamp(N.z, 0.0, 1.0);
        vec2 l2 = vec2(cos(uLightAngle), sin(uLightAngle));
        vec3 L = normalize(vec3(cos(uLightElev) * l2.x, cos(uLightElev) * l2.y, sin(uLightElev)));
        float sp = dot(N, L);
        float ndl = clamp(sp * 0.55 + 0.45, 0.0, 1.0);

        vec3 c = mix(vec3(0.84, 0.03, 0.14), vec3(0.98, 0.19, 0.32), ndl * 0.72 + (1.0 - fres) * 0.28);
        c = mix(c, vec3(0.70, 0.02, 0.07), smoothstep(0.62, 0.94, fres) * 0.72);

        float pinkT = mix(0.91, 0.76, clamp(uGlossSize, 0.0, 1.0));
        float pillT = mix(0.968, 0.87, clamp(uGlossSize, 0.0, 1.0));
        float pinkZone = smoothstep(pinkT - 0.03, pinkT + 0.02, sp);
        float whitePill = smoothstep(pillT - 0.015, pillT + 0.015, sp);
        float g = clamp(uGloss, 0.0, 1.5);

        c = mix(c, vec3(1.00, 0.56, 0.72), clamp(pinkZone * 0.80 * g, 0.0, 0.95));
        c = mix(c, vec3(1.00, 0.99, 0.99), clamp(whitePill * g, 0.0, 1.0));
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });

  const airDrops = [];
  const debrisChunks = [];
  let activeBurst = null; // { origin: THREE.Vector3, dir: THREE.Vector3, seed: number, isPreview: boolean }
  let activeBloom = null; // { t: number, dur: number, origin: THREE.Vector3, centerStamps: Array, microSpecks: Array, landedStamps: Array }

  /* ---------------- Rapier3D World (Detached Cup + Explosion Chunks) ---------------- */
  const world = new RAPIER.World({ x: 0, y: -18.5, z: 0 });
  world.createCollider(
    RAPIER.ColliderDesc.cuboid(18, 0.05, 18).setTranslation(0, -0.05, 0).setRestitution(0.36).setFriction(0.55),
  );
  const backWallCollider = world.createCollider(
    RAPIER.ColliderDesc.cuboid(12, 4.2, 0.1).setTranslation(0, 2.1, WALL_Z - 0.08).setRestitution(0.45).setFriction(0.35),
  );
  backWallCollider.setEnabled(params.backWall);

  const labState = {
    cupBody: null,
    cupDetached: false,
    popTimer: -1,
    popHit: null,
    ruptureTimer: -1,
    ruptureHit: null,
    ruptureSeed: 0,
    ruptureSprayFired: false,
    ruptureStill: false,
    ruptureStillT: 0.48,
    ruptureShowSpray: false,
    popped: false,
    propsActive: false,
  };
  jelly.setRuptureParams(params);

  const getBaseSwell = () => (params.swellMs > 0 ? 1.15 : 0);
  const getShellScale = () => 1 + getBaseSwell() * 0.38;

  function cleanupDebrisAndDroplets() {
    for (const c of debrisChunks) {
      if (c.body) world.removeRigidBody(c.body);
      labGroup.remove(c.mesh);
    }
    debrisChunks.length = 0;
    airDrops.length = 0;
    airOverlayMesh.visible = false;
    activeBloom = null;
  }

  function cleanupRapierProps() {
    if (labState.cupBody) {
      world.removeRigidBody(labState.cupBody);
      labState.cupBody = null;
    }
    labState.cupDetached = false;
    cleanupDebrisAndDroplets();
    labState.propsActive = false;
  }

  function clearSplats() {
    clearSplatBufferOnly();
    activeBurst = null;
    cleanupDebrisAndDroplets();
    labState.propsActive = !!labState.cupBody;
  }

  function rebuildActiveBurstInPlace() {
    if (!activeBurst) return false;
    clearSplatBufferOnly();
    cleanupDebrisAndDroplets();
    labState.propsActive = !!labState.cupBody;

    const layout = computeBurstLayout(activeBurst.origin, activeBurst.dir, activeBurst.seed, params);
    for (const st of layout.centerStamps) {
      queueStamp(st.x, st.z, st.rx, st.rz, st.angle, st.weight);
    }
    for (const d of layout.dropletDefs) {
      queueStamp(d.landX, d.landZ, d.rx, d.rz, d.angle, d.weight);
    }
    for (const st of layout.microSpeckStamps) {
      queueStamp(st.x, st.z, st.rx, st.rz, st.angle, st.weight);
    }

    // Place settled 3D jelly chunks directly so chunkCount & chunkSize modulate live
    for (const c of layout.chunkDefs) {
      const chunkMesh = new THREE.Mesh(dropGeo, chunkMat);
      chunkMesh.scale.set(c.sz, c.sz * 0.72, c.sz * 1.12);
      chunkMesh.position.set(c.landX, c.sz * 0.68, c.landZ);
      chunkMesh.rotation.set(c.rotEuler[0] * 0.25, c.rotEuler[1], c.rotEuler[2] * 0.25);
      labGroup.add(chunkMesh);
      debrisChunks.push({ mesh: chunkMesh, body: null, sz: c.sz, splatted: true });
    }

    flushStamps();
    return true;
  }

  function detachCupWithImpulse(impulseVec) {
    if (labState.cupDetached || !params.cupDetach || !jelly.cupGroup.visible) return;
    labState.cupDetached = true;

    jelly.cupGroup.updateWorldMatrix(true, false);
    const wp = new THREE.Vector3();
    const wq = new THREE.Quaternion();
    jelly.cupGroup.getWorldPosition(wp);
    jelly.cupGroup.getWorldQuaternion(wq);
    labGroup.attach(jelly.cupGroup);
    jelly.cupGroup.position.copy(wp);
    jelly.cupGroup.quaternion.copy(wq);

    const desc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(wp.x, Math.max(0.18, wp.y), wp.z)
      .setRotation({ x: wq.x, y: wq.y, z: wq.z, w: wq.w })
      .setLinearDamping(0.25)
      .setAngularDamping(0.35)
      .setCcdEnabled(true);
    const cb = world.createRigidBody(desc);
    world.createCollider(
      RAPIER.ColliderDesc.cylinder(0.16, 0.13).setRestitution(0.45).setFriction(0.45),
      cb,
    );
    cb.setLinvel(
      {
        x: impulseVec.x * 0.55 + (Math.random() - 0.5) * 2.4,
        y: Math.max(2.8, impulseVec.y * 0.72 + 2.6),
        z: impulseVec.z * 0.55 + (Math.random() - 0.5) * 2.0,
      },
      true,
    );
    cb.setAngvel(
      { x: (Math.random() - 0.5) * 14, y: (Math.random() - 0.5) * 10, z: (Math.random() - 0.5) * 14 },
      true,
    );
    labState.cupBody = cb;
    labState.propsActive = true;
  }

  function shootAt(worldPoint, rayDir, opts = {}) {
    if (labState.popped || labState.ruptureStill) reset();

    const curPos = jelly.bodyMesh.geometry.attributes.position.array;
    const res = softBody.applyShot(worldPoint, rayDir, {
      ...opts,
      currentPositions: curPos,
    });
    softBody.skinToJelly(jelly);

    detachCupWithImpulse(res.launchVel);

    // 3rd shot triggers explosive gelatin burst (juice appears only on pop)
    if (res.craterCount >= 3) {
      triggerPop(worldPoint, rayDir);
    }
  }

  function triggerPop(hitPoint = new THREE.Vector3(0, 0.82, 0.7), dir = new THREE.Vector3(0, -0.2, -1), seedOverride = null) {
    if (labState.ruptureStill) reset();
    if (labState.popped || labState.popTimer >= 0 || labState.ruptureTimer >= 0) return;
    labState.ruptureSeed = seedOverride ?? (Math.floor(Math.random() * 90000) + 1000);
    const hit = { hitPoint: hitPoint.clone(), dir: dir.clone(), seed: labState.ruptureSeed };
    softBody.state.expr = 'startled';
    softBody.state.asleep = false;
    softBody.state.active = true;

    if (params.swellMs <= 0) {
      // Instant pop on hit: skip pre-swell and enter Voronoi seam-split breakup immediately
      labState.popTimer = -1;
      labState.popHit = null;
      labState.ruptureTimer = 0;
      labState.ruptureHit = hit;
      labState.ruptureSprayFired = false;
      jelly.setRupture(0.14, (labState.ruptureSeed % 1000) * 0.01);
      softBody.skinToJelly(jelly);
      if (params.ruptureHandOff <= 0) {
        labState.ruptureSprayFired = true;
        executeBurstExplosion(hit.hitPoint, hit.dir, labState.ruptureSeed, true);
      }
    } else {
      labState.popTimer = 0;
      labState.popHit = hit;
    }
  }

  function evalAirDropPosition(d, t, outVec) {
    const tt = Math.max(0, t);
    const bx = d.sx + d.vx * tt;
    const by = d.sy + d.vy * tt - 0.5 * 18.5 * tt * tt;
    const bz = d.sz + d.vz * tt;

    let pullAmt = 0;
    if (params.particleSuckMs > 1 && Math.abs(params.particleInwardPull) > 1e-4) {
      const suckSec = (params.particleSuckMs / 1000) * 1.6;
      const suckDur = Math.max(0.025, Math.min(d.tFlight * 0.92, suckSec));
      const uSuck = clamp01(tt / suckDur);
      const pullEnv = Math.sin(Math.PI * Math.pow(uSuck, 0.72));
      const gain = d.layoutDef ? 0.36 : 0.44;
      const minPull = d.layoutDef ? -0.55 : -0.60;
      const maxPull = d.layoutDef ? 0.92 : 0.96;
      pullAmt = Math.max(minPull, Math.min(maxPull, params.particleInwardPull * gain)) * pullEnv;
    }

    outVec.set(
      bx + (d.suckCenter.x - bx) * pullAmt,
      by + (d.suckCenter.y - by) * pullAmt,
      bz + (d.suckCenter.z - bz) * pullAmt,
    );
    if (params.backWall && outVec.z < WALL_Z + 0.04) {
      outVec.z = WALL_Z + 0.04;
    }
    return outVec;
  }

  const evalPrevTmp = new THREE.Vector3();
  const evalNextTmp = new THREE.Vector3();

  function updateAirDropKinematics(d, t) {
    d.age = t;
    evalAirDropPosition(d, t, d.pos);
    const t0 = Math.max(0, t - 0.008);
    const t1 = t + 0.008;
    evalAirDropPosition(d, t0, evalPrevTmp);
    evalAirDropPosition(d, t1, evalNextTmp);
    const invDt = 1 / Math.max(0.004, t1 - t0);
    d.vel.subVectors(evalNextTmp, evalPrevTmp).multiplyScalar(invDt);
  }

  function buildAirSprayDrops(center, dir, seed, p, shellScale) {
    const layout = computeBurstLayout(center, dir, seed, p);
    const sprayRand = mulberry32(seed + 4129);
    const suckCenter = new THREE.Vector3(
      center.x,
      Math.max(0.08, center.y * p.particleSuckHeight),
      center.z,
    );
    const drops = [];
    const g = 18.5;

    // 24 core splash gobs tearing from the active jelly silhouette
    const gobs = 24;
    for (let i = 0; i < gobs; i++) {
      const a = (i / gobs) * Math.PI * 2 + (sprayRand() - 0.5) * 0.40;
      const rShell = (0.42 + Math.sqrt(sprayRand()) * 0.53) * shellScale;
      const domeH = Math.sqrt(Math.max(0.04, 1 - Math.pow(rShell / (1.05 * shellScale), 2)));
      const sy = Math.max(0.20, (0.20 + domeH * 1.45 * (0.35 + 0.65 * sprayRand())) * shellScale);
      const sx = center.x + Math.cos(a) * rShell;
      const sz = center.z + Math.sin(a) * rShell;
      const sp = (0.9 + sprayRand() * 1.9) * shellScale;
      const vy = 1.6 + sprayRand() * 2.6;
      const vx = Math.cos(a) * sp;
      const vz = Math.sin(a) * sp;
      const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0.05, sy - 0.02))) / g;
      drops.push({
        sx,
        sy,
        sz,
        vx,
        vy,
        vz,
        age: 0,
        tFlight,
        suckCenter,
        pos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(vx, vy, vz),
        r: (0.14 + sprayRand() * 0.14) * shellScale,
        layoutDef: null,
      });
    }

    // Calibrated DEC-25 spray droplets spawning on the silhouette -> exact DEC-25 landings
    const maxSpawnR = 0.92 * shellScale;
    for (let i = 0; i < layout.dropletDefs.length; i++) {
      const d = layout.dropletDefs[i];
      const dx = d.landX - center.x;
      const dz = d.landZ - center.z;
      const radialDist = Math.hypot(dx, dz);
      const ux = radialDist > 1e-4 ? dx / radialDist : Math.cos(i * 2.399);
      const uz = radialDist > 1e-4 ? dz / radialDist : Math.sin(i * 2.399);
      const spawnR = radialDist >= 0.6
        ? Math.min(maxSpawnR, Math.max(0.38 * shellScale, radialDist * 0.68))
        : Math.max(0.18 * shellScale, radialDist * 0.68 + sprayRand() * 0.18 * shellScale);
      const domeFrac = Math.sqrt(Math.max(0.05, 1 - Math.min(0.92, (spawnR / (1.02 * shellScale)) ** 2)));
      const sy = Math.max(0.24, (0.28 + domeFrac * 1.32 * (0.45 + 0.55 * sprayRand())) * shellScale);
      const sx = center.x + ux * spawnR;
      const sz = center.z + uz * spawnR;

      const vy = d.vy * (0.75 + sprayRand() * 0.35);
      const tFlight = (vy + Math.sqrt(vy * vy + 2 * g * Math.max(0.05, sy - 0.02))) / g;
      const vx = (d.landX - sx) / tFlight;
      const vz = (d.landZ - sz) / tFlight;

      drops.push({
        sx,
        sy,
        sz,
        vx,
        vy,
        vz,
        age: 0,
        tFlight,
        suckCenter,
        pos: new THREE.Vector3(sx, sy, sz),
        vel: new THREE.Vector3(vx, vy, vz),
        r: Math.min(0.24, Math.max(0.07, d.r * 0.98)),
        layoutDef: d,
      });
    }

    return { layout, drops };
  }

  function populateRuptureStillParticles(t) {
    const u = Math.max(0, (t - 0.14) / 0.86);
    if (!labState.ruptureShowSpray || u < params.ruptureHandOff) {
      airDrops.length = 0;
      airOverlayMesh.visible = false;
      return;
    }
    const [cx, cy, cz] = softBody.computeCentroid([0, 0, 0]);
    const center = new THREE.Vector3(cx, cy, cz);
    const seed = labState.ruptureSeed || 4217;
    const { drops } = buildAirSprayDrops(center, new THREE.Vector3(0, -0.2, -1), seed, params, getShellScale());
    const sprayAge = Math.max(0.025, ((u - params.ruptureHandOff) * Math.max(30, params.ruptureMs)) / 1000);
    airDrops.length = 0;
    for (const d of drops) {
      updateAirDropKinematics(d, sprayAge);
      if (d.pos.y > 0.02 && d.age < d.tFlight) {
        airDrops.push(d);
      }
    }
  }

  function applyRuptureStillPose() {
    const t = clamp01(labState.ruptureStillT);
    const seed = labState.ruptureSeed || 4217;
    const rSeed = (seed % 1000) * 0.01;
    const u = Math.max(0, (t - 0.14) / 0.86);

    jelly.resetSoftBody();
    jelly.rig.visible = true;
    jelly.shadowMesh.visible = true;

    softBody.reset(seed);
    softBody.state.expr = 'startled';
    softBody.applySwell(getBaseSwell() + u * params.ruptureSwellBoost, 0);
    softBody.state.active = false;
    softBody.skinToJelly(jelly);
    jelly.setRupture(t, rSeed);
    populateRuptureStillParticles(t);
  }

  function setRuptureShowSpray(enabled) {
    labState.ruptureShowSpray = !!enabled;
    if (labState.ruptureStill) {
      applyRuptureStillPose();
    }
  }

  function enterRuptureStill(progress = 0.48, seedOverride = null) {
    cleanupRapierProps();
    clearSplatBufferOnly();
    activeBurst = null;
    labState.popTimer = -1;
    labState.popHit = null;
    labState.ruptureTimer = -1;
    labState.ruptureHit = null;
    labState.ruptureSprayFired = false;
    labState.popped = false;
    labState.ruptureStill = true;
    labState.ruptureStillT = clamp01(progress);
    labState.ruptureSeed = seedOverride ?? (labState.ruptureSeed || 4217);
    applyRuptureStillPose();
    return { seed: labState.ruptureSeed, progress: labState.ruptureStillT };
  }

  function setRuptureStillProgress(progress) {
    const t = clamp01(progress);
    if (!labState.ruptureStill) {
      return enterRuptureStill(t);
    }
    labState.ruptureStillT = t;
    applyRuptureStillPose();
    return { seed: labState.ruptureSeed, progress: labState.ruptureStillT };
  }

  function rerollRuptureSeed() {
    const newSeed = Math.floor(Math.random() * 90000) + 1000;
    const t = labState.ruptureStill ? labState.ruptureStillT : 0.48;
    return enterRuptureStill(t, newSeed);
  }

  const AIR_KR = 1 / Math.sqrt(1 - Math.cbrt(0.28));

  function executeBurstExplosion(hitPoint, dir, seedOverride = null, keepRigVisible = false) {
    const [cx, cy, cz] = softBody.computeCentroid([0, 0, 0]);
    const center = new THREE.Vector3(cx, cy, cz);
    const seed = seedOverride ?? (Math.floor(Math.random() * 90000) + 1000);

    detachCupWithImpulse(new THREE.Vector3(dir.x * 4, 5.2, dir.z * 4));
    if (!keepRigVisible) {
      jelly.rig.visible = false;
      jelly.shadowMesh.visible = false;
      jelly.setRupture(0);
      labState.popped = true;
      softBody.state.active = false;
      softBody.state.swell = 0;
    }

    activeBurst = {
      origin: center.clone(),
      dir: dir.clone(),
      seed,
      isPreview: false,
    };

    const { layout, drops } = buildAirSprayDrops(center, dir, seed, params, getShellScale());

    // Rapid 140ms blooming central puddle starting from the active jelly footprint
    clearSplatBufferOnly();
    activeBloom = {
      t: 0,
      dur: 0.14,
      origin: center.clone(),
      centerStamps: layout.centerStamps,
      microSpecks: layout.microSpeckStamps,
      landedStamps: [],
    };
    const initScale = 0.62;
    for (const st of layout.centerStamps) {
      queueStamp(
        center.x + (st.x - center.x) * initScale,
        center.z + (st.z - center.z) * initScale,
        st.rx * initScale,
        st.rz * initScale,
        st.angle,
        st.weight,
      );
    }

    for (const d of drops) {
      airDrops.push(d);
    }

    // Spawn Rapier3D dynamic glossy jelly chunks (when chunkCount > 0)
    for (const c of layout.chunkDefs) {
      const chunkMesh = new THREE.Mesh(dropGeo, chunkMat);
      chunkMesh.scale.set(c.sz, c.sz * 0.82, c.sz * 1.12);
      chunkMesh.position.copy(center);
      labGroup.add(chunkMesh);

      const cb = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(center.x + c.sx, Math.max(0.25, center.y + 0.1), center.z + c.szOff)
          .setLinearDamping(0.30)
          .setAngularDamping(0.40)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(c.sz * 0.85).setRestitution(0.42).setFriction(0.52),
        cb,
      );
      cb.setLinvel({ x: c.vx, y: c.vy, z: c.vz }, true);
      cb.setAngvel(c.angVel, true);
      debrisChunks.push({ mesh: chunkMesh, body: cb, sz: c.sz, splatted: false });
    }
    labState.propsActive = layout.chunkDefs.length > 0 || !!labState.cupBody;
  }

  function spawnPreviewSplat(seedOverride = null) {
    const seed = seedOverride ?? (activeBurst?.seed ?? (Math.floor(Math.random() * 90000) + 1000));
    cleanupRapierProps();
    labState.popTimer = -1;
    labState.popHit = null;
    labState.ruptureTimer = -1;
    labState.ruptureHit = null;
    labState.ruptureSprayFired = false;
    labState.ruptureStill = false;
    labState.popped = true;
    jelly.setRupture(0);
    jelly.rig.visible = false;
    jelly.shadowMesh.visible = false;

    activeBurst = {
      origin: new THREE.Vector3(0, 0.85, 0),
      dir: new THREE.Vector3(0, -0.2, -1),
      seed,
      isPreview: true,
    };
    rebuildActiveBurstInPlace();
    return seed;
  }

  function rerollSplatSeed() {
    const newSeed = Math.floor(Math.random() * 90000) + 1000;
    if (activeBurst) {
      activeBurst.seed = newSeed;
      activeBurst.isPreview = true;
      rebuildActiveBurstInPlace();
      return newSeed;
    }
    return spawnPreviewSplat(newSeed);
  }

  function replayPopWithSeed() {
    const seed = labState.ruptureSeed || activeBurst?.seed || (Math.floor(Math.random() * 90000) + 1000);
    clearSplatBufferOnly();
    reset();
    const [cx, cy, cz] = softBody.computeCentroid([0, 0, 0]);
    triggerPop(new THREE.Vector3(cx, cy, cz + 0.72), new THREE.Vector3(0, -0.2, -1), seed);
    return seed;
  }

  function triggerPresetShot(presetId) {
    if (labState.popped || !jelly.rig.visible) reset();
    const [cx, cy, cz] = softBody.computeCentroid([0, 0, 0]);

    switch (presetId) {
      case 'chest':
        shootAt(new THREE.Vector3(cx, cy + 0.08, cz + 0.84), new THREE.Vector3(0, -0.14, -1));
        break;
      case 'high':
        shootAt(new THREE.Vector3(cx, cy + 0.64, cz + 0.56), new THREE.Vector3(0, -0.26, -1), {
          powerMul: 1.06, liftMul: 1.15, spinMul: 1.50,
        });
        break;
      case 'low':
        shootAt(new THREE.Vector3(cx, cy - 0.50, cz + 0.78), new THREE.Vector3(0, 0.16, -1), {
          powerMul: 0.98, liftMul: 0.82, spinMul: 1.32,
        });
        break;
      case 'bankL':
        shootAt(new THREE.Vector3(cx - 0.72, cy + 0.04, cz + 0.58), new THREE.Vector3(0.42, -0.10, -0.90), {
          powerMul: 1.05, spinMul: 1.15,
        });
        break;
      case 'bankR':
        shootAt(new THREE.Vector3(cx + 0.72, cy + 0.04, cz + 0.58), new THREE.Vector3(-0.42, -0.10, -0.90), {
          powerMul: 1.05, spinMul: 1.15,
        });
        break;
      case 'pop':
        triggerPop(new THREE.Vector3(cx, cy, cz + 0.72), new THREE.Vector3(0, -0.2, -1));
        break;
    }
  }

  function reset() {
    cleanupRapierProps();
    activeBurst = null;
    labState.popTimer = -1;
    labState.popHit = null;
    labState.ruptureTimer = -1;
    labState.ruptureHit = null;
    labState.ruptureSprayFired = false;
    labState.ruptureStill = false;
    labState.popped = false;
    jelly.resetSoftBody();
    softBody.reset(Math.floor(Math.random() * 90000) + 1000);
    softBody.skinToJelly(jelly);
  }

  function step(dt) {
    if (labState.ruptureStill) return;
    const scaledDt = Math.min(0.035, Math.max(0, dt)) * params.timeScale;
    if (scaledDt <= 1e-6) return;

    const rSeed = (labState.ruptureSeed % 1000) * 0.01;

    // 1. Stage 1 — Pre-pop hydrostatic swelling + tension seams
    if (labState.popTimer >= 0) {
      labState.popTimer += scaledDt * 1000;
      const p = clamp01(labState.popTimer / Math.max(40, params.swellMs));
      softBody.applySwell(p * p * 1.15, p > 0.25 ? 2.6 * p : 0);
      if (p > 0.70) {
        jelly.setRupture(((p - 0.70) / 0.30) * 0.14, rSeed);
      }
      if (p >= 1) {
        labState.ruptureTimer = 0;
        labState.ruptureHit = labState.popHit;
        labState.ruptureSprayFired = false;
        labState.popTimer = -1;
        labState.popHit = null;
      }
    }

    // 2. Stage 2 — Voronoi seam-split deconstruction + overlapping metaball handoff
    if (labState.ruptureTimer >= 0) {
      labState.ruptureTimer += scaledDt * 1000;
      const u = clamp01(labState.ruptureTimer / Math.max(30, params.ruptureMs));
      softBody.applySwell(getBaseSwell() + u * params.ruptureSwellBoost, 1.2 * (1 - u));
      jelly.setRupture(0.14 + u * 0.86, rSeed);

      if (u >= params.ruptureHandOff && !labState.ruptureSprayFired) {
        labState.ruptureSprayFired = true;
        const hit = labState.ruptureHit;
        executeBurstExplosion(hit.hitPoint, hit.dir, labState.ruptureSeed, true);
      }
      if (u >= 1) {
        labState.ruptureTimer = -1;
        labState.ruptureHit = null;
        labState.popped = true;
        jelly.rig.visible = false;
        jelly.shadowMesh.visible = false;
        jelly.setRupture(0);
        softBody.state.active = false;
        softBody.state.swell = 0;
      }
    }

    // 3. Step volumetric gelatin soft-body solver (no bleeding on bounce/wall impacts)
    if (!labState.popped && (softBody.state.active || softBody.state.swell > 0.001)) {
      softBody.step(scaledDt);
      softBody.skinToJelly(jelly);
    }

    // 3. Step Rapier3D physics for detached cup & explosion chunks
    if (labState.propsActive && (labState.cupBody || debrisChunks.length > 0)) {
      world.timestep = scaledDt;
      world.step();

      let anyMoving = false;
      if (labState.cupBody) {
        const cp = labState.cupBody.translation();
        const cr = labState.cupBody.rotation();
        const lv = labState.cupBody.linvel();
        jelly.cupGroup.position.set(cp.x, cp.y, cp.z);
        jelly.cupGroup.quaternion.set(cr.x, cr.y, cr.z, cr.w);
        if (lv.x * lv.x + lv.y * lv.y + lv.z * lv.z > 0.012 || cp.y > 0.24) anyMoving = true;
      }

      for (const c of debrisChunks) {
        if (!c.body) continue;
        const cp = c.body.translation();
        const cr = c.body.rotation();
        const lv = c.body.linvel();
        c.mesh.position.set(cp.x, cp.y, cp.z);
        c.mesh.quaternion.set(cr.x, cr.y, cr.z, cr.w);
        if (!c.splatted && cp.y <= c.sz * 1.15 && lv.y < -0.5) {
          c.splatted = true;
          queueStamp(cp.x, cp.z, c.sz * 2.1, c.sz * 1.8, Math.random() * 6.28, 0.46);
        }
        if (lv.x * lv.x + lv.y * lv.y + lv.z * lv.z > 0.015 || cp.y > c.sz * 1.4) anyMoving = true;
      }

      if (!anyMoving) {
        labState.propsActive = false;
      }
    }

    // 4. Advance central puddle bloom (140ms)
    if (activeBloom) {
      activeBloom.t += scaledDt;
      const u = clamp01(activeBloom.t / activeBloom.dur);
      const s = 0.62 + 0.38 * (1 - Math.pow(1 - u, 2.5));
      clearSplatBufferOnly();
      const ox = activeBloom.origin.x;
      const oz = activeBloom.origin.z;
      for (const st of activeBloom.centerStamps) {
        queueStamp(
          ox + (st.x - ox) * s,
          oz + (st.z - oz) * s,
          st.rx * s,
          st.rz * s,
          st.angle,
          st.weight,
        );
      }
      for (const st of activeBloom.landedStamps) {
        queueStamp(st.x, st.z, st.rx, st.rz, st.angle, st.weight);
      }
      if (u >= 1) {
        for (const st of activeBloom.microSpecks) {
          queueStamp(st.x, st.z, st.rx, st.rz, st.angle, st.weight);
        }
        activeBloom = null;
      }
    }

    // 5. Step airborne metaball spray (with inward suction) -> stamp dialed-in DEC-25 droplets on landing
    for (let i = airDrops.length - 1; i >= 0; i--) {
      const d = airDrops[i];
      updateAirDropKinematics(d, d.age + scaledDt);
      if (d.pos.y <= 0.02 || d.age >= d.tFlight) {
        if (d.layoutDef) {
          const ld = d.layoutDef;
          if (activeBloom) {
            activeBloom.landedStamps.push({ x: ld.landX, z: ld.landZ, rx: ld.rx, rz: ld.rz, angle: ld.angle, weight: ld.weight });
          } else {
            queueStamp(ld.landX, ld.landZ, ld.rx, ld.rz, ld.angle, ld.weight);
          }
        }
        airDrops.splice(i, 1);
      }
    }

    flushStamps();
  }

  const camRightTmp = new THREE.Vector3();
  const camUpTmp = new THREE.Vector3();
  const camFwdTmp = new THREE.Vector3();
  const proj0Tmp = new THREE.Vector3();
  const proj1Tmp = new THREE.Vector3();
  const diffTmp = new THREE.Vector3();
  const sizeTmp = new THREE.Vector2();

  function renderAirMetaballs(camera) {
    if (!airDrops.length || !labGroup.visible || !camera) {
      airOverlayMesh.visible = false;
      return;
    }

    renderer.getDrawingBufferSize(sizeTmp);
    const targetW = Math.max(256, Math.min(1024, Math.round(sizeTmp.x * 0.75)));
    const targetH = Math.max(256, Math.min(1024, Math.round(sizeTmp.y * 0.75)));
    if (airRT.width !== targetW || airRT.height !== targetH) {
      airRT.setSize(targetW, targetH);
    }
    airOverlayMat.uniforms.uTexel.value.set(1 / targetW, 1 / targetH);

    const aspect = Math.max(0.2, targetW / targetH);
    airStampCam.left = -aspect;
    airStampCam.right = aspect;
    airStampCam.top = 1;
    airStampCam.bottom = -1;
    airStampCam.updateProjectionMatrix();

    camera.getWorldDirection(camFwdTmp);
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad((camera.fov || 34) * 0.5));

    const airStamps = [];
    for (const d of airDrops) {
      diffTmp.copy(d.pos).sub(camera.position);
      const depth = diffTmp.dot(camFwdTmp);
      if (depth <= 0.15) continue;

      const halfH = depth * tanHalfFov;
      const rScreen = (d.r * AIR_KR) / Math.max(0.05, halfH);

      proj0Tmp.copy(d.pos).project(camera);
      proj1Tmp.copy(d.pos).addScaledVector(d.vel, 0.04).project(camera);
      const dx = (proj1Tmp.x - proj0Tmp.x) * aspect;
      const dy = proj1Tmp.y - proj0Tmp.y;
      const sp = Math.hypot(dx, dy);
      const ang = sp > 1e-5 ? Math.atan2(dy, dx) : 0;
      const el = 1.0 + Math.min(0.85, sp * 2.8);

      airStamps.push({
        x: proj0Tmp.x * aspect,
        y: proj0Tmp.y,
        rx: rScreen * el,
        rz: rScreen / Math.sqrt(el),
        angle: ang,
        weight: 1.0,
      });
    }

    if (!airStamps.length) {
      airOverlayMesh.visible = false;
      return;
    }

    const prevTarget = renderer.getRenderTarget();
    const prevAutoClear = renderer.autoClear;
    const prevScissor = renderer.getScissorTest();
    renderer.getViewport(savedViewport);
    renderer.getClearColor(savedClearColor);
    const prevClearAlpha = renderer.getClearAlpha();

    renderer.setScissorTest(false);
    renderer.setRenderTarget(airRT);
    renderer.setViewport(0, 0, targetW, targetH);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.autoClear = false;

    for (let off = 0; off < airStamps.length; off += AIR_STAMP_POOL) {
      const end = Math.min(airStamps.length, off + AIR_STAMP_POOL);
      for (let i = 0; i < AIR_STAMP_POOL; i++) {
        const m = airStampMeshes[i];
        const idx = off + i;
        if (idx < end) {
          const s = airStamps[idx];
          m.position.set(s.x, s.y, 0);
          m.scale.set(s.rx, s.rz, 1);
          m.rotation.z = s.angle;
          m.material.uniforms.uWeight.value = s.weight;
          m.visible = true;
        } else {
          m.visible = false;
        }
      }
      renderer.render(airStampScene, airStampCam);
    }

    renderer.setRenderTarget(prevTarget);
    renderer.setViewport(savedViewport);
    renderer.setScissorTest(prevScissor);
    renderer.setClearColor(savedClearColor, prevClearAlpha);
    renderer.autoClear = prevAutoClear;
    airOverlayMesh.visible = true;
  }

  function updateCamera(camera, lightLock = true) {
    renderAirMetaballs(camera);

    if (!lightLock || !camera) {
      splatFloorMat.uniforms.uScreenRightUV.value.set(1, 0);
      splatFloorMat.uniforms.uScreenUpUV.value.set(0, 1);
      return;
    }

    camera.updateMatrixWorld();
    camRightTmp.setFromMatrixColumn(camera.matrixWorld, 0);
    camUpTmp.setFromMatrixColumn(camera.matrixWorld, 1);
    camera.getWorldDirection(camFwdTmp);

    let rx = camRightTmp.x;
    let rz = camRightTmp.z;
    const rLen = Math.hypot(rx, rz);
    if (rLen > 1e-4) {
      rx /= rLen;
      rz /= rLen;
    } else {
      rx = 1;
      rz = 0;
    }

    // Combined screen-up + forward XZ stays well-defined from 0° horizon to 90° top-down
    let ux = camFwdTmp.x + camUpTmp.x;
    let uz = camFwdTmp.z + camUpTmp.z;
    const uLen = Math.hypot(ux, uz);
    if (uLen > 1e-4) {
      ux /= uLen;
      uz /= uLen;
    } else {
      ux = 0;
      uz = -1;
    }

    // splatFloorGeo UV maps +X -> +u and -Z -> +v
    splatFloorMat.uniforms.uScreenRightUV.value.set(rx, -rz);
    splatFloorMat.uniforms.uScreenUpUV.value.set(ux, -uz);
  }

  function syncParams(patch = {}) {
    Object.assign(params, patch);
    softBody.syncParams(patch);
    backWallCollider.setEnabled(!!params.backWall);
    wallMesh.visible = !!params.backWall;

    const u = splatFloorMat.uniforms;
    u.uThickness.value = params.splatThickness;
    u.uThreshold.value = params.splatMerge;
    u.uLipRim.value = params.lipRim;
    u.uGloss.value = params.glossStrength;
    u.uGlossSize.value = params.glossSize;
    u.uLightAngle.value = (params.lightAngle * Math.PI) / 180;
    u.uLightElev.value = (params.lightElev * Math.PI) / 180;
    u.uInnerGlow.value = params.innerGlow;
    u.uShadowOpacity.value = params.shadowOpacity;

    chunkMat.uniforms.uLightAngle.value = u.uLightAngle.value;
    chunkMat.uniforms.uLightElev.value = u.uLightElev.value;
    chunkMat.uniforms.uGloss.value = params.glossStrength;
    chunkMat.uniforms.uGlossSize.value = params.glossSize;

    const au = airOverlayMat.uniforms;
    au.uLipRim.value = params.lipRim;
    au.uGloss.value = params.glossStrength;
    au.uGlossSize.value = params.glossSize;
    au.uLightAngle.value = u.uLightAngle.value;
    au.uLightElev.value = u.uLightElev.value;
    au.uInnerGlow.value = params.innerGlow;

    const layoutChanged = Object.keys(patch).some(k => LAYOUT_PARAM_KEYS.has(k));
    jelly.setRuptureParams(patch);
    if (labState.ruptureStill && (
      Object.keys(patch).some(k => RUPTURE_PARAM_KEYS.has(k)) ||
      'swellMs' in patch ||
      (labState.ruptureShowSpray && layoutChanged)
    )) {
      applyRuptureStillPose();
    }

    if (layoutChanged && activeBurst && (activeBurst.isPreview || airDrops.length === 0)) {
      rebuildActiveBurstInPlace();
    }
  }

  function setEnabled(enabled) {
    labGroup.visible = !!enabled;
  }

  function isActive() {
    if (labState.ruptureStill) return false;
    return !!(
      softBody.state.active ||
      softBody.state.swell > 0.001 ||
      labState.popTimer >= 0 ||
      labState.ruptureTimer >= 0 ||
      labState.propsActive ||
      activeBloom !== null ||
      airDrops.length > 0 ||
      pendingStamps.length > 0
    );
  }

  function dispose() {
    cleanupRapierProps();
    splatRT.dispose();
    airRT.dispose();
    stampGeo.dispose();
    stampMeshes.forEach(m => m.material.dispose());
    airStampMeshes.forEach(m => m.material.dispose());
    airOverlayGeo.dispose();
    airOverlayMat.dispose();
    splatFloorGeo.dispose();
    splatFloorMat.dispose();
    wallGeo.dispose();
    wallMat.dispose();
    dropGeo.dispose();
    chunkMat.dispose();
    world.free();
  }

  return {
    params,
    softBody,
    labGroup,
    setEnabled,
    syncParams,
    updateCamera,
    shootAt,
    triggerPresetShot,
    triggerPop,
    spawnPreviewSplat,
    rerollSplatSeed,
    replayPopWithSeed,
    enterRuptureStill,
    setRuptureStillProgress,
    setRuptureShowSpray,
    rerollRuptureSeed,
    getActiveSeed: () => activeBurst?.seed ?? null,
    getRuptureSeed: () => labState.ruptureSeed || null,
    reset,
    clearSplats,
    step,
    isActive,
    exportParamsJSON: () => JSON.stringify(params, null, 2),
    dispose,
  };
}
