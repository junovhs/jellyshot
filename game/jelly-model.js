// Faithful, rotatable, animation-ready 3D model of the glossy red jelly character.
// Built from pure C∞ smooth procedural primitives (analytical-normal LatheGeometry body,
// parametric sloped-top teardrop arms, rounded eyes, and lathe-turned cup/lid/straw)
// with stepped-band stylized gelatin shaders and GLB export support.
import * as THREE from 'three';
import { resolveFaceSpec } from './jelly-faces.js';

// Direct mapping from the 688x536 CSS reference artboard:
// X = (cssX - 340) / 272, Y = (494 - cssY) / 272, resting on Y = 0, facing +Z.
export const CSS_REF_BOUNDS = {
  width: 688,
  height: 536,
  cx: 340,
  yb: 494,
  scale: 272,
};

export const CAMERA_PRESETS = {
  front:  { label: 'Front (Ref)', pos: [0.00, 0.92, 6.20], target: [0.00, 0.88, 0.00], fov: 26 },
  '34l':  { label: '3/4 L',       pos: [-3.30, 1.45, 5.10], target: [0.00, 0.88, 0.00], fov: 26 },
  '34r':  { label: '3/4 R',       pos: [3.30, 1.45, 5.10], target: [0.00, 0.88, 0.00], fov: 26 },
  sidel:  { label: 'Side L',      pos: [-6.10, 0.98, 0.00], target: [0.00, 0.88, 0.00], fov: 26 },
  sider:  { label: 'Side R',      pos: [6.10, 0.98, 0.00], target: [0.00, 0.88, 0.00], fov: 26 },
  back:   { label: 'Back',        pos: [0.00, 1.05, -6.20], target: [0.00, 0.88, 0.00], fov: 26 },
  top:    { label: 'Top',         pos: [0.00, 6.40, 0.85], target: [0.00, 0.82, 0.00], fov: 26 },
  game18: { label: '18° Game',    pos: [0.00, 2.79, 5.89], target: [0.00, 0.88, 0.00], fov: 26 },
};

/* ---------------- Smooth Analytical-Normal Body Lathe ---------------- */
// Graceful rounded pear-dome matching CSS .body-outline (wider lower hips, smooth narrowing upper dome)
const BODY_PROFILE = [
  [0.000, 0.000],
  [0.460, 0.004],
  [0.675, 0.058],
  [0.835, 0.175],
  [0.945, 0.360],
  [0.992, 0.575],
  [0.990, 0.785],
  [0.942, 0.990],
  [0.855, 1.185],
  [0.735, 1.365],
  [0.585, 1.520],
  [0.420, 1.635],
  [0.245, 1.712],
  [0.110, 1.742],
  [0.000, 1.750],
];

const BODY_RZ = 0.92;

function createBodySurfaceSampler() {
  const curve = new THREE.CatmullRomCurve3(
    BODY_PROFILE.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  const N = 256;
  const pts = curve.getPoints(N);
  pts[0].set(0, 0, 0);
  pts[pts.length - 1].set(0, 1.75, 0);

  return function sampleBodyFront(x, y, surfaceOffset = 0.016) {
    const cy = Math.max(0.002, Math.min(1.748, y));
    // Find surrounding samples by y (profile y increases monotonically)
    let lo = 0;
    let hi = pts.length - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (pts[mid].y <= cy) lo = mid;
      else hi = mid;
    }
    const p0 = pts[lo];
    const p1 = pts[hi];
    const dy = p1.y - p0.y || 1e-5;
    const t = Math.max(0, Math.min(1, (cy - p0.y) / dy));
    const r = Math.max(0.01, p0.x + (p1.x - p0.x) * t);

    const prev = pts[Math.max(0, lo - 1)];
    const next = pts[Math.min(pts.length - 1, hi + 1)];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const tlen = Math.hypot(tx, ty) || 1;
    const nr2 = ty / tlen;
    const ny2 = -tx / tlen;

    const clampedX = Math.max(-r * 0.94, Math.min(r * 0.94, x));
    const cp = clampedX / r;
    const sp = Math.sqrt(Math.max(0.0001, 1 - cp * cp));
    const z = r * sp * BODY_RZ;

    const nx = nr2 * cp;
    const ny = ny2;
    const nz = (nr2 / BODY_RZ) * sp;
    const nl = Math.hypot(nx, ny, nz) || 1;
    const normal = new THREE.Vector3(nx / nl, ny / nl, nz / nl);
    const pos = new THREE.Vector3(clampedX, cy, z).addScaledVector(normal, surfaceOffset);
    return { pos, normal };
  };
}

