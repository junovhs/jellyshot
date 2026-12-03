// Volumetric multi-cluster Shape-Matching XPBD soft-body gelatin solver,
// deterministic hit-clip simulator, and secondary viscoelastic Jell-O jiggle
// built for the approved glossy red jelly model (game/jelly-model.js).
import * as THREE from 'three';

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const clamp01 = x => (x < 0 ? 0 : x > 1 ? 1 : x);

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

function mulberry32(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Polar decomposition rotation extraction (Müller et al. 2016) — zero allocations
const ER_M = new THREE.Matrix4();
const ER_C0 = new THREE.Vector3();
const ER_C1 = new THREE.Vector3();
const ER_C2 = new THREE.Vector3();
const ER_W = new THREE.Vector3();
const ER_T = new THREE.Vector3();
const ER_DQ = new THREE.Quaternion();

function extractRotation(a0, a1, a2, q, iters = 3) {
  for (let k = 0; k < iters; k++) {
    const m = ER_M.makeRotationFromQuaternion(q).elements;
    ER_C0.set(m[0], m[1], m[2]);
    ER_C1.set(m[4], m[5], m[6]);
    ER_C2.set(m[8], m[9], m[10]);

    ER_W.set(0, 0, 0);
    let d = 0;
    ER_W.add(ER_T.copy(ER_C0).cross(a0)); d += ER_C0.dot(a0);
    ER_W.add(ER_T.copy(ER_C1).cross(a1)); d += ER_C1.dot(a1);
    ER_W.add(ER_T.copy(ER_C2).cross(a2)); d += ER_C2.dot(a2);

    const invD = 1 / (Math.abs(d) + 1e-9);
    ER_W.multiplyScalar(invD);
    const ang = ER_W.length();
    if (ang < 1e-8) break;
    ER_DQ.setFromAxisAngle(ER_W.multiplyScalar(1 / ang), ang);
    q.premultiply(ER_DQ).normalize();
  }
  return q;
}

function bindPoints(pts, n, x0, np) {
  const idx = new Uint8Array(n * 4);
  const w = new Float32Array(n * 4);
  const off = new Float32Array(n * 12);
  const dists = new Float32Array(np);

  for (let i = 0; i < n; i++) {
    const px = pts[i * 3];
    const py = pts[i * 3 + 1];
    const pz = pts[i * 3 + 2];

    const near0 = [-1, -1, -1, -1];
    const nd0 = [1e9, 1e9, 1e9, 1e9];

    for (let k = 0; k < np; k++) {
      const dd = Math.hypot(px - x0[k * 3], py - x0[k * 3 + 1], pz - x0[k * 3 + 2]);
      dists[k] = dd;
      if (dd < nd0[3]) {
        let t = 3;
        while (t > 0 && dd < nd0[t - 1]) {
          nd0[t] = nd0[t - 1];
          near0[t] = near0[t - 1];
          t--;
        }
        nd0[t] = dd;
        near0[t] = k;
      }
    }

    let sum = 0;
    for (let t = 0; t < 4; t++) {
      const k = near0[t];
      const ww = 1 / Math.pow(dists[k] + 0.03, 2);
      idx[i * 4 + t] = k;
      w[i * 4 + t] = ww;
      sum += ww;
      off[i * 12 + t * 3] = px - x0[k * 3];
      off[i * 12 + t * 3 + 1] = py - x0[k * 3 + 1];
      off[i * 12 + t * 3 + 2] = pz - x0[k * 3 + 2];
    }
    const invSum = 1 / (sum || 1);
    for (let t = 0; t < 4; t++) w[i * 4 + t] *= invSum;
  }

  return { idx, w, off };
}

/* ---------------- Precomputed Volumetric Template (Once per Model) ---------------- */
export function createSoftBodyTemplate(jellyOrGeo, defaultTransforms) {
  const bodyGeo = jellyOrGeo.bodyMesh ? jellyOrGeo.bodyMesh.geometry : jellyOrGeo;
  const dt = defaultTransforms || jellyOrGeo.defaultTransforms;
  if (bodyGeo.userData.softTemplate) return bodyGeo.userData.softTemplate;

  const restPos = bodyGeo.userData.restPos;
  const restNor = bodyGeo.userData.restNor;
  const n = restPos.length / 3;
  const bodyH = 1.75;
  const comY = 0.78;

  // Farthest-point sampling of 42 surface particles + 6 internal core spine particles = 48
  const NS = 42;
  const particles = [];
  const dmin = new Float32Array(n).fill(1e9);
  let cur = 0;
  for (let s = 0; s < NS; s++) {
    particles.push([restPos[cur * 3], restPos[cur * 3 + 1], restPos[cur * 3 + 2]]);
    let best = 0;
    let bd = -1;
    const sx = particles[s][0], sy = particles[s][1], sz = particles[s][2];
    for (let i = 0; i < n; i++) {
      const dx = restPos[i * 3] - sx;
      const dy = restPos[i * 3 + 1] - sy;
      const dz = restPos[i * 3 + 2] - sz;
      const dd = dx * dx + dy * dy + dz * dz;
      if (dd < dmin[i]) dmin[i] = dd;
      if (dmin[i] > bd) {
        bd = dmin[i];
        best = i;
      }
    }
    cur = best;
  }
  for (let k = 0; k < 6; k++) {
    particles.push([0, 0.22 + k * 0.26, 0]);
  }

  const np = particles.length;
  const x0 = new Float32Array(np * 3);
  for (let k = 0; k < np; k++) {
    x0[k * 3] = particles[k][0];
    x0[k * 3 + 1] = particles[k][1];
    x0[k * 3 + 2] = particles[k][2];
  }

  // Rest center & average radial spread (for pancake volume conservation)
  let cx0 = 0, cy0 = 0, cz0 = 0;
  for (let k = 0; k < np; k++) {
    cx0 += x0[k * 3];
    cy0 += x0[k * 3 + 1];
    cz0 += x0[k * 3 + 2];
  }
  cx0 /= np;
  cy0 /= np;
  cz0 /= np;

  let restSpread = 0;
  for (let k = 0; k < np; k++) {
    restSpread += Math.hypot(x0[k * 3] - cx0, x0[k * 3 + 2] - cz0);
  }
  restSpread /= np;

  // Build overlapping shape-matching clusters
  const RC = 1.02;
  const clusters = [];
  for (let i = 0; i < np; i++) {
    let r = RC;
    let m = [];
    for (let pass = 0; pass < 3; pass++) {
      m = [];
      for (let k = 0; k < np; k++) {
        const d = Math.hypot(x0[i * 3] - x0[k * 3], x0[i * 3 + 1] - x0[k * 3 + 1], x0[i * 3 + 2] - x0[k * 3 + 2]);
        if (d < r) m.push(k);
      }
      if (m.length >= 6) break;
      r *= 1.25;
    }
    const c = [0, 0, 0];
    for (const k of m) {
      c[0] += x0[k * 3] / m.length;
      c[1] += x0[k * 3 + 1] / m.length;
      c[2] += x0[k * 3 + 2] / m.length;
    }
    const q = new Float32Array(m.length * 3);
    for (let t = 0; t < m.length; t++) {
      const k = m[t];
      q[t * 3] = x0[k * 3] - c[0];
      q[t * 3 + 1] = x0[k * 3 + 1] - c[1];
      q[t * 3 + 2] = x0[k * 3 + 2] - c[2];
    }
    clusters.push({ m, q });
  }

  const bodySkin = bindPoints(restPos, n, x0, np);

  const hasFaceAnchors = !!(dt.browAnchorPos && dt.mouthAnchorPos);
  const attPts = hasFaceAnchors
    ? new Float32Array([
        dt.armLPos.x, dt.armLPos.y, dt.armLPos.z,
        dt.armRPos.x, dt.armRPos.y, dt.armRPos.z,
        dt.eyeLPos.x, dt.eyeLPos.y, dt.eyeLPos.z,
        dt.eyeRPos.x, dt.eyeRPos.y, dt.eyeRPos.z,
        dt.browAnchorPos.x, dt.browAnchorPos.y, dt.browAnchorPos.z,
        dt.mouthAnchorPos.x, dt.mouthAnchorPos.y, dt.mouthAnchorPos.z,
      ])
    : new Float32Array([
        dt.armLPos.x, dt.armLPos.y, dt.armLPos.z,
        dt.armRPos.x, dt.armRPos.y, dt.armRPos.z,
        dt.eyeLPos.x, dt.eyeLPos.y, dt.eyeLPos.z,
        dt.eyeRPos.x, dt.eyeRPos.y, dt.eyeRPos.z,
      ]);
  const attSkin = bindPoints(attPts, hasFaceAnchors ? 6 : 4, x0, np);

  const tpl = {
    n,
    np,
    bodyH,
    comY,
    restSpread,
    restCen: new THREE.Vector3(0, comY, 0),
    restPos,
    restNor,
    indexArr: bodyGeo.index.array,
    x0,
    cx0,
    cy0,
    cz0,
    clusters,
    bodySkin,
    attSkin,
    hasFaceAnchors,
    defaultTransforms: dt,
  };
  bodyGeo.userData.softTemplate = tpl;
  return tpl;
}

/* ---------------- Live Volumetric Soft-Body Gelatin Instance ---------------- */
export function createSoftBodyInstance(template, initialParams = {}) {
  const { n, np, x0, clusters, restPos, restNor, bodySkin, indexArr } = template;

  const params = {
    ...OFFICIAL_PHYSICS_PARAMS,
    wallZ: -3.55,
    ...initialParams,
  };

  let rand = mulberry32(initialParams.seed ?? 4201);

  const x = new Float32Array(np * 3);
  const px = new Float32Array(np * 3);
  const v = new Float32Array(np * 3);
  const clRots = Array.from({ length: clusters.length }, () => new THREE.Quaternion());
  const rotMats = new Float32Array(clusters.length * 9);

  const dent = new Float32Array(n * 3);
  const wb = new Float32Array(n);
  const craterMask = new Float32Array(n);
  const restN = new Float32Array(n * 3);
  const skinOff = new Float32Array(n * 12);

  // Zero-allocation step scratch buffers
  const acc = new Float32Array(np * 3);
  const cnt = new Uint16Array(np);
  const preVy = new Float32Array(np);
  const hitFloor = new Uint8Array(np);
  const a0 = new THREE.Vector3();
  const a1 = new THREE.Vector3();
  const a2 = new THREE.Vector3();
  const cTmp = new THREE.Vector3();
  const tTmp = new THREE.Vector3();

  // Secondary spring-damper arm lag
  const armLagL = { x: 0, vx: 0, z: 0, vz: 0 };
  const armLagR = { x: 0, vx: 0, z: 0, vz: 0 };
  let prevArmVelL = new THREE.Vector3();
  let prevArmVelR = new THREE.Vector3();

  const state = {
    craters: [],
    shock: 0,
    swell: 0,
    dazePh: 0,
    landed: false,
    airTime: 0,
    bounceCooldown: 0,
    wallCooldown: 0,
    sleepTimer: 0,
    asleep: false,
    active: false,
    expr: 'normal',
  };

  function reset(seed) {
    if (seed !== undefined) rand = mulberry32(seed);
    x.set(x0);
    px.set(x0);
    v.fill(0);
    for (let i = 0; i < clRots.length; i++) clRots[i].identity();
    dent.fill(0);
    wb.fill(0);
    craterMask.fill(0);
    restN.set(restNor);
    skinOff.set(bodySkin.off);
    armLagL.x = armLagL.vx = armLagL.z = armLagL.vz = 0;
    armLagR.x = armLagR.vx = armLagR.z = armLagR.vz = 0;
    prevArmVelL.set(0, 0, 0);
    prevArmVelR.set(0, 0, 0);

    state.craters.length = 0;
    state.shock = 0;
    state.swell = 0;
    state.dazePh = 0;
    state.landed = false;
    state.airTime = 0;
    state.bounceCooldown = 0;
    state.wallCooldown = 0;
    state.sleepTimer = 0;
    state.asleep = false;
    state.active = false;
    state.expr = 'normal';
  }

  reset(initialParams.seed ?? 4201);

  function computeCentroid(out) {
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < np; k++) {
      cx += x[k * 3];
      cy += x[k * 3 + 1];
      cz += x[k * 3 + 2];
    }
    const inv = 1 / np;
    out[0] = cx * inv;
    out[1] = cy * inv;
    out[2] = cz * inv;
    return out;
  }

  function step(dt, callbacks = null) {
    if (dt <= 0) return;
    const hStep = clamp(dt, 1e-4, 0.04);
    const SUB = 4;
    const h = hStep / SUB;
    const G = -18.5;

    state.shock = Math.max(0, state.shock - hStep * 7.5);
    state.dazePh += hStep * 6.2;
    state.bounceCooldown = Math.max(0, state.bounceCooldown - hStep);
    state.wallCooldown = Math.max(0, state.wallCooldown - hStep);

    if (state.asleep && state.swell <= 0.001) return;

    state.airTime += hStep;
    const bounce = clamp(params.bounciness, 0, 0.85);
    const friction = clamp(params.friction, 0.05, 0.98);
    const fmBase = clamp(params.firmness, 0.06, 0.58);
    const damp = Math.exp(-clamp(params.jiggleDamping, 0.05, 2.5) * h);
    const wallZ = params.wallZ ?? -3.55;

    for (let s = 0; s < SUB; s++) {
      let maxFloorImp = 0;
      let floorContacts = 0;
      let wallImp = 0;
      let wallSumX = 0, wallSumY = 0, wallCount = 0;

      for (let k = 0; k < np; k++) {
        v[k * 3 + 1] += G * h;
        px[k * 3] = x[k * 3] + v[k * 3] * h;
        px[k * 3 + 1] = x[k * 3 + 1] + v[k * 3 + 1] * h;
        px[k * 3 + 2] = x[k * 3 + 2] + v[k * 3 + 2] * h;

        hitFloor[k] = 0;
        preVy[k] = v[k * 3 + 1];

        if (px[k * 3 + 1] < 0) {
          px[k * 3 + 1] = 0;
          hitFloor[k] = 1;
          floorContacts++;
          if (-v[k * 3 + 1] > maxFloorImp) maxFloorImp = -v[k * 3 + 1];
          const slideKeep = Math.max(0.25, 1.0 - friction * 0.45);
          px[k * 3] = x[k * 3] + (px[k * 3] - x[k * 3]) * slideKeep;
          px[k * 3 + 2] = x[k * 3 + 2] + (px[k * 3 + 2] - x[k * 3 + 2]) * slideKeep;
        }

        if (params.backWall && px[k * 3 + 2] < wallZ) {
          const vz = v[k * 3 + 2];
          if (vz < 0) {
            wallImp = Math.max(wallImp, -vz);
            wallSumX += px[k * 3];
            wallSumY += px[k * 3 + 1];
            wallCount++;
          }
          px[k * 3 + 2] = wallZ;
          // Sticky-gelatin slide along wall face
          px[k * 3] = x[k * 3] + (px[k * 3] - x[k * 3]) * 0.72;
          px[k * 3 + 1] = x[k * 3 + 1] + (px[k * 3 + 1] - x[k * 3 + 1]) * 0.68;
        }
      }

      // Compute centroid of predicted positions for pancake volume conservation
      let pcx = 0, pcy = 0, pcz = 0;
      for (let k = 0; k < np; k++) {
        pcx += px[k * 3];
        pcy += px[k * 3 + 1];
        pcz += px[k * 3 + 2];
      }
      pcx /= np;
      pcy /= np;
      pcz /= np;

      // Multi-cluster polar decomposition shape matching
      acc.fill(0);
      cnt.fill(0);
      for (let ci = 0; ci < clusters.length; ci++) {
        const cl = clusters[ci];
        const m = cl.m;
        const ml = m.length;
        cTmp.set(0, 0, 0);
        for (let t = 0; t < ml; t++) {
          const k = m[t];
          cTmp.x += px[k * 3];
          cTmp.y += px[k * 3 + 1];
          cTmp.z += px[k * 3 + 2];
        }
        cTmp.multiplyScalar(1 / ml);

        a0.set(0, 0, 0);
        a1.set(0, 0, 0);
        a2.set(0, 0, 0);
        for (let t = 0; t < ml; t++) {
          const k = m[t];
          const dx = px[k * 3] - cTmp.x;
          const dy = px[k * 3 + 1] - cTmp.y;
          const dz = px[k * 3 + 2] - cTmp.z;
          const qx = cl.q[t * 3];
          const qy = cl.q[t * 3 + 1];
          const qz = cl.q[t * 3 + 2];
          a0.x += dx * qx; a0.y += dy * qx; a0.z += dz * qx;
          a1.x += dx * qy; a1.y += dy * qy; a1.z += dz * qy;
          a2.x += dx * qz; a2.y += dy * qz; a2.z += dz * qz;
        }

        const qRot = clRots[ci];
        extractRotation(a0, a1, a2, qRot, 2);

        for (let t = 0; t < ml; t++) {
          const k = m[t];
          tTmp.set(cl.q[t * 3], cl.q[t * 3 + 1], cl.q[t * 3 + 2]).applyQuaternion(qRot).add(cTmp);
          acc[k * 3] += tTmp.x - px[k * 3];
          acc[k * 3 + 1] += tTmp.y - px[k * 3 + 1];
          acc[k * 3 + 2] += tTmp.z - px[k * 3 + 2];
          cnt[k]++;
        }
      }

      // Slightly softer stiffness on landing impact so belly pancakes and jiggles
      const landedSoft = floorContacts > 2 ? 0.78 : 1.0;
      const fm = fmBase * landedSoft;
      for (let k = 0; k < np; k++) {
        const invC = 1 / (cnt[k] || 1);
        px[k * 3] += fm * acc[k * 3] * invC;
        px[k * 3 + 1] += fm * acc[k * 3 + 1] * invC;
        px[k * 3 + 2] += fm * acc[k * 3 + 2] * invC;
      }

      // Volume-preserving pancake radial flare when compressed near floor or wall
      if (pcy < 0.68 && floorContacts > 0) {
        const comp = clamp01((0.68 - pcy) / 0.45);
        const flare = 1.0 + comp * 0.045 * (1.0 - fmBase * 0.9);
        for (let k = 0; k < np; k++) {
          px[k * 3] = pcx + (px[k * 3] - pcx) * flare;
          px[k * 3 + 2] = pcz + (px[k * 3 + 2] - pcz) * flare;
        }
      }
      if (params.backWall && wallCount > 2) {
        const wallY = wallSumY / wallCount;
        const wallX = wallSumX / wallCount;
        for (let k = 0; k < np; k++) {
          if (px[k * 3 + 2] < wallZ + 0.35) {
            px[k * 3] = wallX + (px[k * 3] - wallX) * 1.018;
            px[k * 3 + 1] = wallY + (px[k * 3 + 1] - wallY) * 1.018;
          }
        }
      }

      // Re-clamp & update velocity with gelatin damping and elastic bounce
      const invH = 1 / h;
      const onSandSlide = floorContacts > 2 && pcy < 0.72
        ? Math.exp(-friction * 3.8 * h)
        : 1.0;

      for (let k = 0; k < np; k++) {
        if (px[k * 3 + 1] < 0) px[k * 3 + 1] = 0;
        if (params.backWall && px[k * 3 + 2] < wallZ) px[k * 3 + 2] = wallZ;

        v[k * 3] = (px[k * 3] - x[k * 3]) * invH * damp * onSandSlide;
        v[k * 3 + 1] = (px[k * 3 + 1] - x[k * 3 + 1]) * invH * damp;
        v[k * 3 + 2] = (px[k * 3 + 2] - x[k * 3 + 2]) * invH * damp * onSandSlide;

        if (hitFloor[k] && preVy[k] < -1.1) {
          const rebound = -preVy[k] * bounce * 0.72;
          if (v[k * 3 + 1] < rebound) v[k * 3 + 1] = rebound;
          // Radial pancake push on impact
          const rx = px[k * 3] - pcx;
          const rz = px[k * 3 + 2] - pcz;
          const rl = Math.hypot(rx, rz) || 1;
          const splatKick = Math.min(2.6, -preVy[k] * 0.14);
          v[k * 3] += (rx / rl) * splatKick;
          v[k * 3 + 2] += (rz / rl) * splatKick;
        }
        x[k * 3] = px[k * 3];
        x[k * 3 + 1] = px[k * 3 + 1];
        x[k * 3 + 2] = px[k * 3 + 2];
      }

      if (maxFloorImp > 2.2 && state.bounceCooldown <= 0 && callbacks?.onFloorImpact) {
        state.bounceCooldown = 0.14;
        callbacks.onFloorImpact(pcx, pcz, maxFloorImp);
      }
      if (wallImp > 2.5 && state.wallCooldown <= 0 && callbacks?.onWallImpact) {
        state.wallCooldown = 0.18;
        callbacks.onWallImpact(wallSumX / (wallCount || 1), wallSumY / (wallCount || 1), wallZ, wallImp);
      }
    }

    // Floppy arm secondary springs driven by shoulder acceleration
    const kArmL = template.attSkin.idx[0];
    const kArmR = template.attSkin.idx[4];
    const axL = (v[kArmL * 3] - prevArmVelL.x) / hStep;
    const ayL = (v[kArmL * 3 + 1] - prevArmVelL.y) / hStep;
    const azL = (v[kArmL * 3 + 2] - prevArmVelL.z) / hStep;
    prevArmVelL.set(v[kArmL * 3], v[kArmL * 3 + 1], v[kArmL * 3 + 2]);

    const axR = (v[kArmR * 3] - prevArmVelR.x) / hStep;
    const ayR = (v[kArmR * 3 + 1] - prevArmVelR.y) / hStep;
    const azR = (v[kArmR * 3 + 2] - prevArmVelR.z) / hStep;
    prevArmVelR.set(v[kArmR * 3], v[kArmR * 3 + 1], v[kArmR * 3 + 2]);

    const armStiff = 115;
    const armDamp = 6.8;
    const stepArm = (lag, fx, fz) => {
      lag.vx += (fx - armStiff * lag.x - armDamp * lag.vx) * hStep;
      lag.vz += (fz - armStiff * lag.z - armDamp * lag.vz) * hStep;
      lag.x = clamp(lag.x + lag.vx * hStep, -0.95, 0.95);
      lag.z = clamp(lag.z + lag.vz * hStep, -0.95, 0.95);
    };
    stepArm(armLagL, -azL * 0.045, clamp((ayL - axL * 0.6) * 0.042, -35, 35));
    stepArm(armLagR, -azR * 0.045, clamp((-ayR - axR * 0.6) * 0.042, -35, 35));

    // Track speed for auto-sleep
    let maxVelSq = 0;
    for (let k = 0; k < np; k++) {
      const s2 = v[k * 3] * v[k * 3] + v[k * 3 + 1] * v[k * 3 + 1] + v[k * 3 + 2] * v[k * 3 + 2];
      if (s2 > maxVelSq) maxVelSq = s2;
    }
    const maxArmVel = Math.max(Math.abs(armLagL.vx), Math.abs(armLagL.vz), Math.abs(armLagR.vx), Math.abs(armLagR.vz));
    if (maxVelSq < 0.008 && maxArmVel < 0.05 && state.swell <= 0.001) {
      state.sleepTimer += hStep;
      if (state.sleepTimer > 0.65) {
        state.asleep = true;
        state.active = false;
      }
    } else {
      state.sleepTimer = 0;
    }
  }

  function nearestRestVertex(worldPoint, currentPositions = null) {
    const pos = currentPositions || restPos;
    let bd = 1e9;
    let bi = 0;
    const px = worldPoint.x, py = worldPoint.y, pz = worldPoint.z;
    for (let i = 0; i < n; i += 2) {
      const dx = pos[i * 3] - px;
      const dy = pos[i * 3 + 1] - py;
      const dz = pos[i * 3 + 2] - pz;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    return bi;
  }

  function applyCraterAtVertex(iE, dirWorld, craterScale = 1.0) {
    const cScale = (params.craterSize / 0.44) * craterScale;
    if (cScale <= 0.01) return;

    const Erx = restPos[iE * 3];
    const Ery = restPos[iE * 3 + 1];
    const Erz = restPos[iE * 3 + 2];

    // Convert impact direction into primary cluster rest frame
    const kMain = bodySkin.idx[iE * 4];
    const invQ = clRots[kMain].clone().invert();
    const into = dirWorld.clone().applyQuaternion(invQ).normalize();

    const rc = 0.44 * cScale;
    const depth = 0.34 * cScale;

    for (let i = 0; i < n; i++) {
      const rx = restPos[i * 3];
      const ry = restPos[i * 3 + 1];
      const rz = restPos[i * 3 + 2];
      const d = Math.hypot(rx - Erx, ry - Ery, rz - Erz);
      if (d > rc * 1.35) continue;

      const u = Math.min(1, d / rc);
      const f = u < 1 ? (1 - u * u) * (1 - u * u) : 0;
      const rim = clamp01((1.35 - d / rc) / 0.55);
      if (rim > wb[i]) wb[i] = rim;

      if (f > 0) {
        const curX = rx + dent[i * 3];
        const curY = ry + dent[i * 3 + 1];
        const curZ = rz + dent[i * 3 + 2];
        const toCen = (0 - curX) * into.x + (template.comY - curY) * into.y + (0 - curZ) * into.z;
        const maxStep = Math.max(0, toCen + template.bodyH * 0.08);
        const kAmt = Math.min(depth * f, maxStep);
        const dkx = into.x * kAmt;
        const dky = into.y * kAmt;
        const dkz = into.z * kAmt;
        dent[i * 3] += dkx;
        dent[i * 3 + 1] += dky;
        dent[i * 3 + 2] += dkz;
        for (let t = 0; t < 4; t++) {
          skinOff[i * 12 + t * 3] += dkx;
          skinOff[i * 12 + t * 3 + 1] += dky;
          skinOff[i * 12 + t * 3 + 2] += dkz;
        }
        craterMask[i] = Math.min(1, Math.max(craterMask[i], f * 1.15));
      }
    }

    // 2-pass smoothed normals around scoop lip (computed once on impact, not every frame)
    const tmpGeo = new THREE.BufferGeometry();
    const dp = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) dp[i] = restPos[i] + dent[i];
    tmpGeo.setAttribute('position', new THREE.BufferAttribute(dp, 3));
    tmpGeo.setIndex(Array.from(indexArr));
    tmpGeo.computeVertexNormals();
    let smoothN = new Float32Array(tmpGeo.attributes.normal.array);

    for (let pass = 0; pass < 2; pass++) {
      const accN = new Float32Array(n * 3);
      for (let t = 0; t < indexArr.length; t += 3) {
        const i0 = indexArr[t], i1 = indexArr[t + 1], i2 = indexArr[t + 2];
        for (let a = 0; a < 3; a++) {
          const avg = smoothN[i0 * 3 + a] + smoothN[i1 * 3 + a] + smoothN[i2 * 3 + a];
          accN[i0 * 3 + a] += avg;
          accN[i1 * 3 + a] += avg;
          accN[i2 * 3 + a] += avg;
        }
      }
      for (let i = 0; i < n; i++) {
        if (wb[i] <= 0) continue;
        const nx = accN[i * 3], ny = accN[i * 3 + 1], nz = accN[i * 3 + 2];
        const l = Math.hypot(nx, ny, nz);
        if (l > 1e-6) {
          smoothN[i * 3] = nx / l;
          smoothN[i * 3 + 1] = ny / l;
          smoothN[i * 3 + 2] = nz / l;
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const b = wb[i];
      if (b <= 0) continue;
      const nx = restNor[i * 3] + (smoothN[i * 3] - restNor[i * 3]) * b;
      const ny = restNor[i * 3 + 1] + (smoothN[i * 3 + 1] - restNor[i * 3 + 1]) * b;
      const nz = restNor[i * 3 + 2] + (smoothN[i * 3 + 2] - restNor[i * 3 + 2]) * b;
      const l = Math.hypot(nx, ny, nz) || 1;
      restN[i * 3] = nx / l;
      restN[i * 3 + 1] = ny / l;
      restN[i * 3 + 2] = nz / l;
    }
    tmpGeo.dispose();

    state.craters.push({ vertex: iE });
  }

  function applyShot(worldPoint, rayDir, opts = {}) {
    const D = rayDir.clone().normalize();
    const iE = nearestRestVertex(worldPoint, opts.currentPositions || null);
    applyCraterAtVertex(iE, D, opts.craterScale ?? 1.0);

    const cen = computeCentroid([0, 0, 0]);
    const ex = clamp((worldPoint.x - cen[0]) / 0.88, -1.05, 1.05);
    const ey = clamp((worldPoint.y - cen[1]) / 0.82, -1.05, 1.05);

    const dirXZ = new THREE.Vector3(
      D.x * 0.72 - ex * 0.96,
      0,
      D.z * 0.72 - ey * 0.52,
    );
    if (dirXZ.lengthSq() < 1e-4) dirXZ.set(0, 0, -1);
    dirXZ.normalize();

    const power = params.impulse * (opts.powerMul ?? 1.0);
    const vx = dirXZ.x * power;
    const vz = dirXZ.z * power;
    const vy = (params.lift + Math.max(0, -ey) * 1.4) * (opts.liftMul ?? 1.0);

    // Localized taffy yank + hydrostatic shock puff at impact point
    const RL = 0.76;
    const yankX = new Float32Array(np);
    const yankY = new Float32Array(np);
    const yankZ = new Float32Array(np);
    let mYx = 0, mYy = 0, mYz = 0;

    for (let k = 0; k < np; k++) {
      const rx = x[k * 3] - worldPoint.x;
      const ry = x[k * 3 + 1] - worldPoint.y;
      const rz = x[k * 3 + 2] - worldPoint.z;
      const dist = Math.hypot(rx, ry, rz);
      const near = Math.exp(-((dist / RL) ** 2));
      const invD = dist > 1e-4 ? 1 / dist : 0;

      const yk = near * 12.5 * (opts.yankMul ?? 1.0);
      const puff = near * 4.2;
      yankX[k] = D.x * yk + rx * invD * puff;
      yankY[k] = D.y * yk + ry * invD * puff;
      yankZ[k] = D.z * yk + rz * invD * puff;
      mYx += yankX[k] / np;
      mYy += yankY[k] / np;
      mYz += yankZ[k] / np;
    }

    // Angular tumble + spin velocity distributed over volumetric particles
    const spinAmt = params.spin * (opts.spinMul ?? 1.0);
    const omega = new THREE.Vector3(
      -dirXZ.z * spinAmt * (0.45 + 0.55 * Math.abs(ey)) - ey * spinAmt * 0.55,
      ex * spinAmt * 0.85 + (opts.yawSpin ?? 0),
      dirXZ.x * spinAmt * (0.45 + 0.55 * Math.abs(ey)) + ex * spinAmt * 0.35,
    );

    for (let k = 0; k < np; k++) {
      const qx = x[k * 3] - cen[0];
      const qy = x[k * 3 + 1] - cen[1];
      const qz = x[k * 3 + 2] - cen[2];
      // omega x q
      const tx = omega.y * qz - omega.z * qy;
      const ty = omega.z * qx - omega.x * qz;
      const tz = omega.x * qy - omega.y * qx;

      v[k * 3] = v[k * 3] * 0.35 + vx + tx + yankX[k] - mYx;
      v[k * 3 + 1] = Math.max(0, v[k * 3 + 1] * 0.25) + vy + ty + yankY[k] - mYy;
      v[k * 3 + 2] = v[k * 3 + 2] * 0.35 + vz + tz + yankZ[k] - mYz;
    }

    // Whip both arms violently backward/upward
    armLagL.vx += (Math.random ? (rand() - 0.5) * 4 : 0) + vy * 1.4;
    armLagL.vz += -7.5;
    armLagR.vz += 7.5;

    state.shock = 1.0;
    state.expr = opts.expr ?? 'dazed';
    state.asleep = false;
    state.sleepTimer = 0;
    state.active = true;
    state.landed = false;
    state.airTime = 0;

    return {
      launchVel: new THREE.Vector3(vx, vy, vz),
      omega,
      hitPoint: worldPoint.clone(),
      dirXZ,
      craterCount: state.craters.length,
    };
  }

  function applySwell(val, jitterStrength = 0) {
    state.swell = val;
    if (jitterStrength > 0) {
      for (let k = 0; k < np; k++) {
        v[k * 3] += (rand() - 0.5) * jitterStrength;
        v[k * 3 + 1] += (rand() - 0.5) * jitterStrength;
        v[k * 3 + 2] += (rand() - 0.5) * jitterStrength;
      }
      state.asleep = false;
      state.active = true;
    }
  }

  function applyTwitchImpulse(strength = 1.8) {
    for (let k = 0; k < np; k++) {
      v[k * 3] += (rand() - 0.5) * strength * 1.3;
      v[k * 3 + 1] += (0.55 + rand() * 0.95) * strength;
      v[k * 3 + 2] += (rand() - 0.5) * strength * 1.3;
    }
    armLagL.vz += (rand() - 0.5) * 9;
    armLagR.vz += (rand() - 0.5) * 9;
    state.shock = Math.max(state.shock, 0.55);
    state.asleep = false;
    state.sleepTimer = 0;
    state.active = true;
  }

  function skinToJelly(jelly, skinOpts = {}) {
    const skinGeo = jelly.bodyMesh.geometry;
    const dstPos = skinGeo.attributes.position.array;
    const dstNor = skinGeo.attributes.normal.array;
    const dstCrater = skinGeo.attributes.aCrater.array;
    const craterScale = skinOpts.craterScale ?? 1.0;

    // Extract all cluster rotations into flat 3x3 column-major arrays (zero allocation)
    for (let ci = 0; ci < clusters.length; ci++) {
      const q = clRots[ci];
      const xq = q.x, yq = q.y, zq = q.z, wq = q.w;
      const x2 = xq + xq, y2 = yq + yq, z2 = zq + zq;
      const xx = xq * x2, xy = xq * y2, xz = xq * z2;
      const yy = yq * y2, yz = yq * z2, zz = zq * z2;
      const wx = wq * x2, wy = wq * y2, wz = wq * z2;

      const b = ci * 9;
      rotMats[b]     = 1 - (yy + zz);
      rotMats[b + 1] = xy + wz;
      rotMats[b + 2] = xz - wy;
      rotMats[b + 3] = xy - wz;
      rotMats[b + 4] = 1 - (xx + zz);
      rotMats[b + 5] = yz + wx;
      rotMats[b + 6] = xz + wy;
      rotMats[b + 7] = yz - wx;
      rotMats[b + 8] = 1 - (xx + yy);
    }

    // Compute centroid & horizontal spread
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < np; k++) {
      cx += x[k * 3];
      cy += x[k * 3 + 1];
      cz += x[k * 3 + 2];
    }
    cx /= np;
    cy /= np;
    cz /= np;

    let curSpread = 0;
    for (let k = 0; k < np; k++) {
      curSpread += Math.hypot(x[k * 3] - cx, x[k * 3 + 2] - cz);
    }
    curSpread /= np;

    const swellScale = Math.max(0.22, 1 + state.shock * 0.065 + state.swell * 0.38);
    const swellScaleY = Math.max(0.22, 1 + state.shock * 0.055 + state.swell * 0.30);
    const hasSwell = Math.abs(swellScale - 1.0) > 0.0005 || Math.abs(swellScaleY - 1.0) > 0.0005;
    const skIdx = bodySkin.idx;
    const skW = bodySkin.w;

    for (let i = 0; i < n; i++) {
      let pxSum = 0, pySum = 0, pzSum = 0;
      const i4 = i * 4;
      const i12 = i * 12;

      for (let t = 0; t < 4; t++) {
        const k = skIdx[i4 + t];
        const ww = skW[i4 + t];
        const b = k * 9;
        const ox = skinOff[i12 + t * 3];
        const oy = skinOff[i12 + t * 3 + 1];
        const oz = skinOff[i12 + t * 3 + 2];

        const rx = rotMats[b] * ox + rotMats[b + 3] * oy + rotMats[b + 6] * oz;
        const ry = rotMats[b + 1] * ox + rotMats[b + 4] * oy + rotMats[b + 7] * oz;
        const rz = rotMats[b + 2] * ox + rotMats[b + 5] * oy + rotMats[b + 8] * oz;

        pxSum += ww * (x[k * 3] + rx);
        pySum += ww * (x[k * 3 + 1] + ry);
        pzSum += ww * (x[k * 3 + 2] + rz);
      }

      if (hasSwell) {
        pxSum = cx + (pxSum - cx) * swellScale;
        pySum = cy + (pySum - cy) * swellScaleY;
        pzSum = cz + (pzSum - cz) * swellScale;
      }

      dstPos[i * 3] = pxSum;
      dstPos[i * 3 + 1] = pySum;
      dstPos[i * 3 + 2] = pzSum;

      // Rotate pre-smoothed rest normal by primary cluster matrix
      const bm = skIdx[i4] * 9;
      const rnx = restN[i * 3];
      const rny = restN[i * 3 + 1];
      const rnz = restN[i * 3 + 2];
      dstNor[i * 3] = rotMats[bm] * rnx + rotMats[bm + 3] * rny + rotMats[bm + 6] * rnz;
      dstNor[i * 3 + 1] = rotMats[bm + 1] * rnx + rotMats[bm + 4] * rny + rotMats[bm + 7] * rnz;
      dstNor[i * 3 + 2] = rotMats[bm + 2] * rnx + rotMats[bm + 5] * rny + rotMats[bm + 8] * rnz;

      dstCrater[i] = craterMask[i] * craterScale;
    }

    skinGeo.attributes.position.needsUpdate = true;
    skinGeo.attributes.normal.needsUpdate = true;
    skinGeo.attributes.aCrater.needsUpdate = true;

    // Keep rig at world identity so skinned body + synced attachments stay aligned
    jelly.rig.position.set(0, 0, 0);
    jelly.rig.rotation.set(0, 0, 0);
    jelly.rig.scale.set(1, 1, 1);

    // Sync arms & eyes onto deforming soft-body surface
    const dt = template.defaultTransforms;
    const { idx: aIdx, w: aW, off: aOff } = template.attSkin;

    const placeAtt = (slot, targetObj, baseQuat, extraLag = null) => {
      let ax = 0, ay = 0, az = 0;
      const s4 = slot * 4;
      const s12 = slot * 12;
      for (let t = 0; t < 4; t++) {
        const k = aIdx[s4 + t];
        const ww = aW[s4 + t];
        const b = k * 9;
        const ox = aOff[s12 + t * 3];
        const oy = aOff[s12 + t * 3 + 1];
        const oz = aOff[s12 + t * 3 + 2];
        ax += ww * (x[k * 3] + rotMats[b] * ox + rotMats[b + 3] * oy + rotMats[b + 6] * oz);
        ay += ww * (x[k * 3 + 1] + rotMats[b + 1] * ox + rotMats[b + 4] * oy + rotMats[b + 7] * oz);
        az += ww * (x[k * 3 + 2] + rotMats[b + 2] * ox + rotMats[b + 5] * oy + rotMats[b + 8] * oz);
      }
      if (hasSwell) {
        ax = cx + (ax - cx) * swellScale;
        ay = cy + (ay - cy) * swellScaleY;
        az = cz + (az - cz) * swellScale;
      }
      targetObj.position.set(ax, ay, az);
      const qCl = clRots[aIdx[s4]];
      targetObj.quaternion.copy(baseQuat).premultiply(qCl);
      if (extraLag) {
        ER_DQ.setFromEuler(ER_T_EULER.set(extraLag.x, 0, extraLag.z));
        targetObj.quaternion.multiply(ER_DQ);
      }
    };

    placeAtt(0, jelly.leftArmPivot, dt.armLQuat, armLagL);
    placeAtt(1, jelly.rightArmPivot, dt.armRQuat, armLagR);
    placeAtt(2, jelly.eyes[0], dt.eyeLQuat, null);
    placeAtt(3, jelly.eyes[1], dt.eyeRQuat, null);
    if (jelly.faceGroups && template.hasFaceAnchors) {
      placeAtt(4, jelly.faceGroups.browGroup, YAW_Q.identity(), null);
      placeAtt(5, jelly.faceGroups.mouthGroup, YAW_Q, null);
      jelly.faceGroups.eyeOverlayL.position.copy(jelly.eyes[0].position);
      jelly.faceGroups.eyeOverlayL.quaternion.copy(jelly.eyes[0].quaternion);
      jelly.faceGroups.eyeOverlayR.position.copy(jelly.eyes[1].position);
      jelly.faceGroups.eyeOverlayR.quaternion.copy(jelly.eyes[1].quaternion);
    }

    // Expressive cartoon eye reaction on shock / dazed / swell (reset base scale first so multipliers never compound)
    const activeExpr = skinOpts.expr ?? state.expr;
    jelly.setExpression(activeExpr);
    if (state.shock > 0.02 || state.swell > 0.02 || activeExpr === 'dazed') {
      const bug = Math.max(state.shock * 0.45, state.swell * 0.65);
      const wob = activeExpr === 'dazed' ? Math.sin(state.dazePh) * 0.05 : 0;
      const curScaleL = jelly.eyes[0].scale;
      const curScaleR = jelly.eyes[1].scale;
      curScaleL.x *= 1 + bug * 0.18 + wob;
      curScaleL.y *= 1 + bug * 0.20 - wob;
      curScaleR.x *= 1 + bug * 0.18 - wob;
      curScaleR.y *= 1 + bug * 0.20 + wob;
    }

    // Contact shadow follows COM height & pancake radius
    const heightAbove = Math.max(0, cy - template.comY);
    const spreadRatio = clamp(curSpread / (template.restSpread || 1), 0.75, 1.45);
    const shScale = clamp(spreadRatio * Math.max(0.45, 1.0 - heightAbove * 0.20), 0.42, 1.55);
    jelly.shadowMesh.position.set(cx, 0.001, cz);
    jelly.shadowMesh.scale.set(shScale, 1, shScale);
    jelly.shadowMesh.material.uniforms.uSquash.value = clamp(1.0 - heightAbove * 0.25, 0.35, 1.05);
  }

  return {
    template,
    params,
    x,
    v,
    clRots,
    armLagL,
    armLagR,
    dent,
    craterMask,
    restN,
    skinOff,
    state,
    reset,
    step,
    applyShot,
    applyCraterAtVertex,
    applySwell,
    applyTwitchImpulse,
    skinToJelly,
    computeCentroid,
    syncParams(patch = {}) {
      Object.assign(params, patch);
    },
  };
}

const ER_T_EULER = new THREE.Euler();

/* ---------------- Deterministic Simulated Hit-Clip Recorder & Player ---------------- */
export function simulateHitClip(template, recipe, physParams = {}, fps = 30) {
  const seed = recipe.seed ?? 7711;
  const simRand = mulberry32(seed + 99);
  const duration = recipe.duration ?? 1.55;
  const subStepsPerFrame = 2;
  const simDt = 1 / (fps * subStepsPerFrame);
  const totalFrames = Math.max(2, Math.round(duration * fps));
  const mergedParams = { ...physParams, ...(recipe.overrides || {}), seed };
  const sb = createSoftBodyInstance(template, mergedParams);

  // If pre-landed twitch, simulate chest hit until landed before recording frames, then recenter XZ at origin
  if (recipe.mode === 'twitch') {
    sb.applyShot(new THREE.Vector3(0, 0.85, 0.82), new THREE.Vector3(0, -0.15, -1), { expr: 'dazed', powerMul: 0.72 });
    const settleSteps = Math.round(1.30 / simDt);
    for (let s = 0; s < settleSteps; s++) sb.step(simDt);
    const cen = sb.computeCentroid([0, 0, 0]);
    for (let k = 0; k < sb.x.length; k += 3) {
      sb.x[k] -= cen[0];
      sb.x[k + 2] -= cen[2];
    }
  }

  // Track simple deterministic ballistic cup when detached
  const dt = template.defaultTransforms;
  let cupDetached = false;
  const cupPos = new THREE.Vector3();
  const cupVel = new THREE.Vector3();
  const cupQuat = new THREE.Quaternion();
  const cupSpin = new THREE.Vector3();

  const captureSnapshot = () => {
    const qFlat = new Float32Array(sb.clRots.length * 4);
    for (let i = 0; i < sb.clRots.length; i++) {
      const q = sb.clRots[i];
      qFlat[i * 4] = q.x;
      qFlat[i * 4 + 1] = q.y;
      qFlat[i * 4 + 2] = q.z;
      qFlat[i * 4 + 3] = q.w;
    }
    return {
      x: sb.x.slice(),
      q: qFlat,
      shock: sb.state.shock,
      swell: sb.state.swell,
      expr: sb.state.expr,
      armLagL: { x: sb.armLagL.x, z: sb.armLagL.z },
      armLagR: { x: sb.armLagR.x, z: sb.armLagR.z },
      cupDetached,
      cupPos: cupDetached ? cupPos.clone() : null,
      cupQuat: cupDetached ? cupQuat.clone() : null,
    };
  };

  const frames = [];
  // Frame 0: Exact neutral rest pose (or settled rest for dazed_twitch)
  frames.push(captureSnapshot());

  // Trigger simulated event cleanly after Frame 0
  if (recipe.mode === 'shot') {
    const res = sb.applyShot(recipe.hitPoint.clone(), recipe.rayDir.clone(), recipe.shotOpts);
    if (mergedParams.cupDetach !== false && recipe.detachCup !== false) {
      cupDetached = true;
      cupPos.copy(dt.cupPos).applyQuaternion(dt.armRQuat).add(dt.armRPos);
      cupQuat.copy(dt.armRQuat).multiply(dt.cupQuat);
      cupVel.set(
        res.launchVel.x * 0.55 + (simRand() - 0.5) * 2.2,
        Math.max(2.6, res.launchVel.y * 0.72 + 2.4),
        res.launchVel.z * 0.55 + (simRand() - 0.5) * 2.0,
      );
      cupSpin.set((simRand() - 0.5) * 12, (simRand() - 0.5) * 9, (simRand() - 0.5) * 12);
    }
  }

  const dqCup = new THREE.Quaternion();
  const axisCup = new THREE.Vector3();

  for (let f = 1; f <= totalFrames; f++) {
    const u = f / totalFrames;

    if (recipe.mode === 'twitch') {
      if (f === Math.round(totalFrames * 0.25) || f === Math.round(totalFrames * 0.72)) {
        sb.applyTwitchImpulse(1.65);
      }
    } else if (recipe.mode === 'swell') {
      const p = clamp01(u / 0.96);
      sb.applySwell(p * p * 1.15, p > 0.25 && f % 3 === 0 ? 1.8 * p : 0);
      sb.state.expr = 'startled';
    }

    for (let sub = 0; sub < subStepsPerFrame; sub++) {
      sb.step(simDt);
      if (cupDetached) {
        cupVel.y -= 18.5 * simDt;
        cupPos.addScaledVector(cupVel, simDt);
        if (cupPos.y < 0.14) {
          cupPos.y = 0.14;
          if (cupVel.y < 0) cupVel.y = -cupVel.y * 0.42;
          cupVel.x *= 0.84;
          cupVel.z *= 0.84;
          cupSpin.multiplyScalar(0.75);
        }
        if (mergedParams.backWall && cupPos.z < (mergedParams.wallZ ?? -3.55) + 0.15) {
          cupPos.z = (mergedParams.wallZ ?? -3.55) + 0.15;
          cupVel.z = Math.abs(cupVel.z) * 0.42;
        }
        const wl = cupSpin.length();
        if (wl > 1e-4) {
          axisCup.copy(cupSpin).multiplyScalar(1 / wl);
          dqCup.setFromAxisAngle(axisCup, wl * simDt);
          cupQuat.premultiply(dqCup).normalize();
        }
      }
    }
    frames.push(captureSnapshot());
  }

  return {
    fps,
    duration,
    frames,
    craterMask: sb.craterMask.slice(),
    restN: sb.restN.slice(),
    skinOff: sb.skinOff.slice(),
  };
}

// Shared scratch instance for playback of simulated clips without allocating per frame
const SIM_PLAY_CACHE = new WeakMap();
const YAW_Q = new THREE.Quaternion();
const YAW_AXIS = new THREE.Vector3(0, 1, 0);
const CUP_TMP_V = new THREE.Vector3();

export function applySimulatedClipFrame(template, jelly, clip, t, headingDeg = 0) {
  let playerSB = SIM_PLAY_CACHE.get(template);
  if (!playerSB) {
    playerSB = createSoftBodyInstance(template);
    SIM_PLAY_CACHE.set(template, playerSB);
  }

  const frames = clip.frames;
  const lastIdx = frames.length - 1;
  const fExact = clamp(t * clip.fps, 0, lastIdx);
  const f0 = Math.floor(fExact);
  const f1 = Math.min(lastIdx, f0 + 1);
  const alpha = fExact - f0;

  const A = frames[f0];
  const B = frames[f1];

  const headingRad = (headingDeg * Math.PI) / 180;
  const ch = Math.cos(headingRad);
  const sh = Math.sin(headingRad);
  YAW_Q.setFromAxisAngle(YAW_AXIS, headingRad);

  const np = template.np;
  for (let k = 0; k < np; k++) {
    const i3 = k * 3;
    const lx = A.x[i3] + (B.x[i3] - A.x[i3]) * alpha;
    const ly = A.x[i3 + 1] + (B.x[i3 + 1] - A.x[i3 + 1]) * alpha;
    const lz = A.x[i3 + 2] + (B.x[i3 + 2] - A.x[i3 + 2]) * alpha;

    playerSB.x[i3] = lx * ch + lz * sh;
    playerSB.x[i3 + 1] = ly;
    playerSB.x[i3 + 2] = -lx * sh + lz * ch;

    const i4 = k * 4;
    let qx = A.q[i4], qy = A.q[i4 + 1], qz = A.q[i4 + 2], qw = A.q[i4 + 3];
    let bx = B.q[i4], by = B.q[i4 + 1], bz = B.q[i4 + 2], bw = B.q[i4 + 3];
    if (qx * bx + qy * by + qz * bz + qw * bw < 0) {
      bx = -bx; by = -by; bz = -bz; bw = -bw;
    }
    const qTarget = playerSB.clRots[k];
    qTarget.set(
      qx + (bx - qx) * alpha,
      qy + (by - qy) * alpha,
      qz + (bz - qz) * alpha,
      qw + (bw - qw) * alpha,
    ).normalize().premultiply(YAW_Q);
  }

  playerSB.armLagL.x = A.armLagL.x + (B.armLagL.x - A.armLagL.x) * alpha;
  playerSB.armLagL.z = A.armLagL.z + (B.armLagL.z - A.armLagL.z) * alpha;
  playerSB.armLagR.x = A.armLagR.x + (B.armLagR.x - A.armLagR.x) * alpha;
  playerSB.armLagR.z = A.armLagR.z + (B.armLagR.z - A.armLagR.z) * alpha;
  playerSB.state.shock = A.shock + (B.shock - A.shock) * alpha;
  playerSB.state.swell = A.swell + (B.swell - A.swell) * alpha;
  playerSB.state.dazePh = t * 6.5;

  const showCrater = fExact > 0.05;
  const craterScale = showCrater ? clamp01(fExact / 1.2) : 0;
  if (showCrater) {
    playerSB.craterMask.set(clip.craterMask);
    playerSB.restN.set(clip.restN);
    playerSB.skinOff.set(clip.skinOff);
  } else {
    playerSB.craterMask.fill(0);
    playerSB.restN.set(template.restNor);
    playerSB.skinOff.set(template.bodySkin.off);
  }

  playerSB.skinToJelly(jelly, {
    craterScale,
    expr: B.expr || A.expr || 'normal',
  });

  // Handle cup attachment or simulated ballistic trajectory in rig space
  const showCup = jelly.uniforms.uShowCup.value > 0.5;
  jelly.cupGroup.visible = showCup;
  if (showCup) {
    if (A.cupDetached && A.cupPos) {
      if (jelly.cupGroup.parent !== jelly.rig) jelly.rig.add(jelly.cupGroup);
      const cpB = B.cupPos || A.cupPos;
      const cqB = B.cupQuat || A.cupQuat;
      CUP_TMP_V.copy(A.cupPos).lerp(cpB, alpha);
      const cxr = CUP_TMP_V.x * ch + CUP_TMP_V.z * sh;
      const czr = -CUP_TMP_V.x * sh + CUP_TMP_V.z * ch;
      jelly.cupGroup.position.set(cxr, CUP_TMP_V.y, czr);
      jelly.cupGroup.quaternion.copy(A.cupQuat).slerp(cqB, alpha).premultiply(YAW_Q);
    } else {
      const dt = template.defaultTransforms;
      if (jelly.cupGroup.parent !== jelly.rightArmPivot) jelly.rightArmPivot.add(jelly.cupGroup);
      jelly.cupGroup.position.copy(dt.cupPos);
      jelly.cupGroup.rotation.copy(dt.cupRot);
    }
  }
}

/* ---------------- Secondary Viscoelastic Jiggle for Locomotion & Behaviors ---------------- */
export function evaluatePoseWithJiggle(poseFn, animId, t, duration, loop, opts, template, jelly) {
  const intensity = typeof opts === 'number' ? opts : (opts?.intensity ?? 1.0);
  const headingDeg = typeof opts === 'object' ? (opts?.headingDeg ?? 0) : 0;
  const headingRad = (headingDeg * Math.PI) / 180;
  const ch = Math.cos(headingRad);
  const sh = Math.sin(headingRad);

  const applyRotatedPose = (p) => {
    const lx = p.x ?? 0;
    const lz = p.z ?? 0;
    jelly.setPose({
      ...p,
      x: lx * ch + lz * sh,
      z: -lx * sh + lz * ch,
      ry: (p.ry ?? 0) + headingRad,
    });
  };

  if (animId === 'ref') {
    jelly.resetSoftBody();
    const p = poseFn('ref', 0);
    applyRotatedPose(p);
    return p;
  }

  const dt = 1 / 60;
  const warmUp = loop ? Math.min(0.48, duration * 0.5) : 0;
  const steps = Math.max(1, Math.min(72, Math.round((warmUp + Math.min(0.72, Math.max(0, t))) / dt)));
  const simStart = t - steps * dt;

  const evalAt = (ts) => {
    const wrapped = loop
      ? ((ts % duration) + duration) % duration
      : Math.min(Math.max(0, ts), duration);
    return poseFn(animId, wrapped);
  };

  let pose = evalAt(simStart);
  let prevX = pose.x ?? 0, prevY = pose.y ?? 0, prevZ = pose.z ?? 0;
  let prevRy = pose.ry ?? 0;
  let prevVx = 0, prevVy = 0, prevVz = 0, prevWy = 0;

  let lagX = 0, vLagX = 0;
  let lagZ = 0, vLagZ = 0;
  let jSq = 0, vJSq = 0;
  let rippleAmp = 0, ripplePh = 0;

  for (let s = 1; s <= steps; s++) {
    pose = evalAt(simStart + s * dt);
    const px = pose.x ?? 0, py = pose.y ?? 0, pz = pose.z ?? 0;
    const pry = pose.ry ?? 0;

    const vx = (px - prevX) / dt;
    const vy = (py - prevY) / dt;
    const vz = (pz - prevZ) / dt;
    let dRy = pry - prevRy;
    while (dRy > Math.PI) dRy -= Math.PI * 2;
    while (dRy < -Math.PI) dRy += Math.PI * 2;
    const wy = dRy / dt;

    const ax = clamp((vx - prevVx) / dt, -22, 22);
    const ay = clamp((vy - prevVy) / dt, -28, 28);
    const az = clamp((vz - prevVz) / dt, -22, 22);
    const alphaY = clamp((wy - prevWy) / dt, -30, 30);

    // Local body-frame drive including roll/pitch lean + hop landing shock
    const forceX = -ax * 0.014 - (pose.rz ?? 0) * 16.0 - alphaY * 0.010;
    const forceZ = -az * 0.014 + (pose.rx ?? 0) * 16.0;
    const touchdown = prevY > 0.015 && py <= 0.015 && vy < -0.25 ? Math.min(36, -vy * 16.0) : 0;
    const forceY = ay * 0.015 + touchdown;

    vLagX += (forceX - 130 * lagX - 6.6 * vLagX) * dt;
    vLagZ += (forceZ - 130 * lagZ - 6.6 * vLagZ) * dt;
    vJSq += (forceY - 175 * jSq - 7.2 * vJSq) * dt;

    lagX = clamp(lagX + vLagX * dt, -0.38, 0.38);
    lagZ = clamp(lagZ + vLagZ * dt, -0.38, 0.38);
    jSq = clamp(jSq + vJSq * dt, -0.26, 0.26);

    if (prevY > 0.015 && py <= 0.015 && vy < -0.3) {
      rippleAmp = Math.min(1.0, rippleAmp + Math.abs(vy) * 0.52);
    } else if (Math.abs(ay) > 9) {
      rippleAmp = Math.min(1.0, rippleAmp + Math.abs(ay) * 0.014);
    }
    rippleAmp *= Math.exp(-3.2 * dt);
    ripplePh += dt * 16.5;

    prevX = px; prevY = py; prevZ = pz; prevRy = pry;
    prevVx = vx; prevVy = vy; prevVz = vz; prevWy = wy;
  }

  pose = evalAt(t);
  jelly.resetSoftBody();
  applyRotatedPose(pose);

  const amt = clamp(intensity, 0, 1.8);
  if (amt <= 0.001) return pose;

  const lx = lagX * amt;
  const lz = lagZ * amt;
  const sq = jSq * amt;
  const rip = rippleAmp * amt;

  if (Math.abs(lx) + Math.abs(lz) + Math.abs(sq) + rip < 0.0015) return pose;

  const bodyGeo = jelly.bodyMesh.geometry;
  const restP = template.restPos;
  const restN = template.restNor;
  const dstP = bodyGeo.attributes.position.array;
  const dstN = bodyGeo.attributes.normal.array;
  const n = template.n;
  const bodyH = template.bodyH;

  for (let i = 0; i < n; i++) {
    const rx = restP[i * 3];
    const ry = restP[i * 3 + 1];
    const rz = restP[i * 3 + 2];
    const h = clamp01(ry / bodyH);
    const hPow = Math.pow(h, 1.55);
    const domeSin = Math.sin(h * Math.PI);

    const wave = rip * Math.sin(h * 8.2 - ripplePh) * domeSin * 0.055;
    const radMul = 1.0 + sq * 0.42 * domeSin + wave;

    dstP[i * 3] = rx * radMul + lx * hPow;
    dstP[i * 3 + 1] = ry * (1.0 - sq * 0.48);
    dstP[i * 3 + 2] = rz * radMul + lz * hPow;

    // Gentle normal tilt matching crown whip & ripple slope
    const slopeTiltX = -lx * 1.35 * Math.sqrt(h + 0.02);
    const slopeTiltZ = -lz * 1.35 * Math.sqrt(h + 0.02);
    const nrx = restN[i * 3] + slopeTiltX * restN[i * 3 + 1];
    const nry = restN[i * 3 + 1];
    const nrz = restN[i * 3 + 2] + slopeTiltZ * restN[i * 3 + 1];
    const nl = Math.hypot(nrx, nry, nrz) || 1;
    dstN[i * 3] = nrx / nl;
    dstN[i * 3 + 1] = nry / nl;
    dstN[i * 3 + 2] = nrz / nl;
  }

  bodyGeo.attributes.position.needsUpdate = true;
  bodyGeo.attributes.normal.needsUpdate = true;

  // Ride eyes & arms smoothly with surface gelatin motion
  const shiftObj = (obj, basePos, armSign = 0) => {
    const h = clamp01(basePos.y / bodyH);
    const hPow = Math.pow(h, 1.55);
    const domeSin = Math.sin(h * Math.PI);
    const wave = rip * Math.sin(h * 8.2 - ripplePh) * domeSin * 0.055;
    const radMul = 1.0 + sq * 0.42 * domeSin + wave;
    obj.position.set(
      basePos.x * radMul + lx * hPow,
      basePos.y * (1.0 - sq * 0.48),
      basePos.z * radMul + lz * hPow,
    );
    if (armSign !== 0) {
      obj.rotation.z += -lx * 0.65 - armSign * sq * 0.45;
      obj.rotation.x += lz * 0.65;
    }
  };

  const dtTr = template.defaultTransforms;
  shiftObj(jelly.leftArmPivot, dtTr.armLPos, -1);
  shiftObj(jelly.rightArmPivot, dtTr.armRPos, 1);
  shiftObj(jelly.eyes[0], dtTr.eyeLPos, 0);
  shiftObj(jelly.eyes[1], dtTr.eyeRPos, 0);
  if (jelly.faceGroups) {
    if (dtTr.browAnchorPos) shiftObj(jelly.faceGroups.browGroup, dtTr.browAnchorPos, 0);
    if (dtTr.mouthAnchorPos) shiftObj(jelly.faceGroups.mouthGroup, dtTr.mouthAnchorPos, 0);
    shiftObj(jelly.faceGroups.eyeOverlayL, dtTr.eyeLPos, 0);
    shiftObj(jelly.faceGroups.eyeOverlayR, dtTr.eyeRPos, 0);
  }

  return pose;
}