export function buildJellyGeometry() {
  const curve = new THREE.CatmullRomCurve3(
    BODY_PROFILE.map(([x, y]) => new THREE.Vector3(x, y, 0)),
    false,
    'centripetal',
  );
  const segsY = 64;
  const segsR = 96;
  const pts = curve.getPoints(segsY);
  pts[0].set(0, 0, 0);
  pts[pts.length - 1].set(0, 1.75, 0);

  // Analytical 2D outward normals (nr, ny) along the profile curve
  const profN = pts.map((p, i) => {
    if (i === 0) return [0, -1];
    if (i === pts.length - 1) return [0, 1];
    const prev = pts[i - 1];
    const next = pts[i + 1];
    const tx = next.x - prev.x;
    const ty = next.y - prev.y;
    const len = Math.hypot(tx, ty) || 1;
    // Outward normal for bottom-to-top profile on +X side is (ty, -tx)
    return [ty / len, -tx / len];
  });

  const pos = [];
  const nor = [];
  const idx = [];

  for (let iy = 0; iy <= segsY; iy++) {
    const r = Math.max(0, pts[iy].x);
    const y = pts[iy].y;
    const [nr2, ny2] = profN[iy];

    for (let ir = 0; ir <= segsR; ir++) {
      const phi = (ir / segsR) * Math.PI * 2;
      const cp = Math.cos(phi);
      const sp = Math.sin(phi);

      const x = r * cp;
      const z = r * sp * BODY_RZ;
      pos.push(x, y, z);

      // Exact analytical normal on the oblate ellipsoid of revolution (zero seam or pole artifacts)
      const nx = nr2 * cp;
      const ny = ny2;
      const nz = (nr2 / BODY_RZ) * sp;
      const nl = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / nl, ny / nl, nz / nl);
    }
  }

  const rowStride = segsR + 1;
  for (let iy = 0; iy < segsY; iy++) {
    for (let ir = 0; ir < segsR; ir++) {
      const a = iy * rowStride + ir;
      const b = a + 1;
      const c = (iy + 1) * rowStride + ir;
      const d = c + 1;
      // Outward CCW winding matching analytical outward normals
      idx.push(a, d, b, a, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  const posArr = new Float32Array(pos);
  const norArr = new Float32Array(nor);
  const craterArr = new Float32Array(posArr.length / 3);
  geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(norArr, 3));
  geo.setAttribute('aRestPos', new THREE.BufferAttribute(new Float32Array(posArr), 3));
  geo.setAttribute('aCrater', new THREE.BufferAttribute(craterArr, 1));
  geo.setIndex(idx);
  geo.userData.restPos = posArr.slice();
  geo.userData.restNor = norArr.slice();
  geo.computeBoundingSphere();
  return geo;
}

/* ---------------- Parametric Sloped-Top / Rounded-Bottom Teardrop Arm ---------------- */
function createTeardropArmGeometry(side) {
  const geo = new THREE.SphereGeometry(1, 48, 36);
  const p = geo.attributes.position;
  const innerAttr = new Float32Array(p.count);

  for (let i = 0; i < p.count; i++) {
    const ux = p.getX(i);
    const uy = p.getY(i);
    const uz = p.getZ(i);

    // Smooth plump rounded teardrop: gentle top slope (never pointy), full rounded bottom
    const topFrac = Math.max(0, uy);
    const botFrac = Math.max(0, -uy);
    const radScale = 1.0 - 0.12 * topFrac * topFrac + 0.06 * botFrac * (1.0 - botFrac * 0.5);
    const topLean = -side * 0.040 * Math.pow(topFrac, 1.4);

    const lx = ux * 0.228 * radScale + topLean;
    const ly = uy * 0.248;
    const lz = uz * 0.215 * (1.0 - 0.08 * topFrac * topFrac);

    p.setXYZ(i, lx, ly, lz);

    // Body-facing inner weight (1.0 toward body flank -> hides inner seam & outline)
    const towardBody = -side * ux;
    innerAttr[i] = Math.max(0, Math.min(1, (towardBody + 0.05) / 0.65));
  }

  geo.setAttribute('aInner', new THREE.BufferAttribute(innerAttr, 1));
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

const VORONOI_RUPTURE_GLSL = /* glsl */`
  uniform float uVoronoiScale;
  uniform float uVoronoiJitter;
  uniform float uVoronoiWarp;
  uniform float uVoronoiWarpFreq;
  uniform float uVoronoiStretchY;
  uniform float uSeamRandomness;
  uniform float uSeamSplitCurve;
  uniform float uSeamRimDark;
  uniform float uSeamRimWidth;
  uniform float uSeamPinkSheen;

  vec3 hash33(vec3 p) {
    p = vec3(
      dot(p, vec3(127.1, 311.7, 74.7)),
      dot(p, vec3(269.5, 183.3, 246.1)),
      dot(p, vec3(113.5, 271.9, 124.6))
    );
    return fract(sin(p) * 43758.5453123);
  }

  vec2 voronoiSeams(vec3 p, float jitter) {
    vec3 n = floor(p);
    vec3 f = fract(p);
    float d1 = 8.0;
    float d2 = 8.0;
    float cid = 0.0;
    float jAmt = clamp(jitter, 0.0, 1.0);
    for (int k = -1; k <= 1; k++) {
      for (int j = -1; j <= 1; j++) {
        for (int i = -1; i <= 1; i++) {
          vec3 g = vec3(float(i), float(j), float(k));
          vec3 o = mix(vec3(0.5), hash33(n + g), jAmt);
          vec3 r = g + o - f;
          float d = dot(r, r);
          if (d < d1) {
            d2 = d1;
            d1 = d;
            cid = o.x;
          } else if (d < d2) {
            d2 = d;
          }
        }
      }
    }
    return vec2(sqrt(d2) - sqrt(d1), cid);
  }

  vec3 applyVoronoiRupture(vec3 baseCol, vec3 objPos, float rupture, float seed) {
    vec3 p = vec3(objPos.x, objPos.y * uVoronoiStretchY, objPos.z) * uVoronoiScale + vec3(seed * 13.7, seed * 7.3, seed * 19.1);
    p += uVoronoiWarp * sin(p.yzx * uVoronoiWarpFreq + vec3(0.0, 2.1, 4.2));
    vec2 vs = voronoiSeams(p, uVoronoiJitter);
    float edgeDist = vs.x;
    float cellId = vs.y;

    if (rupture <= 0.14) {
      float tension = clamp(rupture / 0.14, 0.0, 1.0);
      float seamLine = (1.0 - smoothstep(0.02, 0.11, edgeDist)) * tension;
      return mix(baseCol, vec3(1.0, 0.84, 0.90), seamLine * 0.72);
    }

    float t = clamp((rupture - 0.14) / 0.86, 0.0, 1.0);
    float splitCut = mix(0.03, 0.82, pow(t, max(0.2, uSeamSplitCurve))) + (cellId - 0.5) * uSeamRandomness * smoothstep(0.05, 0.75, t);
    if (edgeDist < splitCut) discard;

    float dRem = edgeDist - splitCut;
    float rw = max(0.004, uSeamRimWidth);
    float darkEdge = 1.0 - smoothstep(0.0, rw, dRem);
    float pinkSheen = smoothstep(rw * 0.4, rw * 1.3, dRem) * (1.0 - smoothstep(rw * 1.3, rw * 3.3, dRem));
    vec3 col = mix(baseCol, vec3(1.0, 0.68, 0.78), clamp(pinkSheen * uSeamPinkSheen, 0.0, 1.0));
    return mix(col, vec3(0.72, 0.025, 0.08), clamp(darkEdge * uSeamRimDark, 0.0, 1.0));
  }
`;

/* ---------------- Body & Outline Materials ---------------- */
function createBodyMaterial(sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uRenderMode: { value: 0 }, // 0: glossy jelly, 1: clay inspect
    },
    vertexShader: /* glsl */`
      attribute vec3 aRestPos;
      attribute float aCrater;

      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying float vCrater;

      void main() {
        vObjPos = aRestPos;
        vObjNormal = normal;
        vCrater = aCrater;

        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);

        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);

        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform float uRupture;
      uniform float uRuptureSeed;
      uniform int uRenderMode;

      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying float vCrater;

      ${VORONOI_RUPTURE_GLSL}

      #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.003), (e) + max(fwidth(x), 0.003), x)

      // Smooth pure-primitive bean/ellipse distance in 2D
      float sdGlossBean(vec2 p, vec2 c, float ang, vec2 rad, float bend) {
        vec2 q = p - c;
        float ca = cos(ang), sa = sin(ang);
        vec2 r = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
        r.y += bend * r.x * r.x;
        return length(r / rad) - 1.0;
      }

      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 vdir = normalize(vViewPos);
        vec3 nw = normalize(vWorldNormal);
        vec3 no = normalize(vObjNormal);

        vec3 L = mix(nw, nv, uLightLock);
        float fres = clamp(1.0 - max(dot(nv, vdir), 0.0), 0.0, 1.0);

        if (uRenderMode == 1) {
          vec3 keyDir = normalize(vec3(-0.45, 0.72, 0.55));
          vec3 fillDir = normalize(vec3(0.60, 0.25, 0.45));
          float diff = max(dot(L, keyDir), 0.0) * 0.72 + max(dot(L, fillDir), 0.0) * 0.22 + 0.24;
          float rim = pow(fres, 2.2) * 0.16;
          gl_FragColor = vec4(vec3(0.92, 0.76, 0.73) * diff + vec3(0.98, 0.90, 0.86) * rim, 1.0);
          return;
        }

        float h = clamp(vObjPos.y / 1.75, 0.0, 1.0);
        float notUnderside = smoothstep(-0.72, -0.22, no.y);

        // ============================================================
        // 1. CENTRAL INNER FACE (.inner-face): clean smooth gradient around eyes
        // ============================================================
        vec3 cInnerTop  = vec3(0.895, 0.165, 0.295); // #e42a4b
        vec3 cInnerMid  = vec3(0.925, 0.115, 0.220); // #ec1d38
        vec3 cInnerHot  = vec3(0.960, 0.080, 0.165); // #f5142a
        vec3 cInnerBot  = vec3(0.910, 0.025, 0.110); // #e8061c
        vec3 innerCol = mix(cInnerBot, cInnerHot, smoothstep(0.06, 0.26, h));
        innerCol = mix(innerCol, cInnerMid, smoothstep(0.26, 0.52, h));
        innerCol = mix(innerCol, cInnerTop, smoothstep(0.52, 0.88, h));
        float innerUL = smoothstep(0.75, 0.0, length(L.xy - vec2(-0.22, 0.34)));
        innerCol = mix(innerCol, vec3(0.945, 0.263, 0.431), innerUL * 0.34);

        // ============================================================
        // 2. OUTER ~18% SHELL: 2 STEPPED HIGHLIGHT BANDS THAT FADE ACROSS EACH OTHER
        // ============================================================
        // Upper dome vs rich ruby lower half (keeps bottom saturated cherry-red, never washed-out pink)
        float upperHalf = smoothstep(0.32, 0.68, h);

        // Band 1 (fres 0.44..0.67): translucent outer shell (.core / .rim-wash / .right-transmission / flank arcs)
        vec3 band1Lower = vec3(0.925, 0.055, 0.165);
        vec3 band1Upper = mix(vec3(0.985, 0.380, 0.520), vec3(0.945, 0.195, 0.310), smoothstep(-0.55, 0.45, L.x));
        float rimWash = smoothstep(0.18, -0.65, L.x) * smoothstep(0.10, 0.72, L.y);
        band1Upper = mix(band1Upper, vec3(1.000, 0.690, 0.760), rimWash * 0.55);
        vec3 band1Col = mix(band1Lower, band1Upper, upperHalf);
        // Right-side translucent ruby ribbon (.right-transmission)
        float rightSide = smoothstep(0.18, 0.78, L.x) * smoothstep(0.75, 0.08, h);
        band1Col = mix(band1Col, vec3(0.830, 0.035, 0.165), rightSide * 0.52);

        // Band 2 (fres 0.67..0.90): outermost luminous rim (.top-rim on upper dome, crisp accents on lower flanks)
        vec3 band2Lower = vec3(0.910, 0.040, 0.135);
        vec3 band2Upper = mix(vec3(0.940, 0.175, 0.265), vec3(1.000, 0.430, 0.565), smoothstep(0.55, -0.25, L.x));
        band2Upper = mix(band2Upper, vec3(1.000, 0.720, 0.785), smoothstep(0.10, -0.62, L.x) * smoothstep(0.15, 0.85, L.y));
        vec3 band2Col = mix(band2Lower, band2Upper, upperHalf);

        // Delicate lower-left pink-coral crescent (.left-bottom-light) & lower-right tangerine streak (.right-bottom-light)
        float lowArcZone = smoothstep(0.42, 0.22, h) * smoothstep(0.06, 0.18, h);
        band2Col = mix(band2Col, vec3(1.000, 0.460, 0.590), lowArcZone * smoothstep(-0.18, -0.72, L.x) * 0.75);
        band1Col = mix(band1Col, vec3(1.000, 0.555, 0.320), lowArcZone * smoothstep(0.22, 0.78, L.x) * 0.72);

        float band1Mask = smoothstep(0.42, 0.46, fres);
        float band2Mask = smoothstep(0.65, 0.695, fres);

        vec3 col = mix(innerCol, band1Col, band1Mask * 0.88);
        col = mix(col, band2Col, band2Mask * 0.90);

        // ============================================================
        // 3. SOFT BACKLIT BOTTOM INNER GLOW + LOWERED CAUSTIC RING
        // ============================================================
        float frontGate = smoothstep(-0.15, 0.45, L.z);
        float ringMask = notUnderside * (0.22 + 0.78 * frontGate);

        // Broad soft backlit subsurface orange-peach inner glow (.bottom-warmth + lower .inner-face)
        vec2 innerGlowP = vec2((L.x + 0.04) / 0.58, (h - 0.170) / 0.210);
        float innerGlowD = length(innerGlowP);
        float innerGlowMask = smoothstep(1.0, 0.12, innerGlowD) * smoothstep(0.03, 0.10, h) * ringMask;
        vec3 innerGlowCol = mix(vec3(1.000, 0.431, 0.271), vec3(1.000, 0.580, 0.408), smoothstep(0.95, 0.25, innerGlowD));
        col = mix(col, innerGlowCol, innerGlowMask * 0.62);

        // Lowered horizontal oval caustic ring whose lower arc curves up with the bottom edge
        float ringY = h - 0.042 * (L.x * L.x);
        vec2 ringP = vec2((L.x + 0.04) / 0.46, (ringY - 0.105) / 0.056);
        float ringD = length(ringP);

        // Outer soft coral-peach halo
        float halo = smoothstep(1.48, 0.90, ringD) * smoothstep(0.65, 1.05, ringD);
        col = mix(col, vec3(1.000, 0.520, 0.320), halo * 0.42 * ringMask);

        // Luminous warm coral-orange interior of the ring (.base-recess)
        float recess = 1.0 - smoothstep(0.40, 0.85, ringD);
        vec3 recessCol = mix(vec3(0.985, 0.250, 0.240), vec3(1.000, 0.490, 0.340), smoothstep(-0.5, 0.8, ringP.y));
        col = mix(col, recessCol, recess * 0.52 * ringMask);

        // Glowing oval ring rim: bright creamy-gold upper gleam + luminous peach-gold lower smile arc
        float ringWall = exp(-pow((ringD - 0.92) / 0.20, 2.0));
        float upperArc = smoothstep(-0.10, 0.45, ringP.y);
        float lowerArc = smoothstep(0.05, -0.45, ringP.y);
        float leftBias = smoothstep(0.75, -0.40, ringP.x);

        vec3 topArcCol = mix(vec3(1.000, 0.678, 0.447), vec3(1.000, 0.975, 0.800), upperArc * (0.50 + 0.50 * leftBias));
        vec3 botArcCol = mix(vec3(1.000, 0.580, 0.380), vec3(1.000, 0.835, 0.630), lowerArc);
        vec3 ringRimCol = mix(botArcCol, topArcCol, smoothstep(-0.15, 0.25, ringP.y));

        float rimStrength = ringWall * (0.35 + 0.65 * upperArc + 0.50 * lowerArc) * ringMask;
        col = mix(col, ringRimCol, clamp(rimStrength * 0.90, 0.0, 0.94));

        // Crisp deep cherry-crimson bottom rim below the ring (.bottom-rim-depth)
        float botRim = (1.0 - smoothstep(0.010, 0.046, h)) * smoothstep(0.15, 0.65, fres + smoothstep(0.0, -0.70, no.y));
        col = mix(col, vec3(0.78, 0.01, 0.07), botRim * 0.90);

        // ============================================================
        // 4. PURE-PRIMITIVE CRISP SMOOTH HIGHLIGHTS (round-in-round)
        // ============================================================
        float hlMask = 1.0 - smoothstep(0.12, 0.28, vCrater);
        float hlGate = smoothstep(0.05, 0.30, L.z) * hlMask;

        // Clean cel-shaded bullet scoop crater when shot
        float inScoop = smoothstep(0.22, 0.34, vCrater);
        float deepScoop = smoothstep(0.55, 0.74, vCrater);
        col = mix(col, vec3(0.56, 0.02, 0.09), inScoop * 0.85);
        col = mix(col, vec3(0.36, 0.01, 0.05), deepScoop * 0.65);

        // Main curved rosy-pink gloss bean (.main-gloss)
        float dPinkGloss = sdGlossBean(L.xy, vec2(-0.30, 0.615), 0.50, vec2(0.34, 0.128), 0.82);
        float pinkGlossMask = (1.0 - AA(dPinkGloss, 0.0)) * hlGate;
        vec3 pinkGlossCol = mix(vec3(1.000, 0.431, 0.620), vec3(1.000, 0.596, 0.749), smoothstep(0.0, -0.45, L.x));
        col = mix(col, pinkGlossCol, pinkGlossMask * 0.92);

        // Pure-white oval core nestled inside pink gloss (.main-gloss-white)
        float dWhiteGloss = sdGlossBean(L.xy, vec2(-0.29, 0.640), 0.48, vec2(0.195, 0.078), 0.60);
        float whiteGlossMask = (1.0 - AA(dWhiteGloss, 0.0)) * hlGate;
        col = mix(col, vec3(1.0), whiteGlossMask * 0.99);

        // Small tilted white oval dot on upper-right (.small-gloss)
        float dSmallGloss = sdGlossBean(L.xy, vec2(0.49, 0.565), -0.80, vec2(0.064, 0.032), 0.0);
        float smallGlossMask = (1.0 - AA(dSmallGloss, 0.0)) * hlGate;
        col = mix(col, vec3(1.000, 0.957, 0.937), smallGlossMask * 0.98);

        // Tiny shoulder crease sparkle near left arm top (.left-small-sparkle)
        float dShoulderDot = length((vObjPos - vec3(-0.76, 1.055, 0.52)) * vec3(1.0, 0.85, 0.65));
        float shoulderMask = (1.0 - AA(dShoulderDot, 0.030)) * hlGate;
        col = mix(col, vec3(1.000, 0.941, 0.898), shoulderMask * 0.94);

        // ============================================================
        // 5. OUTER CONTOUR (balanced dark crimson rim)
        // ============================================================
        float contourThresh = mix(0.84, 0.875, smoothstep(0.25, 0.85, h));
        float contour = AA(fres, contourThresh);
        vec3 contourCol = mix(vec3(0.722, 0.027, 0.043), vec3(0.760, 0.110, 0.210), h);
        col = mix(col, contourCol, contour * 0.86);

        if (uRupture > 0.001) {
          col = applyVoronoiRupture(col, vObjPos, uRupture, uRuptureSeed);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createBodyOutlineMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */`
      attribute vec3 aRestPos;
      void main() {
        float h = clamp(aRestPos.y / 1.75, 0.0, 1.0);
        float w = mix(0.0135, 0.0110, smoothstep(0.20, 0.85, h));
        vec4 wp = modelMatrix * vec4(position + normal * w, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      void main() {
        gl_FragColor = vec4(0.73, 0.065, 0.125, 1.0);
      }
    `,
  });
}

/* ---------------- Stylized Teardrop Arm & Outline Materials ---------------- */
function createArmMaterial(sideSign, sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      ...sharedUniforms,
      uSide: { value: sideSign },
      uRenderMode: { value: 0 },
    },
    vertexShader: /* glsl */`
      attribute float aInner;
      uniform float uSide;
      varying float vInner;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;

      void main() {
        vInner = aInner;
        vObjPos = position + vec3(uSide * 0.9, 0.8, 0.3);
        vObjNormal = normal;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform float uSide;
      uniform float uShowCup;
      uniform float uRupture;
      uniform float uRuptureSeed;
      uniform int uRenderMode;

      varying float vInner;
      varying vec3 vObjPos;
      varying vec3 vObjNormal;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;

      ${VORONOI_RUPTURE_GLSL}

      #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.004), (e) + max(fwidth(x), 0.004), x)

      float sdGlossBean(vec2 p, vec2 c, float ang, vec2 rad) {
        vec2 q = p - c;
        float ca = cos(ang), sa = sin(ang);
        vec2 r = vec2(ca * q.x + sa * q.y, -sa * q.x + ca * q.y);
        return length(r / rad) - 1.0;
      }

      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 vdir = normalize(vViewPos);
        vec3 nw = normalize(vWorldNormal);
        vec3 no = normalize(vObjNormal);
        vec3 L = mix(nw, nv, uLightLock);
        float fres = clamp(1.0 - max(dot(nv, vdir), 0.0), 0.0, 1.0);

        if (uRenderMode == 1) {
          float diff = max(dot(L, normalize(vec3(-0.45, 0.72, 0.55))), 0.0) * 0.72 + 0.28;
          gl_FragColor = vec4(vec3(0.92, 0.76, 0.73) * diff, 1.0);
          return;
        }

        // Base glossy red arm gradient (.left-arm / .right-arm)
        vec3 col = mix(vec3(0.914, 0.051, 0.157), vec3(0.965, 0.220, 0.340), smoothstep(-0.35, 0.65, L.y));

        if (uSide < 0.0) {
          // Left arm: upper glossy pink sheen, underside dark crimson crescent, crisp pink lower rim
          float upperSheen = smoothstep(0.05, 0.55, L.y) * smoothstep(-0.15, 0.45, L.z);
          col = mix(col, vec3(1.000, 0.443, 0.537), upperSheen * 0.72);

          // Underside dark crimson shade (.left-arm-shade)
          float underShade = smoothstep(0.05, -0.65, no.y) * smoothstep(0.10, 0.55, fres);
          col = mix(col, vec3(0.84, 0.04, 0.14), underShade * 0.65);

          // Stepped bright pink-coral crescent rim at bottom (.left-arm-rim #ff6a79)
          float rimBand = smoothstep(0.56, 0.66, fres) * (1.0 - smoothstep(0.84, 0.92, fres)) * smoothstep(0.15, -0.55, L.y);
          col = mix(col, vec3(1.000, 0.416, 0.475), rimBand * 0.85);

          // Crisp smooth white oval sparkle on upper-left (.left-sparkle)
          float dSparkle = sdGlossBean(L.xy, vec2(-0.24, 0.56), 0.66, vec2(0.165, 0.074));
          float spMask = (1.0 - AA(dSparkle, 0.0)) * smoothstep(0.05, 0.35, L.z);
          col = mix(col, vec3(1.000, 0.973, 0.965), spMask * 0.98);
        } else {
          // Right arm holding cup: warm coral-orange glow + soft contact shadow behind cup
          float warmTop = smoothstep(-0.1, 0.65, L.y);
          col = mix(col, vec3(1.000, 0.430, 0.320), warmTop * 0.55);

          // Warm peach-orange inner-left rim sheen (.right-arm-sheen #ffc580 -> #ff6844)
          float innerSheen = smoothstep(0.1, -0.7, no.x) * smoothstep(-0.3, 0.7, no.y) * smoothstep(0.30, 0.72, fres);
          col = mix(col, vec3(1.000, 0.650, 0.400), innerSheen * 0.75 * uShowCup);

          // Soft dark-red contact shadow right on the front face behind the cup (.cup-shadow)
          float cupShadow = smoothstep(0.35, 0.92, no.z) * (1.0 - smoothstep(0.25, 0.75, abs(no.x))) * uShowCup;
          col = mix(col, vec3(0.68, 0.04, 0.10), cupShadow * 0.62);

          // Glossy coral lower crescent rim (.right-arm-lower-gloss)
          float lowRim = smoothstep(0.54, 0.65, fres) * (1.0 - smoothstep(0.84, 0.92, fres)) * smoothstep(0.15, -0.55, L.y);
          col = mix(col, vec3(1.000, 0.470, 0.380), lowRim * 0.75);
        }

        // Thin outer contour only on the outward-facing side (melts seamlessly on inner body side)
        float contour = AA(fres, 0.895) * (1.0 - smoothstep(0.35, 0.85, vInner));
        col = mix(col, vec3(0.75, 0.06, 0.14), contour * 0.82);

        if (uRupture > 0.001) {
          col = applyVoronoiRupture(col, vObjPos, uRupture, uRuptureSeed);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

function createArmOutlineMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    vertexShader: /* glsl */`
      attribute float aInner;
      void main() {
        float w = 0.0105 * (1.0 - smoothstep(0.15, 0.75, aInner));
        vec4 wp = modelMatrix * vec4(position + normal * w, 1.0);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      void main() {
        gl_FragColor = vec4(0.74, 0.06, 0.13, 1.0);
      }
    `,
  });
}

/* ---------------- Eyes ---------------- */
function createEyeMaterial(sideSign, sharedUniforms) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightLock: sharedUniforms.uLightLock,
      uRenderMode: { value: 0 },
      uLook: { value: new THREE.Vector2(0, 0) },
      uBlink: { value: 0 },
      uPupilScale: { value: 1.0 },
      uSide: { value: sideSign },
      uLidTop: { value: 0 },
      uLidTopSlope: { value: 0 },
      uLidBot: { value: 0 },
      uLidBotCurve: { value: 0 },
      uPupilMode: { value: 0 },
      uPupilOffset: { value: new THREE.Vector2(0, 0) },
      uSparkle: { value: 0 },
      uVeinTint: { value: 0 },
      uUnderBag: { value: 0 },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;

      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform int uRenderMode;
      uniform vec2 uLook;
      uniform float uBlink;
      uniform float uPupilScale;
      uniform float uSide;
      uniform float uLidTop;
      uniform float uLidTopSlope;
      uniform float uLidBot;
      uniform float uLidBotCurve;
      uniform int uPupilMode;
      uniform vec2 uPupilOffset;
      uniform float uSparkle;
      uniform float uVeinTint;
      uniform float uUnderBag;
      uniform float uTime;

      varying vec3 vLocalPos;
      varying vec3 vViewPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;

      #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.004), (e) + max(fwidth(x), 0.004), x)

      float dot2(vec2 v) { return dot(v, v); }

      float sdSeg(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return length(pa - ba * h);
      }

      float sdHeart(vec2 p) {
        p.x = abs(p.x);
        if (p.y + p.x > 1.0) {
          return sqrt(dot2(p - vec2(0.25, 0.75))) - sqrt(2.0) / 4.0;
        }
        return sqrt(min(
          dot2(p - vec2(0.00, 1.00)),
          dot2(p - 0.5 * max(p.x + p.y, 0.0))
        )) * sign(p.x - p.y);
      }

      float sdStar4(vec2 p, float r, float rf) {
        p = abs(p);
        if (p.y > p.x) p = p.yx;
        vec2 A = vec2(r, 0.0);
        vec2 B = vec2(rf * 0.70710678, rf * 0.70710678);
        vec2 ba = B - A;
        vec2 pa = p - A;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        float s = sign(dot(pa, vec2(ba.y, -ba.x)));
        return length(pa - ba * h) * s;
      }

      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 nw = normalize(vWorldNormal);
        vec3 L = mix(nw, nv, uLightLock);

        if (uRenderMode == 1) {
          float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
          gl_FragColor = vec4(vec3(0.95, 0.90, 0.88) * diff, 1.0);
          return;
        }

        vec2 uv = vLocalPos.xy;
        float topToBot = clamp(0.5 - uv.y * 0.5, 0.0, 1.0);

        vec3 sclera = mix(vec3(1.000, 0.976, 0.973), vec3(0.973, 0.937, 0.953), smoothstep(0.35, 0.68, topToBot));
        sclera = mix(sclera, vec3(0.902, 0.761, 0.835), smoothstep(0.68, 0.90, topToBot));
        sclera = mix(sclera, vec3(0.914, 0.643, 0.745), smoothstep(0.90, 1.00, topToBot));

        float topGlow = smoothstep(0.9, 0.1, length((uv - vec2(-0.35, 0.55)) * vec2(1.1, 1.5)));
        sclera = mix(sclera, vec3(1.000, 0.988, 0.984), topGlow * 0.55);

        float edgeAO = smoothstep(0.84, 1.02, length(uv));
        sclera = mix(sclera, vec3(0.82, 0.42, 0.56), edgeAO * 0.42);

        if (uUnderBag > 0.001) {
          float bagMask = smoothstep(-0.38, -0.82, uv.y) * smoothstep(1.02, 0.48, length(uv * vec2(0.85, 1.05)));
          sclera = mix(sclera, vec3(0.74, 0.42, 0.58), bagMask * uUnderBag * 0.62);
        }

        if (uVeinTint > 0.001) {
          float rEdge = smoothstep(0.45, 0.98, length(uv));
          float ang = atan(uv.y, uv.x);
          float veinWaves = pow(max(0.0, sin(ang * 7.0 + sin(length(uv) * 14.0) * 1.4)), 6.0);
          sclera = mix(sclera, vec3(0.98, 0.58, 0.66), rEdge * uVeinTint * 0.34);
          sclera = mix(sclera, vec3(0.84, 0.16, 0.28), rEdge * veinWaves * uVeinTint * 0.65);
        }

        vec2 pupilCenter = vec2(uSide < 0.0 ? 0.270 : -0.210, -0.190) + uLook + uPupilOffset;
        vec2 pupilRad = vec2(0.425, 0.440) * uPupilScale;
        vec2 pq = (uv - pupilCenter) / pupilRad;
        float pd = length(pq);

        vec3 col = sclera;

        if (uPupilMode == 0) {
          float pupilMask = 1.0 - AA(pd, 1.0);
          vec3 pupilCol = mix(vec3(0.043, 0.004, 0.012), vec3(0.106, 0.016, 0.039), smoothstep(0.35, 0.82, pd));
          pupilCol = mix(pupilCol, vec3(0.286, 0.133, 0.188), smoothstep(0.76, 1.00, pd) * smoothstep(-0.2, 0.9, -pq.y));

          vec2 glintQ = (pq - vec2(-0.32, 0.58)) / vec2(0.240, 0.230);
          float glintMask = (1.0 - AA(length(glintQ), 1.0)) * pupilMask;
          pupilCol = mix(pupilCol, vec3(1.000, 0.992, 0.992), glintMask);

          if (uSparkle > 0.01) {
            vec2 sp2 = (pq - vec2(0.36, -0.44)) / vec2(0.145, 0.140);
            float sp2Mask = (1.0 - AA(length(sp2), 1.0)) * pupilMask;
            pupilCol = mix(pupilCol, vec3(1.000, 0.985, 0.992), sp2Mask * uSparkle);
          }
          col = mix(sclera, pupilCol, pupilMask);
        } else if (uPupilMode == 1) {
          // Animated @ spiral
          float outerMask = 1.0 - AA(pd, 1.18);
          float theta = atan(pq.y, pq.x) - uTime * 7.2;
          float phase = fract(pd * 2.05 + theta / 6.2831853);
          float arm = 1.0 - AA(abs(phase - 0.5), 0.23);
          float centerDot = 1.0 - AA(pd, 0.20);
          float spMask = clamp(max(arm, centerDot), 0.0, 1.0) * outerMask;
          col = mix(sclera, vec3(0.12, 0.015, 0.045), spMask);
        } else if (uPupilMode == 2) {
          // Bold rounded X X
          float dx1 = sdSeg(pq, vec2(-0.66, -0.66), vec2(0.66, 0.66));
          float dx2 = sdSeg(pq, vec2(-0.66, 0.66), vec2(0.66, -0.66));
          float xDist = min(dx1, dx2) - 0.21;
          float xMask = 1.0 - AA(xDist, 0.0);
          col = mix(sclera, vec3(0.10, 0.012, 0.038), xMask);
        } else if (uPupilMode == 3) {
          // Glossy candy-pink heart
          vec2 hp = pq * vec2(1.04, 1.04) + vec2(0.0, 0.56);
          float hd = sdHeart(hp);
          float hMask = 1.0 - AA(hd, 0.0);
          vec3 heartCol = mix(vec3(0.96, 0.12, 0.42), vec3(1.00, 0.44, 0.66), smoothstep(-0.4, 0.7, pq.y));
          float rimMask = (1.0 - AA(hd, 0.06)) * (1.0 - hMask);
          vec2 glintQ = (pq - vec2(-0.32, 0.42)) / vec2(0.22, 0.19);
          heartCol = mix(heartCol, vec3(1.0, 0.98, 0.99), 1.0 - AA(length(glintQ), 1.0));
          col = mix(sclera, vec3(0.55, 0.04, 0.20), rimMask * 0.7);
          col = mix(col, heartCol, hMask);
        } else if (uPupilMode == 4) {
          // Twinkling golden-white 4-point star
          float pulse = 1.0 + sin(uTime * 6.0 + uSide) * 0.06;
          float sd = sdStar4(pq / pulse, 1.10, 0.34);
          float stMask = 1.0 - AA(sd, 0.0);
          float rimMask = (1.0 - AA(sd, 0.14)) * (1.0 - stMask);
          vec3 starCol = mix(vec3(1.00, 0.80, 0.24), vec3(1.00, 0.98, 0.82), smoothstep(0.65, 0.0, pd));
          col = mix(sclera, vec3(0.45, 0.06, 0.16), rimMask * 0.92);
          col = mix(col, starCol, stMask);
        } else if (uPupilMode == 5) {
          // Crazed pinprick + pulsing manic concentric rings
          float pinMask = 1.0 - AA(pd, 0.34);
          float ringWave = abs(sin(pd * 15.0 - uTime * 8.5));
          float ringMask = (1.0 - AA(ringWave, 0.22)) * (1.0 - AA(pd, 1.25)) * smoothstep(0.28, 0.50, pd);
          col = mix(sclera, vec3(0.55, 0.06, 0.18), ringMask * 0.48);
          col = mix(col, vec3(0.05, 0.004, 0.015), pinMask);
          vec2 glintQ = (pq - vec2(-0.14, 0.18)) / vec2(0.11, 0.10);
          col = mix(col, vec3(1.0), (1.0 - AA(length(glintQ), 1.0)) * pinMask);
        }

        // Top & bottom glossy cherry-red eyelids with dark-crimson lash rim
        float inwardX = uv.x * (-uSide);
        float effTop = max(uLidTop, uBlink);
        if (effTop > 0.005) {
          float topEdge = 1.02 - effTop * 1.94 - inwardX * uLidTopSlope * 0.44;
          float topLid = AA(uv.y, topEdge);
          float topRim = (1.0 - AA(abs(uv.y - topEdge), 0.048)) * step(0.04, effTop);
          vec3 lidRed = mix(vec3(0.90, 0.09, 0.22), vec3(0.96, 0.20, 0.34), smoothstep(0.0, 0.8, uv.y));
          col = mix(col, lidRed, topLid);
          col = mix(col, vec3(0.48, 0.02, 0.09), topRim);
        }

        if (uLidBot > 0.005) {
          float arc = uLidBotCurve * (0.28 - 0.48 * uv.x * uv.x);
          float botEdge = -1.02 + uLidBot * 1.85 + arc;
          float botLid = 1.0 - AA(uv.y, botEdge);
          float botRim = (1.0 - AA(abs(uv.y - botEdge), 0.045));
          vec3 lidRedBot = mix(vec3(0.88, 0.06, 0.18), vec3(0.94, 0.15, 0.28), smoothstep(-0.9, 0.2, uv.y));
          col = mix(col, lidRedBot, botLid);
          col = mix(col, vec3(0.50, 0.025, 0.10), botRim);
        }

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
}

/* ---------------- Surface-Conformed 3D Face Extras ---------------- */
function createFaceExtras(sharedUniforms, sampleBodyFront, defaultTransforms) {
  const browAnchorPos = sampleBodyFront(0.025, 1.13, 0.0).pos;
  const mouthAnchorPos = sampleBodyFront(0.025, 0.51, 0.0).pos;

  const browGroup = new THREE.Group();
  browGroup.name = 'FaceBrowGroup';
  browGroup.position.copy(browAnchorPos);

  const mouthGroup = new THREE.Group();
  mouthGroup.name = 'FaceMouthGroup';
  mouthGroup.position.copy(mouthAnchorPos);

  const eyeOverlayL = new THREE.Group();
  eyeOverlayL.name = 'FaceEyeOverlayL';
  eyeOverlayL.position.copy(defaultTransforms.eyeLPos);
  eyeOverlayL.rotation.copy(defaultTransforms.eyeLRot);

  const eyeOverlayR = new THREE.Group();
  eyeOverlayR.name = 'FaceEyeOverlayR';
  eyeOverlayR.position.copy(defaultTransforms.eyeRPos);
  eyeOverlayR.rotation.copy(defaultTransforms.eyeRRot);

  const createdGeos = [];
  const createdMats = [];
  const renderModeMats = [];

  function trackGeo(g) { createdGeos.push(g); return g; }
  function trackMat(m, supportsMode = true) {
    createdMats.push(m);
    if (supportsMode) renderModeMats.push(m);
    return m;
  }

  // Smooth swept 3D tube with rounded hemispherical end-caps conformed to front body surface
  function buildConformedStroke(pts2D, radius, surfaceOffset, anchorPos, steps = 22) {
    const sampled3D = [];
    const normals = [];
    const curve2D = new THREE.CatmullRomCurve3(
      pts2D.map(([x, y]) => new THREE.Vector3(x, y, 0)),
      false,
      'centripetal',
    );
    const cPts = curve2D.getPoints(steps);
    for (const pt of cPts) {
      const s = sampleBodyFront(pt.x, pt.y, surfaceOffset);
      sampled3D.push(s.pos.clone().sub(anchorPos));
      normals.push(s.normal.clone());
    }

    const radSegs = 12;
    const capRings = 4;
    const pos = [];
    const nor = [];
    const idx = [];

    const frames = [];
    for (let i = 0; i < sampled3D.length; i++) {
      const pPrev = sampled3D[Math.max(0, i - 1)];
      const pNext = sampled3D[Math.min(sampled3D.length - 1, i + 1)];
      const T = new THREE.Vector3().subVectors(pNext, pPrev).normalize();
      const N = normals[i];
      const B = new THREE.Vector3().crossVectors(N, T).normalize();
      const U = new THREE.Vector3().crossVectors(T, B).normalize();
      frames.push({ p: sampled3D[i], T, B, U });
    }

    const pushRing = (center, B, U, ringR, tComp, T) => {
      for (let j = 0; j <= radSegs; j++) {
        const a = (j / radSegs) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const nx = B.x * ca + U.x * sa + T.x * tComp;
        const ny = B.y * ca + U.y * sa + T.y * tComp;
        const nz = B.z * ca + U.z * sa + T.z * tComp;
        const nl = Math.hypot(nx, ny, nz) || 1;
        const rScaled = ringR;
        pos.push(
          center.x + (B.x * ca + U.x * sa) * rScaled + T.x * tComp * radius,
          center.y + (B.y * ca + U.y * sa) * rScaled + T.y * tComp * radius,
          center.z + (B.z * ca + U.z * sa) * rScaled + T.z * tComp * radius,
        );
        nor.push(nx / nl, ny / nl, nz / nl);
      }
    };

    // Start cap (from pole outward to ring 0)
    const f0 = frames[0];
    for (let c = capRings; c >= 1; c--) {
      const phi = (c / capRings) * (Math.PI * 0.5);
      pushRing(f0.p, f0.B, f0.U, Math.cos(phi) * radius, -Math.sin(phi), f0.T);
    }
    // Main spine rings
    for (let i = 0; i < frames.length; i++) {
      pushRing(frames[i].p, frames[i].B, frames[i].U, radius, 0, frames[i].T);
    }
    // End cap
    const f1 = frames[frames.length - 1];
    for (let c = 1; c <= capRings; c++) {
      const phi = (c / capRings) * (Math.PI * 0.5);
      pushRing(f1.p, f1.B, f1.U, Math.cos(phi) * radius, Math.sin(phi), f1.T);
    }

    const totalRings = frames.length + capRings * 2;
    const stride = radSegs + 1;
    for (let r = 0; r < totalRings - 1; r++) {
      for (let j = 0; j < radSegs; j++) {
        const a = r * stride + j;
        const b = a + 1;
        const c = (r + 1) * stride + j;
        const d = c + 1;
        idx.push(a, b, d, a, d, c);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  // Curved surface-conformed patch for filled mouths, blush, and teardrops
  function buildConformedPatch(shapeFn, surfaceOffset, bulge, anchorPos, rings = 10, segs = 36) {
    const pos = [];
    const nor = [];
    const uvs = [];
    const idx = [];

    for (let ir = 0; ir <= rings; ir++) {
      const rf = ir / rings;
      const domeLift = bulge * Math.sqrt(Math.max(0, 1 - rf * rf));
      for (let is = 0; is <= segs; is++) {
        const th = (is / segs) * Math.PI * 2;
        const [wx, wy] = shapeFn(th, rf);
        const s = sampleBodyFront(wx, wy, surfaceOffset + domeLift);
        const lp = s.pos.clone().sub(anchorPos);
        pos.push(lp.x, lp.y, lp.z);
        nor.push(s.normal.x, s.normal.y, s.normal.z);
        uvs.push(rf * Math.cos(th), rf * Math.sin(th));
      }
    }

    const stride = segs + 1;
    for (let ir = 0; ir < rings; ir++) {
      for (let is = 0; is < segs; is++) {
        const a = ir * stride + is;
        const b = a + 1;
        const c = (ir + 1) * stride + is;
        const d = c + 1;
        idx.push(a, d, b, a, c, d);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(idx);
    geo.computeBoundingSphere();
    return trackGeo(geo);
  }

  function makeInkMaterial(baseCol = [0.26, 0.025, 0.075], hiCol = [0.46, 0.09, 0.18]) {
    return trackMat(new THREE.ShaderMaterial({
      uniforms: {
        uLightLock: sharedUniforms.uLightLock,
        uRenderMode: { value: 0 },
        uBase: { value: new THREE.Color(...baseCol) },
        uHi: { value: new THREE.Color(...hiCol) },
      },
      vertexShader: /* glsl */`
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        void main() {
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uLightLock;
        uniform int uRenderMode;
        uniform vec3 uBase;
        uniform vec3 uHi;
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        void main() {
          vec3 L = mix(normalize(vWorldNormal), normalize(vViewNormal), uLightLock);
          if (uRenderMode == 1) {
            float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
            gl_FragColor = vec4(vec3(0.45, 0.35, 0.38) * diff, 1.0);
            return;
          }
          float top = smoothstep(-0.2, 0.75, L.y);
          vec3 col = mix(uBase, uHi, top * 0.85);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }));
  }

  function makeMouthPatchMaterial(kind) {
    // kind: 0=open_happy, 1=grit, 2=deranged_grin, 3=wail, 4=o_shock, 5=yawn, 6=tongue_out
    return trackMat(new THREE.ShaderMaterial({
      uniforms: {
        uLightLock: sharedUniforms.uLightLock,
        uRenderMode: { value: 0 },
        uKind: { value: kind },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uLightLock;
        uniform int uRenderMode;
        uniform int uKind;
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.015), (e) + max(fwidth(x), 0.015), x)
        void main() {
          vec3 L = mix(normalize(vWorldNormal), normalize(vViewNormal), uLightLock);
          if (uRenderMode == 1) {
            float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
            gl_FragColor = vec4(vec3(0.65, 0.55, 0.58) * diff, 1.0);
            return;
          }
          float r = length(vUv);
          vec3 ink = vec3(0.24, 0.02, 0.07);
          vec3 cavity = vec3(0.18, 0.015, 0.055);
          vec3 tongue = mix(vec3(0.98, 0.36, 0.56), vec3(1.0, 0.62, 0.76), smoothstep(-0.7, 0.2, vUv.y));
          vec3 teeth = mix(vec3(0.95, 0.90, 0.91), vec3(1.0, 0.98, 0.98), smoothstep(-0.3, 0.5, vUv.y));
          vec3 col = cavity;

          if (uKind == 0) {
            // open_happy: dark cavity + cute curved pink tongue at bottom + dark rim
            float tMask = 1.0 - AA(length((vUv - vec2(0.0, -0.52)) * vec2(1.15, 1.45)), 0.72);
            col = mix(cavity, tongue, tMask);
          } else if (uKind == 1) {
            // grit: white clenched teeth with crisp vertical tooth dividers
            float midLine = 1.0 - AA(abs(vUv.y), 0.075);
            float div1 = 1.0 - AA(abs(vUv.x), 0.045);
            float div2 = 1.0 - AA(abs(abs(vUv.x) - 0.44), 0.042);
            col = mix(teeth, ink, clamp(max(midLine, max(div1, div2)), 0.0, 1.0));
          } else if (uKind == 2) {
            // deranged_grin: wide toothy unhinged smile with jagged tooth gaps
            float teethBand = AA(abs(vUv.y), 0.10);
            float toothCol = mix(0.0, 1.0, teethBand);
            float toothSeam = 1.0 - AA(abs(fract(vUv.x * 3.2 + 0.5) - 0.5), 0.075);
            col = mix(teeth, ink, clamp(max(1.0 - toothCol * 0.92, toothSeam * 0.85), 0.0, 1.0));
            // Hint of dark inner corners
            float cornerDark = smoothstep(0.68, 0.92, abs(vUv.x));
            col = mix(col, cavity, cornerDark * 0.82);
          } else if (uKind == 3) {
            // wail: big open crying mouth with trembling tongue
            float tMask = 1.0 - AA(length((vUv - vec2(0.0, -0.45)) * vec2(1.25, 1.35)), 0.65);
            col = mix(cavity, tongue, tMask);
          } else if (uKind == 4 || uKind == 5) {
            // o_shock / yawn: deep glossy maroon throat with subtle inner highlight
            col = mix(cavity, vec3(0.45, 0.06, 0.14), smoothstep(0.4, 0.95, r) * 0.5);
          } else if (uKind == 6) {
            // tongue_out: pink tongue hanging down with center crease
            float crease = (1.0 - AA(abs(vUv.x), 0.065)) * smoothstep(-0.6, 0.4, vUv.y);
            col = mix(tongue, vec3(0.76, 0.14, 0.34), crease * 0.72);
          }

          float rim = AA(r, 0.82);
          col = mix(col, ink, rim);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }));
  }

  function makeBlushMaterial() {
    return trackMat(new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uLightLock: sharedUniforms.uLightLock,
        uRenderMode: { value: 0 },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform int uRenderMode;
        varying vec2 vUv;
        void main() {
          if (uRenderMode == 1) {
            gl_FragColor = vec4(0.92, 0.64, 0.68, 0.45 * (1.0 - smoothstep(0.3, 1.0, length(vUv))));
            return;
          }
          float d = length(vUv);
          float alpha = (1.0 - smoothstep(0.18, 0.98, d)) * 0.62;
          vec3 col = mix(vec3(1.00, 0.45, 0.66), vec3(1.00, 0.66, 0.78), 1.0 - d);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    }));
  }

  function makeAquaMaterial() {
    return trackMat(new THREE.ShaderMaterial({
      uniforms: {
        uLightLock: sharedUniforms.uLightLock,
        uRenderMode: { value: 0 },
      },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        void main() {
          vUv = uv;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vViewNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */`
        uniform float uLightLock;
        uniform int uRenderMode;
        varying vec2 vUv;
        varying vec3 vViewNormal;
        varying vec3 vWorldNormal;
        #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.02), (e) + max(fwidth(x), 0.02), x)
        void main() {
          vec3 L = mix(normalize(vWorldNormal), normalize(vViewNormal), uLightLock);
          if (uRenderMode == 1) {
            float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
            gl_FragColor = vec4(vec3(0.75, 0.88, 0.96) * diff, 1.0);
            return;
          }
          vec3 col = mix(vec3(0.30, 0.78, 0.98), vec3(0.76, 0.95, 1.00), smoothstep(-0.5, 0.6, vUv.y));
          float glint = 1.0 - AA(length((vUv - vec2(-0.24, 0.34)) * vec2(1.3, 1.1)), 0.30);
          col = mix(col, vec3(1.0), glint * 0.95);
          float rim = AA(length(vUv), 0.88);
          col = mix(col, vec3(0.14, 0.50, 0.76), rim * 0.65);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    }));
  }

  const inkMat = makeInkMaterial();
  const blushMat = makeBlushMaterial();
  const aquaMat = makeAquaMaterial();

  // ---- Brows (conformed around each brow's own pivot so rz/y transforms stay flush) ----
  const browLPivotPos = sampleBodyFront(-0.175, 1.13, 0.0).pos;
  const browRPivotPos = sampleBodyFront(0.225, 1.13, 0.0).pos;

  const browLGeo = buildConformedStroke(
    [[-0.30, 1.115], [-0.175, 1.148], [-0.05, 1.122]],
    0.020,
    0.036,
    browLPivotPos,
  );
  const browRGeo = buildConformedStroke(
    [[0.10, 1.122], [0.225, 1.148], [0.35, 1.115]],
    0.020,
    0.036,
    browRPivotPos,
  );
  const browL = new THREE.Mesh(browLGeo, inkMat);
  browL.name = 'BrowLeft';
  const browLBase = browLPivotPos.clone().sub(browAnchorPos);
  browL.position.copy(browLBase);

  const browR = new THREE.Mesh(browRGeo, inkMat);
  browR.name = 'BrowRight';
  const browRBase = browRPivotPos.clone().sub(browAnchorPos);
  browR.position.copy(browRBase);

  // Panic sweat drop on upper-right temple
  const sweatGeo = buildConformedPatch(
    (th, rf) => {
      const lx = Math.cos(th) * rf * (0.044 - 0.020 * Math.sin(th));
      const ly = Math.sin(th) * rf * 0.072;
      return [0.46 + lx, 1.18 + ly];
    },
    0.024,
    0.016,
    browAnchorPos,
  );
  const sweatDrop = new THREE.Mesh(sweatGeo, aquaMat);
  sweatDrop.name = 'SweatDrop';
  browGroup.add(browL, browR, sweatDrop);

  // ---- Closed-Eye Arcs & Tears (anchored to EyeLeft / EyeRight) ----
  function makeEyeArc(cx, cy, pts, radius = 0.018, anchor) {
    const absPts = pts.map(([dx, dy]) => [cx + dx, cy + dy]);
    const mesh = new THREE.Mesh(buildConformedStroke(absPts, radius, 0.026, anchor), inkMat);
    mesh.frustumCulled = false;
    return mesh;
  }

  function makeEyeOverlaySet(side, cx, cy, anchor) {
    const joy = makeEyeArc(cx, cy, [[-0.105, -0.025], [0, 0.068], [0.105, -0.025]], 0.020, anchor);
    const asleep = makeEyeArc(cx, cy, [[-0.105, 0.032], [0, -0.055], [0.105, 0.032]], 0.019, anchor);
    const wince = side < 0
      ? makeEyeArc(cx, cy, [[-0.085, 0.075], [0.068, 0.00], [-0.085, -0.075]], 0.020, anchor)
      : makeEyeArc(cx, cy, [[0.085, 0.075], [-0.068, 0.00], [0.085, -0.075]], 0.020, anchor);

    const tearCornerX = cx + side * 0.115;
    const tearCornerGeo = buildConformedPatch(
      (th, rf) => [
        tearCornerX + Math.cos(th) * rf * (0.034 - 0.012 * Math.sin(th)),
        cy - 0.155 + Math.sin(th) * rf * 0.048,
      ],
      0.026,
      0.014,
      anchor,
    );
    const tearCorner = new THREE.Mesh(tearCornerGeo, aquaMat);

    const tearStreamX = cx + side * 0.065;
    const tearStreamGeo = buildConformedPatch(
      (th, rf) => [
        tearStreamX + Math.cos(th) * rf * (0.046 + 0.012 * (1 - Math.sin(th))),
        cy - 0.195 + Math.sin(th) * rf * 0.145,
      ],
      0.024,
      0.012,
      anchor,
    );
    const tearStream = new THREE.Mesh(tearStreamGeo, aquaMat);

    return { joy, asleep, wince, tearCorner, tearStream };
  }

  const eyeArcsL = makeEyeOverlaySet(-1, defaultTransforms.eyeLPos.x, defaultTransforms.eyeLPos.y, defaultTransforms.eyeLPos);
  const eyeArcsR = makeEyeOverlaySet(1, defaultTransforms.eyeRPos.x, defaultTransforms.eyeRPos.y, defaultTransforms.eyeRPos);
  eyeOverlayL.add(eyeArcsL.joy, eyeArcsL.asleep, eyeArcsL.wince, eyeArcsL.tearCorner, eyeArcsL.tearStream);
  eyeOverlayR.add(eyeArcsR.joy, eyeArcsR.asleep, eyeArcsR.wince, eyeArcsR.tearCorner, eyeArcsR.tearStream);

  // ---- Blush Ovals (anchored to mouthGroup) ----
  const blushLGeo = buildConformedPatch(
    (th, rf) => [-0.365 + Math.cos(th) * rf * 0.115, 0.585 + Math.sin(th) * rf * 0.058],
    0.014,
    0.002,
    mouthAnchorPos,
  );
  const blushRGeo = buildConformedPatch(
    (th, rf) => [0.415 + Math.cos(th) * rf * 0.115, 0.585 + Math.sin(th) * rf * 0.058],
    0.014,
    0.002,
    mouthAnchorPos,
  );
  const blushL = new THREE.Mesh(blushLGeo, blushMat);
  blushL.renderOrder = 2;
  const blushR = new THREE.Mesh(blushRGeo, blushMat);
  blushR.renderOrder = 2;
  mouthGroup.add(blushL, blushR);

  // ---- Mouths (anchored to mouthGroup around x = 0.025, y = 0.505) ----
  const MX = 0.025;
  const MY = 0.505;
  const lineMouth = (pts, r = 0.0155) => {
    const m = new THREE.Mesh(
      buildConformedStroke(pts.map(([dx, dy]) => [MX + dx, MY + dy]), r, 0.022, mouthAnchorPos, 24),
      inkMat,
    );
    m.frustumCulled = false;
    return m;
  };
  const patchMouth = (kind, shapeFn, bulge = 0.012) => {
    const m = new THREE.Mesh(
      buildConformedPatch((th, rf) => {
        const [dx, dy] = shapeFn(th, rf);
        return [MX + dx, MY + dy];
      }, 0.022, bulge, mouthAnchorPos, 12, 40),
      makeMouthPatchMaterial(kind),
    );
    m.frustumCulled = false;
    return m;
  };

  // Tongue-out blep combines a curved line smile + lower pink tongue patch
  const tongueGroup = new THREE.Group();
  const tongueLine = lineMouth([[-0.095, 0.024], [0.0, -0.012], [0.095, 0.024]], 0.015);
  const tonguePatch = patchMouth(6, (th, rf) => [
    0.032 + Math.cos(th) * rf * 0.054,
    -0.036 + Math.sin(th) * rf * 0.068,
  ], 0.014);
  tongueGroup.add(tonguePatch, tongueLine);

  const mouths = {
    smile: lineMouth([[-0.095, 0.026], [0.0, -0.022], [0.095, 0.026]]),
    smile_tiny: lineMouth([[-0.055, 0.014], [0.0, -0.010], [0.055, 0.014]], 0.013),
    frown: lineMouth([[-0.088, -0.024], [0.0, 0.020], [0.088, -0.024]]),
    angry_scowl: lineMouth([[-0.105, -0.030], [-0.035, 0.018], [0.035, 0.018], [0.105, -0.030]], 0.0165),
    smirk: lineMouth([[-0.075, -0.008], [0.015, -0.006], [0.098, 0.036]]),
    flat: lineMouth([[-0.088, 0.0], [0.0, 0.0], [0.088, 0.0]]),
    cat: lineMouth([[-0.105, 0.016], [-0.050, -0.024], [0.0, 0.012], [0.050, -0.024], [0.105, 0.016]], 0.0145),
    wavy_panic: lineMouth([[-0.115, -0.012], [-0.058, 0.022], [0.0, -0.016], [0.058, 0.022], [0.115, -0.012]], 0.015),
    open_happy: patchMouth(0, (th, rf) => {
      const ct = Math.cos(th);
      const st = Math.sin(th);
      const yTop = 0.038;
      const yBot = -0.075 * (1 - 0.35 * ct * ct);
      const y = st >= 0 ? yTop * (1 - 0.25 * ct * ct) * (1 - (1 - st) * 0.15) : st * (-yBot) + 0.02;
      return [ct * rf * 0.115, (st >= 0 ? 0.030 : y) * rf];
    }),
    grit: patchMouth(1, (th, rf) => {
      const ct = Math.cos(th);
      const st = Math.sin(th);
      return [ct * rf * 0.132, st * rf * 0.048 - 0.005 * rf * ct * ct];
    }),
    deranged_grin: patchMouth(2, (th, rf) => {
      const ct = Math.cos(th);
      const st = Math.sin(th);
      const bend = 0.045 * ct * ct;
      return [ct * rf * 0.175, st * rf * 0.068 + bend * rf];
    }),
    wail: patchMouth(3, (th, rf) => {
      const ct = Math.cos(th);
      const st = Math.sin(th);
      const wobble = 1.0 + 0.12 * Math.sin(th * 4.0);
      return [ct * rf * 0.115 * wobble, st * rf * 0.082 * wobble];
    }),
    o_shock: patchMouth(4, (th, rf) => [
      Math.cos(th) * rf * 0.058,
      Math.sin(th) * rf * 0.078,
    ]),
    yawn: patchMouth(5, (th, rf) => [
      Math.cos(th) * rf * 0.046,
      Math.sin(th) * rf * 0.060,
    ]),
    tongue_out: tongueGroup,
  };

  for (const m of Object.values(mouths)) {
    m.visible = false;
    mouthGroup.add(m);
  }

  // Initialize hidden
  browL.visible = false;
  browR.visible = false;
  sweatDrop.visible = false;
  blushL.visible = false;
  blushR.visible = false;
  for (const set of [eyeArcsL, eyeArcsR]) {
    for (const m of Object.values(set)) m.visible = false;
  }

  return {
    browAnchorPos,
    mouthAnchorPos,
    browGroup,
    mouthGroup,
    eyeOverlayL,
    eyeOverlayR,
    browL,
    browR,
    browLBase,
    browRBase,
    sweatDrop,
    blushL,
    blushR,
    eyeArcsL,
    eyeArcsR,
    mouths,
    setRenderMode(mInt, isWire) {
      for (const mat of renderModeMats) {
        if (mat.uniforms.uRenderMode) mat.uniforms.uRenderMode.value = mInt;
        mat.wireframe = isWire;
      }
    },
    dispose() {
      for (const g of createdGeos) g.dispose();
      for (const m of createdMats) m.dispose();
    },
  };
}

/* ---------------- Cup, Lid, and Straw ---------------- */
function createCupParts(sharedUniforms) {
  const cupGroup = new THREE.Group();
  cupGroup.name = 'DrinkCupGroup';

  const cupPts = [
    new THREE.Vector2(0.000, -0.165),
    new THREE.Vector2(0.072, -0.164),
    new THREE.Vector2(0.091, -0.153),
    new THREE.Vector2(0.096, -0.132),
    new THREE.Vector2(0.144,  0.155),
    new THREE.Vector2(0.146,  0.180),
    new THREE.Vector2(0.128,  0.180),
    new THREE.Vector2(0.000,  0.180),
  ];
  const cupGeo = new THREE.LatheGeometry(cupPts, 48);
  const cupMat = new THREE.ShaderMaterial({
    uniforms: {
      uLightLock: sharedUniforms.uLightLock,
      uRenderMode: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vec4 mv = viewMatrix * wp;
        vViewPos = -mv.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform int uRenderMode;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      varying vec3 vViewPos;
      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 nw = normalize(vWorldNormal);
        vec3 L = mix(nw, nv, uLightLock);
        vec3 vdir = normalize(vViewPos);
        if (uRenderMode == 1) {
          float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
          gl_FragColor = vec4(vec3(0.84, 0.88, 0.78) * diff, 1.0);
          return;
        }
        float h = clamp((vLocalPos.y + 0.165) / 0.345, 0.0, 1.0);
        float band = exp(-pow((L.x + 0.34) / 0.24, 2.0)) * smoothstep(-0.1, 0.5, L.z);
        vec3 cDark = vec3(0.333, 0.498, 0.106);
        vec3 cMid  = vec3(0.498, 0.647, 0.122);
        vec3 cLime = vec3(0.655, 0.847, 0.235);
        vec3 cGlow = vec3(0.780, 0.937, 0.384);
        vec3 col = mix(cDark, cMid, smoothstep(-0.8, 0.1, -L.x));
        col = mix(col, cLime, smoothstep(-0.1, 0.6, band));
        col = mix(col, cGlow, smoothstep(0.62, 0.98, band) * smoothstep(0.15, 0.85, h));
        float lidAO = smoothstep(0.76, 0.98, h);
        col = mix(col, vec3(0.38, 0.54, 0.11), lidAO * 0.48);
        float handBounce = (1.0 - smoothstep(0.0, 0.38, h)) * smoothstep(0.35, 0.85, 1.0 - max(dot(nv, vdir), 0.0));
        col = mix(col, vec3(0.56, 0.42, 0.16), handBounce * 0.35);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const cupMesh = new THREE.Mesh(cupGeo, cupMat);
  cupMesh.name = 'CupBody';
  cupGroup.add(cupMesh);

  const lidPts = [
    new THREE.Vector2(0.000, 0.168),
    new THREE.Vector2(0.102, 0.168),
    new THREE.Vector2(0.105, 0.184),
    new THREE.Vector2(0.116, 0.194),
    new THREE.Vector2(0.135, 0.197),
    new THREE.Vector2(0.149, 0.192),
    new THREE.Vector2(0.154, 0.175),
    new THREE.Vector2(0.153, 0.154),
    new THREE.Vector2(0.144, 0.146),
    new THREE.Vector2(0.136, 0.148),
    new THREE.Vector2(0.134, 0.160),
    new THREE.Vector2(0.000, 0.160),
  ];
  const lidGeo = new THREE.LatheGeometry(lidPts, 48);
  const lidMat = new THREE.ShaderMaterial({
    uniforms: {
      uLightLock: sharedUniforms.uLightLock,
      uRenderMode: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform int uRenderMode;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 nw = normalize(vWorldNormal);
        vec3 L = mix(nw, nv, uLightLock);
        if (uRenderMode == 1) {
          float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
          gl_FragColor = vec4(vec3(0.88, 0.92, 0.82) * diff, 1.0);
          return;
        }
        float r = length(vLocalPos.xz);
        float inWell = 1.0 - smoothstep(0.098, 0.112, r);
        float isHole = 1.0 - smoothstep(0.025, 0.032, length(vLocalPos.xz - vec2(0.015, 0.0)));
        vec3 rimCol = mix(vec3(0.467, 0.635, 0.145), vec3(0.765, 0.922, 0.380), smoothstep(-0.35, 0.65, L.y));
        rimCol = mix(rimCol, vec3(0.925, 1.000, 0.620), smoothstep(0.45, 0.92, L.y) * smoothstep(-0.5, 0.6, -L.x * 0.5 + 0.5));
        vec3 wellCol = mix(vec3(0.502, 0.667, 0.169), vec3(0.639, 0.827, 0.294), smoothstep(-0.4, 0.7, -L.x * 0.3 + L.y * 0.7));
        vec3 col = mix(rimCol, wellCol, inWell * step(0.162, vLocalPos.y));
        col = mix(col, vec3(0.36, 0.51, 0.14), isHole * step(0.162, vLocalPos.y));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const lidMesh = new THREE.Mesh(lidGeo, lidMat);
  lidMesh.name = 'CupLid';
  cupGroup.add(lidMesh);

  const strawPts = [
    new THREE.Vector2(0.014, 0.000),
    new THREE.Vector2(0.0235, 0.000),
    new THREE.Vector2(0.0235, 0.326),
    new THREE.Vector2(0.0210, 0.332),
    new THREE.Vector2(0.0165, 0.332),
    new THREE.Vector2(0.0155, 0.324),
    new THREE.Vector2(0.0155, 0.240),
    new THREE.Vector2(0.0000, 0.240),
  ];
  const strawGeo = new THREE.LatheGeometry(strawPts, 28);
  const strawMat = new THREE.ShaderMaterial({
    uniforms: {
      uLightLock: sharedUniforms.uLightLock,
      uRenderMode: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      void main() {
        vLocalPos = position;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uLightLock;
      uniform int uRenderMode;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vWorldNormal;
      void main() {
        vec3 nv = normalize(vViewNormal);
        vec3 nw = normalize(vWorldNormal);
        vec3 L = mix(nw, nv, uLightLock);
        if (uRenderMode == 1) {
          float diff = max(dot(L, normalize(vec3(-0.4, 0.7, 0.6))), 0.0) * 0.75 + 0.25;
          gl_FragColor = vec4(vec3(0.92, 0.80, 0.85) * diff, 1.0);
          return;
        }
        float isHollow = 1.0 - smoothstep(0.0155, 0.0185, length(vLocalPos.xz));
        float sheen = exp(-pow((L.x - 0.08) / 0.32, 2.0)) * smoothstep(-0.2, 0.5, L.z);
        vec3 col = mix(vec3(0.808, 0.278, 0.455), vec3(0.933, 0.376, 0.580), smoothstep(-0.7, 0.2, L.z));
        col = mix(col, vec3(1.000, 0.553, 0.725), sheen * 0.92);
        col = mix(col, vec3(0.56, 0.14, 0.30), isHollow * smoothstep(0.315, 0.332, vLocalPos.y) * 0.9);
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const strawMesh = new THREE.Mesh(strawGeo, strawMat);
  strawMesh.name = 'CupStraw';
  strawMesh.position.set(0.015, 0.155, 0.00);
  strawMesh.rotation.z = -0.21;
  cupGroup.add(strawMesh);

  // Stuck cleanly onto the front face of the right arm so red rim frames bottom & outer right
  cupGroup.position.set(-0.012, 0.088, 0.165);
  cupGroup.rotation.set(0.20, 0.0, 0.16);

  return { cupGroup, cupMesh, lidMesh, strawMesh, mats: [cupMat, lidMat, strawMat] };
}

/* ---------------- Hard-Edged Ground Shadow ---------------- */
function createGroundShadow() {
  // Matches CSS .shadow (width 469px / 272 = 1.724, centered at -0.013)
  const geo = new THREE.PlaneGeometry(1.80, 1.36);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uSquash: { value: 1.0 } },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform float uSquash;
      varying vec2 vUv;
      #define AA(x, e) smoothstep((e) - max(fwidth(x), 0.006), (e) + max(fwidth(x), 0.006), x)
      void main() {
        vec2 p = (vUv - 0.5) * 2.0 / uSquash;
        float d = length(p);
        vec3 cCore = vec3(0.910, 0.467, 0.306); // #e8774e
        vec3 cMid  = vec3(0.961, 0.596, 0.408); // #f59868
        vec3 cEdge = vec3(0.965, 0.663, 0.463); // #f6a976
        vec3 col = mix(cCore, cMid, smoothstep(0.0, 0.58, d));
        col = mix(col, cEdge, smoothstep(0.58, 0.90, d));
        // Crisp hard-edged ellipse matching CSS .shadow
        float alpha = (1.0 - AA(d, 0.96)) * 0.92;
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'GroundShadow';
  mesh.position.set(-0.015, 0.001, -0.02);
  mesh.renderOrder = -1;
  return mesh;
}

/* ---------------- Main Factory ---------------- */
export function createGlossyJelly(options = {}) {
  const root = new THREE.Group();
  root.name = 'GlossyRedJellyRoot';

  const rig = new THREE.Group();
  rig.name = 'JellyRig';
  root.add(rig);

  const sharedUniforms = {
    uLightLock: { value: options.lightLock === false ? 0.0 : 1.0 },
    uShowCup: { value: options.showCup === false ? 0.0 : 1.0 },
    uRupture: { value: 0.0 },
    uRuptureSeed: { value: 0.0 },
    uVoronoiScale: { value: 2.25 },
    uVoronoiJitter: { value: 1.0 },
    uVoronoiWarp: { value: 0.10 },
    uVoronoiWarpFreq: { value: 4.5 },
    uVoronoiStretchY: { value: 1.30 },
    uSeamRandomness: { value: 0.30 },
    uSeamSplitCurve: { value: 1.25 },
    uSeamRimDark: { value: 1.0 },
    uSeamRimWidth: { value: 0.02 },
    uSeamPinkSheen: { value: 0.30 },
  };

  // Smooth C∞ body + thin outline
  const bodyGeo = buildJellyGeometry();
  const bodyMat = createBodyMaterial(sharedUniforms);
  const bodyMesh = new THREE.Mesh(bodyGeo, bodyMat);
  bodyMesh.name = 'JellyBody';
  bodyMesh.frustumCulled = false;
  rig.add(bodyMesh);

  const outlineMat = createBodyOutlineMaterial();
  const outlineMesh = new THREE.Mesh(bodyGeo, outlineMat);
  outlineMesh.name = 'JellyOutline';
  outlineMesh.frustumCulled = false;
  rig.add(outlineMesh);

  // Sloped-top, rounded-bottom teardrop arms
  const armLPos = new THREE.Vector3(-0.885, 0.795, 0.30);
  const armLRot = new THREE.Euler(0.0, 0.14, 0.18);
  const armRPos = new THREE.Vector3(0.915, 0.795, 0.30);
  const armRRot = new THREE.Euler(0.0, -0.14, -0.18, 'ZYX');

  const leftArmPivot = new THREE.Group();
  leftArmPivot.name = 'LeftArmPivot';
  leftArmPivot.position.copy(armLPos);
  leftArmPivot.rotation.copy(armLRot);
  rig.add(leftArmPivot);

  const leftArmGeo = createTeardropArmGeometry(-1);
  const leftArmMat = createArmMaterial(-1, sharedUniforms);
  const leftArmMesh = new THREE.Mesh(leftArmGeo, leftArmMat);
  leftArmMesh.name = 'LeftArm';
  leftArmMesh.frustumCulled = false;

  const armOutlineMat = createArmOutlineMaterial();
  const leftArmOutline = new THREE.Mesh(leftArmGeo, armOutlineMat);
  leftArmOutline.name = 'LeftArmOutline';
  leftArmOutline.frustumCulled = false;
  leftArmPivot.add(leftArmMesh, leftArmOutline);

  const rightArmPivot = new THREE.Group();
  rightArmPivot.name = 'RightArmPivot';
  rightArmPivot.position.copy(armRPos);
  rightArmPivot.rotation.copy(armRRot);
  rig.add(rightArmPivot);

  const rightArmGeo = createTeardropArmGeometry(1);
  const rightArmMat = createArmMaterial(1, sharedUniforms);
  const rightArmMesh = new THREE.Mesh(rightArmGeo, rightArmMat);
  rightArmMesh.name = 'RightArm';
  rightArmMesh.frustumCulled = false;

  const rightArmOutline = new THREE.Mesh(rightArmGeo, armOutlineMat);
  rightArmOutline.name = 'RightArmOutline';
  rightArmOutline.frustumCulled = false;
  rightArmPivot.add(rightArmMesh, rightArmOutline);

  // Cup stuck cleanly on the front of the right arm
  const { cupGroup, cupMesh, lidMesh, strawMesh, mats: cupMats } = createCupParts(sharedUniforms);
  const cupPos = cupGroup.position.clone();
  const cupRot = cupGroup.rotation.clone();
  rightArmPivot.add(cupGroup);

  // Eyes (shallow conformed oval domes nestled into front chest/face)
  const eyeGeo = new THREE.SphereGeometry(1, 36, 28);
  const leftEyeMat = createEyeMaterial(-1, sharedUniforms);
  const rightEyeMat = createEyeMaterial(1, sharedUniforms);

  const defaultEyeLPos = new THREE.Vector3(-0.164, 0.836, 0.865);
  const defaultEyeLScale = new THREE.Vector3(0.162, 0.234, 0.068);
  const defaultEyeLRot = new THREE.Euler(-0.04, -0.13, 0.026);
  const defaultEyeRPos = new THREE.Vector3(0.214, 0.836, 0.865);
  const defaultEyeRScale = new THREE.Vector3(0.158, 0.234, 0.068);
  const defaultEyeRRot = new THREE.Euler(-0.04, 0.15, -0.026);

  const eyeL = new THREE.Mesh(eyeGeo, leftEyeMat);
  eyeL.name = 'EyeLeft';
  eyeL.position.copy(defaultEyeLPos);
  eyeL.scale.copy(defaultEyeLScale);
  eyeL.rotation.copy(defaultEyeLRot);
  eyeL.frustumCulled = false;

  const eyeR = new THREE.Mesh(eyeGeo, rightEyeMat);
  eyeR.name = 'EyeRight';
  eyeR.position.copy(defaultEyeRPos);
  eyeR.scale.copy(defaultEyeRScale);
  eyeR.rotation.copy(defaultEyeRRot);
  eyeR.frustumCulled = false;

  rig.add(eyeL, eyeR);

  const defaultTransforms = {
    armLPos: armLPos.clone(),
    armLRot: armLRot.clone(),
    armLQuat: new THREE.Quaternion().setFromEuler(armLRot),
    armRPos: armRPos.clone(),
    armRRot: armRRot.clone(),
    armRQuat: new THREE.Quaternion().setFromEuler(armRRot),
    eyeLPos: defaultEyeLPos.clone(),
    eyeLRot: defaultEyeLRot.clone(),
    eyeLQuat: new THREE.Quaternion().setFromEuler(defaultEyeLRot),
    eyeLScale: defaultEyeLScale.clone(),
    eyeRPos: defaultEyeRPos.clone(),
    eyeRRot: defaultEyeRRot.clone(),
    eyeRQuat: new THREE.Quaternion().setFromEuler(defaultEyeRRot),
    eyeRScale: defaultEyeRScale.clone(),
    cupPos: cupPos.clone(),
    cupRot: cupRot.clone(),
    cupQuat: new THREE.Quaternion().setFromEuler(cupRot),
  };

  const sampleBodyFront = createBodySurfaceSampler();
  const faceExtras = createFaceExtras(sharedUniforms, sampleBodyFront, defaultTransforms);
  rig.add(
    faceExtras.browGroup,
    faceExtras.mouthGroup,
    faceExtras.eyeOverlayL,
    faceExtras.eyeOverlayR,
  );
  defaultTransforms.browAnchorPos = faceExtras.browAnchorPos.clone();
  defaultTransforms.mouthAnchorPos = faceExtras.mouthAnchorPos.clone();

  // Ground contact shadow
  const shadowMesh = createGroundShadow();
  root.add(shadowMesh);

  let currentMode = 'ref';
  let currentExpr = 'normal';
  let currentRenderMode = 'glossy';
  let eyePopPoint = 0.45;
  let faceExtrasEnabled = true;

  function setRuptureParams(patch = {}) {
    if (patch.voronoiScale !== undefined) sharedUniforms.uVoronoiScale.value = patch.voronoiScale;
    if (patch.voronoiJitter !== undefined) sharedUniforms.uVoronoiJitter.value = patch.voronoiJitter;
    if (patch.voronoiWarp !== undefined) sharedUniforms.uVoronoiWarp.value = patch.voronoiWarp;
    if (patch.voronoiWarpFreq !== undefined) sharedUniforms.uVoronoiWarpFreq.value = patch.voronoiWarpFreq;
    if (patch.voronoiStretchY !== undefined) sharedUniforms.uVoronoiStretchY.value = patch.voronoiStretchY;
    if (patch.seamRandomness !== undefined) sharedUniforms.uSeamRandomness.value = patch.seamRandomness;
    if (patch.seamSplitCurve !== undefined) sharedUniforms.uSeamSplitCurve.value = patch.seamSplitCurve;
    if (patch.seamRimDark !== undefined) sharedUniforms.uSeamRimDark.value = patch.seamRimDark;
    if (patch.seamRimWidth !== undefined) sharedUniforms.uSeamRimWidth.value = patch.seamRimWidth;
    if (patch.seamPinkSheen !== undefined) sharedUniforms.uSeamPinkSheen.value = patch.seamPinkSheen;
    if (patch.eyePopPoint !== undefined) {
      eyePopPoint = Math.max(0.15, Math.min(1.0, patch.eyePopPoint));
      if (sharedUniforms.uRupture.value > 0.001) {
        setRupture(sharedUniforms.uRupture.value);
      }
    }
  }

  function setRupture(amount = 0, seed = undefined) {
    const r = Math.max(0, Math.min(1, amount));
    sharedUniforms.uRupture.value = r;
    if (seed !== undefined) sharedUniforms.uRuptureSeed.value = seed;

    const showOutlines = r <= 0.12 && currentRenderMode === 'glossy';
    outlineMesh.visible = showOutlines;
    leftArmOutline.visible = showOutlines;
    rightArmOutline.visible = showOutlines;

    const eyeStart = Math.max(0.05, eyePopPoint - 0.30);
    if (r > eyeStart) {
      const t = Math.max(0, Math.min(1, (r - eyeStart) / Math.max(0.05, eyePopPoint - eyeStart)));
      const ss = t * t * (3 - 2 * t);
      const eyeShrink = 1 - ss;
      setExpression(currentExpr);
      eyeL.scale.multiplyScalar(eyeShrink);
      eyeR.scale.multiplyScalar(eyeShrink);
      faceExtras.browGroup.scale.setScalar(eyeShrink);
      faceExtras.mouthGroup.scale.setScalar(eyeShrink);
      faceExtras.eyeOverlayL.scale.setScalar(eyeShrink);
      faceExtras.eyeOverlayR.scale.setScalar(eyeShrink);
      const keepVisible = r < eyePopPoint;
      if (!keepVisible) {
        eyeL.visible = false;
        eyeR.visible = false;
      }
      faceExtras.browGroup.visible = keepVisible;
      faceExtras.mouthGroup.visible = keepVisible;
      faceExtras.eyeOverlayL.visible = keepVisible;
      faceExtras.eyeOverlayR.visible = keepVisible;
    } else {
      setExpression(currentExpr);
      faceExtras.browGroup.visible = true;
      faceExtras.mouthGroup.visible = true;
      faceExtras.eyeOverlayL.visible = true;
      faceExtras.eyeOverlayR.visible = true;
    }

    if (r > 0.001) {
      shadowMesh.material.uniforms.uSquash.value = Math.max(0.01, 1.0 - r * 1.05);
      shadowMesh.visible = r < 0.92;
    } else {
      shadowMesh.visible = rig.visible;
    }
  }

  function applyEyeSpec(eyeMesh, eyeMat, baseScale, spec = {}) {
    const sc = spec.scale ?? [1, 1, 1];
    eyeMesh.scale.set(
      baseScale.x * (sc[0] ?? 1),
      baseScale.y * (sc[1] ?? 1),
      baseScale.z * (sc[2] ?? 1),
    );
    eyeMat.uniforms.uPupilScale.value = spec.pupilScale ?? 1.0;
    eyeMat.uniforms.uLidTop.value = spec.lidTop ?? 0;
    eyeMat.uniforms.uLidTopSlope.value = spec.lidTopSlope ?? 0;
    eyeMat.uniforms.uLidBot.value = spec.lidBot ?? 0;
    eyeMat.uniforms.uLidBotCurve.value = spec.lidBotCurve ?? 0;
    eyeMat.uniforms.uPupilMode.value = spec.pupilMode ?? 0;
    const po = spec.pupilOffset ?? [0, 0];
    eyeMat.uniforms.uPupilOffset.value.set(po[0] ?? 0, po[1] ?? 0);
    eyeMat.uniforms.uSparkle.value = spec.sparkle ?? 0;
    eyeMat.uniforms.uVeinTint.value = spec.veinTint ?? 0;
    eyeMat.uniforms.uUnderBag.value = spec.underBag ?? 0;
  }

  function applyBrowSpec(browMesh, basePos, spec) {
    if (!spec || !faceExtrasEnabled) {
      browMesh.visible = false;
      return;
    }
    browMesh.visible = true;
    browMesh.position.set(
      basePos.x + (spec.x ?? 0),
      basePos.y + (spec.y ?? 0),
      basePos.z + (spec.z ?? 0),
    );
    browMesh.rotation.set(0, 0, spec.rz ?? 0);
    browMesh.scale.set(spec.sx ?? 1, spec.sy ?? 1, 1);
  }

  function setExpression(expr = 'normal') {
    const spec = resolveFaceSpec(expr);
    currentExpr = spec.id;

    faceExtras.browGroup.scale.setScalar(1);
    faceExtras.mouthGroup.scale.setScalar(1);
    faceExtras.eyeOverlayL.scale.setScalar(1);
    faceExtras.eyeOverlayR.scale.setScalar(1);

    const showEyes = !spec.eyesHidden;
    eyeL.visible = showEyes;
    eyeR.visible = showEyes;
    applyEyeSpec(eyeL, leftEyeMat, defaultEyeLScale, spec.eyeL);
    applyEyeSpec(eyeR, rightEyeMat, defaultEyeRScale, spec.eyeR);

    // Closed-eye arcs are part of the eyes themselves (always shown even in Eyes Only mode)
    const arcKind = spec.eyeArcs ?? null;
    for (const set of [faceExtras.eyeArcsL, faceExtras.eyeArcsR]) {
      set.joy.visible = arcKind === 'joy';
      set.asleep.visible = arcKind === 'asleep';
      set.wince.visible = arcKind === 'wince';
      set.tearCorner.visible = faceExtrasEnabled && spec.tears === 'corner';
      set.tearStream.visible = faceExtrasEnabled && spec.tears === 'stream';
    }

    applyBrowSpec(faceExtras.browL, faceExtras.browLBase, spec.browL);
    applyBrowSpec(faceExtras.browR, faceExtras.browRBase, spec.browR);
    faceExtras.sweatDrop.visible = faceExtrasEnabled && !!spec.sweat;

    faceExtras.blushL.visible = faceExtrasEnabled && !!spec.blush;
    faceExtras.blushR.visible = faceExtrasEnabled && !!spec.blush;

    for (const [mId, mesh] of Object.entries(faceExtras.mouths)) {
      mesh.visible = faceExtrasEnabled && spec.mouth === mId;
    }
  }

  function setFaceExtrasVisible(visible) {
    faceExtrasEnabled = !!visible;
    setExpression(currentExpr);
  }

  function setFaceTime(t = 0) {
    leftEyeMat.uniforms.uTime.value = t;
    rightEyeMat.uniforms.uTime.value = t;
  }

  function resetSoftBody() {
    const restP = bodyGeo.userData.restPos;
    const restN = bodyGeo.userData.restNor;
    bodyGeo.attributes.position.array.set(restP);
    bodyGeo.attributes.normal.array.set(restN);
    bodyGeo.attributes.aCrater.array.fill(0);
    bodyGeo.attributes.position.needsUpdate = true;
    bodyGeo.attributes.normal.needsUpdate = true;
    bodyGeo.attributes.aCrater.needsUpdate = true;

    rig.visible = true;
    bodyMesh.visible = true;
    outlineMesh.visible = !bodyMat.wireframe && bodyMat.uniforms.uRenderMode.value === 0;
    leftArmPivot.visible = true;
    rightArmPivot.visible = true;
    leftArmPivot.position.copy(defaultTransforms.armLPos);
    rightArmPivot.position.copy(defaultTransforms.armRPos);
    leftArmPivot.rotation.copy(defaultTransforms.armLRot);
    rightArmPivot.rotation.copy(defaultTransforms.armRRot);
    leftArmPivot.scale.setScalar(1);
    rightArmPivot.scale.setScalar(1);

    cupGroup.visible = sharedUniforms.uShowCup.value > 0.5;
    cupGroup.position.copy(defaultTransforms.cupPos);
    cupGroup.rotation.copy(defaultTransforms.cupRot);
    cupGroup.scale.setScalar(1);
    if (cupGroup.parent !== rightArmPivot) rightArmPivot.add(cupGroup);

    eyeL.position.copy(defaultEyeLPos);
    eyeL.rotation.copy(defaultEyeLRot);
    eyeR.position.copy(defaultEyeRPos);
    eyeR.rotation.copy(defaultEyeRRot);
    if (eyeL.parent !== rig) rig.add(eyeL);
    if (eyeR.parent !== rig) rig.add(eyeR);

    faceExtras.browGroup.position.copy(defaultTransforms.browAnchorPos);
    faceExtras.browGroup.rotation.set(0, 0, 0);
    faceExtras.browGroup.scale.setScalar(1);
    faceExtras.browGroup.visible = true;
    faceExtras.mouthGroup.position.copy(defaultTransforms.mouthAnchorPos);
    faceExtras.mouthGroup.rotation.set(0, 0, 0);
    faceExtras.mouthGroup.scale.setScalar(1);
    faceExtras.mouthGroup.visible = true;
    faceExtras.eyeOverlayL.position.copy(defaultEyeLPos);
    faceExtras.eyeOverlayL.rotation.copy(defaultEyeLRot);
    faceExtras.eyeOverlayL.scale.setScalar(1);
    faceExtras.eyeOverlayL.visible = true;
    faceExtras.eyeOverlayR.position.copy(defaultEyeRPos);
    faceExtras.eyeOverlayR.rotation.copy(defaultEyeRRot);
    faceExtras.eyeOverlayR.scale.setScalar(1);
    faceExtras.eyeOverlayR.visible = true;

    setFaceTime(0);
    setExpression('normal');
    setRupture(0);
    leftEyeMat.uniforms.uLook.value.set(0, 0);
    rightEyeMat.uniforms.uLook.value.set(0, 0);
    leftEyeMat.uniforms.uBlink.value = 0;
    rightEyeMat.uniforms.uBlink.value = 0;
    rig.position.set(0, 0, 0);
    rig.rotation.set(0, 0, 0);
    rig.scale.set(1, 1, 1);
    shadowMesh.visible = true;
    shadowMesh.position.set(-0.015, 0.001, -0.02);
    shadowMesh.scale.set(1, 1, 1);
    shadowMesh.material.uniforms.uSquash.value = 1.0;
  }

  function setPose(pose = {}) {
    const px = pose.x ?? 0;
    const py = pose.y ?? 0;
    const pz = pose.z ?? 0;
    const rx = pose.rx ?? 0;
    const ry = pose.ry ?? 0;
    const rz = pose.rz ?? 0;
    const sx = pose.sx ?? 1;
    const sy = pose.sy ?? 1;
    const sz = pose.sz ?? sx;
    rig.position.set(px, py, pz);
    rig.rotation.set(rx, ry, rz);
    rig.scale.set(sx, sy, sz);

    const [lf, lo] = pose.armL ?? [0, 0];
    const [rf, ro] = pose.armR ?? [0, 0];
    leftArmPivot.rotation.set(-lf, 0.14, 0.18 - lo);
    rightArmPivot.rotation.set(-rf, -0.14, -0.18 + ro);

    if (pose.expr) {
      const targetExpr = resolveFaceSpec(pose.expr).id;
      if (targetExpr !== currentExpr) setExpression(targetExpr);
    } else if (currentExpr !== 'normal') {
      setExpression('normal');
    }

    const [lx, ly] = pose.eyeLook ?? [0, 0];
    leftEyeMat.uniforms.uLook.value.set(lx, ly);
    rightEyeMat.uniforms.uLook.value.set(lx, ly);
    const blink = pose.blink ?? 0;
    leftEyeMat.uniforms.uBlink.value = blink;
    rightEyeMat.uniforms.uBlink.value = blink;

    const shScale = (pose.shadowScale ?? Math.max(0.35, 1 - py * 0.25)) * ((sx + sz) * 0.5);
    shadowMesh.position.set(-0.015 + px, 0.001, -0.02 + pz);
    shadowMesh.scale.set(shScale, 1, shScale);
    shadowMesh.material.uniforms.uSquash.value = Math.max(0.35, 1 - py * 0.30);
  }

  function setAnimation(mode, t = 0) {
    currentMode = mode;
    let bob = 0, squash = 0, lean = 0, yaw = 0;
    let lf = 0, lo = 0, rf = 0, ro = 0;
    let blink = 0;
    let lookX = 0, lookY = 0;

    if (mode === 'idle') {
      const b = Math.sin(t * 2.3);
      squash = b * 0.032;
      lo = 0.04 + Math.sin(t * 1.4) * 0.04;
      ro = 0.025 + Math.sin(t * 1.4 + 0.5) * 0.025;
      lf = Math.sin(t * 1.4) * 0.04;
      rf = Math.cos(t * 1.2) * 0.03;
      lookX = Math.sin(t * 0.8) * 0.04;
      lookY = Math.sin(t * 0.5) * 0.02;
      const bt = t % 3.8;
      if (bt < 0.14) blink = Math.sin((bt / 0.14) * Math.PI);
    } else if (mode === 'walk') {
      const s = t * 6.5;
      const p = ((s / Math.PI) % 1 + 1) % 1;
      bob = Math.abs(Math.sin(s)) * 0.18;
      squash = 0.075 * Math.cos(2 * Math.PI * p) + 0.035 * Math.cos(4 * Math.PI * p - 0.7);
      lean = Math.sin(s) * 0.065;
      yaw = Math.sin(s + 0.5) * 0.08;
      lf = Math.sin(s) * 0.35;
      rf = -Math.sin(s) * 0.20;
      lo = 0.10 + Math.abs(Math.sin(s)) * 0.08;
      ro = 0.04 + Math.abs(Math.sin(s)) * 0.04;
    } else if (mode === 'turntable') {
      yaw = t * 0.65;
      squash = Math.sin(t * 2.0) * 0.012;
    }

    rig.position.y = bob;
    rig.rotation.set(0, yaw, lean);
    const sy = 1 - squash;
    const sxz = 1 + squash * 0.65;
    rig.scale.set(sxz, sy, sxz);

    leftArmPivot.rotation.set(-lf, 0.14, 0.18 - lo);
    rightArmPivot.rotation.set(-rf, -0.14, -0.18 + ro);

    leftEyeMat.uniforms.uLook.value.set(lookX, lookY);
    rightEyeMat.uniforms.uLook.value.set(lookX, lookY);
    leftEyeMat.uniforms.uBlink.value = blink;
    rightEyeMat.uniforms.uBlink.value = blink;

    shadowMesh.scale.set(sxz * (1 - bob * 0.28), 1, sxz * (1 - bob * 0.28));
    shadowMesh.material.uniforms.uSquash.value = 1 - bob * 0.35;
  }

  function setRenderMode(mode) {
    currentRenderMode = mode;
    const isWire = mode === 'wire';
    const isClay = mode === 'clay';
    const mInt = isClay ? 1 : 0;
    const showOutlines = !isWire && !isClay && sharedUniforms.uRupture.value <= 0.12;

    bodyMat.uniforms.uRenderMode.value = mInt;
    bodyMat.wireframe = isWire;
    outlineMesh.visible = showOutlines;

    leftArmMat.uniforms.uRenderMode.value = mInt;
    rightArmMat.uniforms.uRenderMode.value = mInt;
    leftArmMat.wireframe = isWire;
    rightArmMat.wireframe = isWire;
    leftArmOutline.visible = showOutlines;
    rightArmOutline.visible = showOutlines;

    leftEyeMat.uniforms.uRenderMode.value = mInt;
    rightEyeMat.uniforms.uRenderMode.value = mInt;
    leftEyeMat.wireframe = isWire;
    rightEyeMat.wireframe = isWire;

    faceExtras.setRenderMode(mInt, isWire);

    for (const m of cupMats) {
      m.uniforms.uRenderMode.value = mInt;
      m.wireframe = isWire;
    }
  }

  function setLightLock(locked) {
    sharedUniforms.uLightLock.value = locked ? 1.0 : 0.0;
  }

  function setShowCup(visible) {
    cupGroup.visible = !!visible;
    sharedUniforms.uShowCup.value = visible ? 1.0 : 0.0;
  }

  function createExportClone() {
    const cloneRoot = new THREE.Group();
    cloneRoot.name = 'GlossyRedJelly';

    const makeEyeTex = sideSign => {
      const S = 256;
      const cv = document.createElement('canvas');
      cv.width = S;
      cv.height = S;
      const ctx = cv.getContext('2d');
      const g = ctx.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0.0, '#fff9f8');
      g.addColorStop(0.65, '#f8eff3');
      g.addColorStop(0.90, '#e6c2d5');
      g.addColorStop(1.0, '#e9a4be');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
      const px = S * (0.5 + (sideSign < 0 ? 0.11 : -0.085));
      const py = S * 0.605;
      ctx.fillStyle = '#0b0103';
      ctx.beginPath();
      ctx.ellipse(px, py, S * 0.11, S * 0.11, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fffdfd';
      ctx.beginPath();
      ctx.ellipse(px - S * 0.035, py - S * 0.048, S * 0.028, S * 0.026, 0, 0, Math.PI * 2);
      ctx.fill();
      const tex = new THREE.CanvasTexture(cv);
      tex.colorSpace = THREE.SRGBColorSpace;
      return tex;
    };

    const jellyExportMat = new THREE.MeshStandardMaterial({
      name: 'GlossyRedJellyBody',
      color: '#ed1637',
      roughness: 0.14,
      metalness: 0.0,
    });
    const bMesh = new THREE.Mesh(bodyGeo.clone(), jellyExportMat);
    bMesh.name = 'JellyBody';
    cloneRoot.add(bMesh);

    const laMesh = new THREE.Mesh(leftArmGeo.clone(), jellyExportMat);
    laMesh.name = 'LeftArm';
    laMesh.position.copy(leftArmPivot.position);
    laMesh.rotation.copy(leftArmPivot.rotation);
    cloneRoot.add(laMesh);

    const raMesh = new THREE.Mesh(rightArmGeo.clone(), jellyExportMat);
    raMesh.name = 'RightArm';
    raMesh.position.copy(rightArmPivot.position);
    raMesh.rotation.copy(rightArmPivot.rotation);
    cloneRoot.add(raMesh);

    const eMeshL = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 28), new THREE.MeshStandardMaterial({
      name: 'EyeLeftMat', map: makeEyeTex(-1), roughness: 0.18,
    }));
    eMeshL.name = 'EyeLeft';
    eMeshL.position.copy(eyeL.position);
    eMeshL.scale.copy(eyeL.scale);
    eMeshL.rotation.copy(eyeL.rotation);

    const eMeshR = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 28), new THREE.MeshStandardMaterial({
      name: 'EyeRightMat', map: makeEyeTex(1), roughness: 0.18,
    }));
    eMeshR.name = 'EyeRight';
    eMeshR.position.copy(eyeR.position);
    eMeshR.scale.copy(eyeR.scale);
    eMeshR.rotation.copy(eyeR.rotation);
    cloneRoot.add(eMeshL, eMeshR);

    if (cupGroup.visible) {
      const cGrp = new THREE.Group();
      cGrp.name = 'DrinkCupGroup';
      const worldCupPos = new THREE.Vector3();
      const worldCupQuat = new THREE.Quaternion();
      cupGroup.updateWorldMatrix(true, false);
      cupGroup.getWorldPosition(worldCupPos);
      cupGroup.getWorldQuaternion(worldCupQuat);
      cGrp.position.copy(worldCupPos);
      cGrp.quaternion.copy(worldCupQuat);

      const cMesh = new THREE.Mesh(cupMesh.geometry.clone(), new THREE.MeshStandardMaterial({
        name: 'LimeCupMat', color: '#8cc22a', roughness: 0.25,
      }));
      cMesh.name = 'CupBody';
      const lMesh = new THREE.Mesh(lidMesh.geometry.clone(), new THREE.MeshStandardMaterial({
        name: 'LimeLidMat', color: '#b8e447', roughness: 0.22,
      }));
      lMesh.name = 'CupLid';
      const sMesh = new THREE.Mesh(strawMesh.geometry.clone(), new THREE.MeshStandardMaterial({
        name: 'PinkStrawMat', color: '#ee6094', roughness: 0.24,
      }));
      sMesh.name = 'CupStraw';
      sMesh.position.copy(strawMesh.position);
      sMesh.rotation.copy(strawMesh.rotation);
      cGrp.add(cMesh, lMesh, sMesh);
      cloneRoot.add(cGrp);
    }

    return cloneRoot;
  }

  function setEyeLook(lx = 0, ly = 0) {
    leftEyeMat.uniforms.uLook.value.set(lx, ly);
    rightEyeMat.uniforms.uLook.value.set(lx, ly);
  }

  function setBlink(blink = 0) {
    leftEyeMat.uniforms.uBlink.value = blink;
    rightEyeMat.uniforms.uBlink.value = blink;
  }

  function dispose() {
    bodyGeo.dispose();
    bodyMat.dispose();
    outlineMat.dispose();
    leftArmGeo.dispose();
    rightArmGeo.dispose();
    leftArmMat.dispose();
    rightArmMat.dispose();
    armOutlineMat.dispose();
    eyeGeo.dispose();
    leftEyeMat.dispose();
    rightEyeMat.dispose();
    faceExtras.dispose();
    cupMesh.geometry.dispose();
    lidMesh.geometry.dispose();
    strawMesh.geometry.dispose();
    cupMats.forEach(m => m.dispose());
    shadowMesh.geometry.dispose();
    shadowMesh.material.dispose();
  }

  return {
    root,
    rig,
    bodyMesh,
    outlineMesh,
    leftArmPivot,
    rightArmPivot,
    leftArmMesh,
    rightArmMesh,
    leftArmOutline,
    rightArmOutline,
    eyes: [eyeL, eyeR],
    leftEyeMat,
    rightEyeMat,
    faceGroups: {
      browGroup: faceExtras.browGroup,
      mouthGroup: faceExtras.mouthGroup,
      eyeOverlayL: faceExtras.eyeOverlayL,
      eyeOverlayR: faceExtras.eyeOverlayR,
    },
    faceExtras,
    cupGroup,
    shadowMesh,
    defaultTransforms,
    uniforms: sharedUniforms,
    get currentMode() { return currentMode; },
    get currentExpr() { return currentExpr; },
    get faceExtrasEnabled() { return faceExtrasEnabled; },
    setAnimation,
    setPose,
    setExpression,
    setFace: setExpression,
    setFaceExtrasVisible,
    setFaceTime,
    setEyeLook,
    setBlink,
    setRupture,
    setRuptureParams,
    resetSoftBody,
    setRenderMode,
    setLightLock,
    setShowCup,
    createExportClone,
    dispose,
  };
}
