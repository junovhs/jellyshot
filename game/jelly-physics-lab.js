// Volumetric soft-body gelatin ragdoll + Rapier3D WASM prop/debris physics +
// GPU metaball heightfield liquid splat floor for Jellyshot Studio.
import * as THREE from 'three';
import { createSoftBodyTemplate, createSoftBodyInstance } from './jelly-softbody.js';

const SPLAT_AREA = 11.0; // world units [-5.5, +5.5] in X and Z
const SPLAT_RES = 512;
const WALL_Z = -3.55;

export const DEFAULT_PHYSICS_PARAMS = {
  // Soft-body gelatin + launch physics
  impulse: 5.8,
  lift: 4.6,
  spin: 7.5,
  firmness: 0.22,
  jiggleDamping: 0.46,
  bounciness: 0.42,
  friction: 0.65,
  craterSize: 0.44,
  timeScale: 1.0,
  cupDetach: true,
  backWall: false,
  // Explosion & glossy liquid splat look
  dropletCount: 52,
  burstSpread: 1.15,
  splatThickness: 1.15,
  lipRim: 0.85,
  glossStrength: 0.96,
  innerGlow: 0.78,
  swellMs: 140,
};

function clamp01(x) { return x < 0 ? 0 : x > 1 ? 1 : x; }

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
  const splatRT = new THREE.WebGLRenderTarget(SPLAT_RES, SPLAT_RES, {
    type: THREE.UnsignedByteType,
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

  const STAMP_POOL = 96;
  const stampMeshes = [];
  for (let i = 0; i < STAMP_POOL; i++) {
    const m = new THREE.Mesh(
      stampGeo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uWeight: { value: 0.6 } },
        vertexShader: /* glsl */`
          varying vec2 vP;
          void main() {
            vP = position.xy;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          uniform float uWeight;
          varying vec2 vP;
          void main() {
            float d = dot(vP, vP);
            if (d >= 1.0) discard;
            float k = 1.0 - d;
            float w = k * k * k * uWeight;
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

  function clearSplats() {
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

  clearSplats();

  // Glossy liquid splat floor plane matching the approved red jelly palette
  const splatFloorGeo = new THREE.PlaneGeometry(SPLAT_AREA, SPLAT_AREA);
  splatFloorGeo.rotateX(-Math.PI / 2);
  const splatFloorMat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uHeightTex: { value: splatRT.texture },
      uTexel: { value: 1.0 / SPLAT_RES },
      uThickness: { value: params.splatThickness },
      uLipRim: { value: params.lipRim },
      uGloss: { value: params.glossStrength },
      uInnerGlow: { value: params.innerGlow },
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
      uniform float uThickness;
      uniform float uLipRim;
      uniform float uGloss;
      uniform float uInnerGlow;
      varying vec2 vUv;

      float H(vec2 uv) {
        return 1.0 - exp(-texture2D(uHeightTex, uv).a * 1.55 * uThickness);
      }

      void main() {
        float h = H(vUv);
        float T = 0.22;

        // Hard cel-shadow offset under liquid pool
        float sh = H(vUv + vec2(-0.004, -0.007));
        float shadowCov = smoothstep(T - 0.03, T + 0.03, sh);

        float cov = smoothstep(T - 0.022, T + 0.022, h);
        // Raised dark-crimson rim lip slightly below the pool edge
        float hLip = max(H(vUv + vec2(0.0, -0.0038)), H(vUv + vec2(0.0, -0.0075)));
        float lipCov = smoothstep(T - 0.022, T + 0.022, hLip);
        float allCov = max(cov, lipCov);

        if (allCov < 0.004 && shadowCov < 0.004) discard;

        vec4 shadowCol = vec4(0.910, 0.467, 0.306, 0.50) * shadowCov * (1.0 - allCov);
        if (allCov < 0.004) {
          gl_FragColor = shadowCol;
          return;
        }

        // Sobel normal of the thick glossy liquid dome
        float tx = uTexel * 2.2;
        float tl = H(vUv + vec2(-tx,  tx)), tc = H(vUv + vec2(0.0,  tx)), tr = H(vUv + vec2( tx,  tx));
        float ml = H(vUv + vec2(-tx,  0.0)),                               mr = H(vUv + vec2( tx,  0.0));
        float bl = H(vUv + vec2(-tx, -tx)), bc = H(vUv + vec2(0.0, -tx)), br = H(vUv + vec2( tx, -tx));
        float hx = ((tr + 2.0 * mr + br) - (tl + 2.0 * ml + bl)) * 0.35;
        float hz = ((tl + 2.0 * tc + tr) - (bl + 2.0 * bc + br)) * 0.35;
        vec3 N = normalize(vec3(-hx * 5.6 * uThickness, 1.0, hz * 5.6 * uThickness));

        float thick = clamp((h - T) * 1.48, 0.0, 1.0);
        vec3 col = mix(vec3(0.90, 0.04, 0.16), vec3(0.98, 0.22, 0.34), thick * 0.78);

        // Warm translucent orange-peach inner glow in thick centers
        float centerWarmth = smoothstep(0.20, 0.84, thick) * uInnerGlow;
        col = mix(col, vec3(1.00, 0.56, 0.34), centerWarmth * 0.62);
        col = mix(col, vec3(1.00, 0.89, 0.64), smoothstep(0.58, 0.96, thick) * uInnerGlow * 0.44);

        // Stepped candy-pink specular zone & crisp white pill reflection
        vec3 Ldir = normalize(vec3(-0.48, 0.74, 0.55));
        vec3 Hvec = normalize(Ldir + vec3(0.0, 0.35, 0.93));
        float sp = dot(N, Hvec);
        float pinkZone = smoothstep(0.83, 0.87, sp) * smoothstep(0.08, 0.24, thick);
        float whitePill = smoothstep(0.942, 0.960, sp) * smoothstep(0.05, 0.16, thick);
        col = mix(col, vec3(1.00, 0.56, 0.72), pinkZone * 0.84 * uGloss);
        col = mix(col, vec3(1.00, 0.99, 0.99), whitePill * uGloss);

        // Crisp dark-cherry raised rim lip around puddle edge
        float edgeRim = (1.0 - smoothstep(0.0, 0.28, thick)) * uLipRim;
        col = mix(col, vec3(0.71, 0.025, 0.075), edgeRim * 0.68);

        vec3 wallCol = mix(vec3(0.86, 0.05, 0.15), vec3(0.70, 0.02, 0.07), uLipRim);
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

  /* ---------------- Airborne Glossy Droplets & Rapier3D Debris Chunks ---------------- */
  const dropGeo = new THREE.SphereGeometry(1, 14, 10);
  const dropMat = new THREE.MeshBasicMaterial({ color: '#ed1637' });
  const chunkMat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      varying vec3 vVN;
      void main() {
        vVN = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      varying vec3 vVN;
      void main() {
        float fres = 1.0 - clamp(vVN.z, 0.0, 1.0);
        vec3 c = mix(vec3(0.95, 0.14, 0.28), vec3(0.75, 0.03, 0.09), smoothstep(0.65, 0.92, fres));
        float sp = smoothstep(0.86, 0.93, dot(normalize(vVN), normalize(vec3(-0.4, 0.65, 0.65))));
        c = mix(c, vec3(1.0), sp * 0.92);
        gl_FragColor = vec4(c, 1.0);
      }
    `,
  });

  const droplets = [];
  const debrisChunks = [];

  function spawnDroplets(origin, dir, count, speedMul = 1.0) {
    for (let i = 0; i < count; i++) {
      const m = new THREE.Mesh(dropGeo, dropMat);
      const r = 0.040 + Math.random() * 0.072;
      m.scale.set(r, r * 0.85, r * 1.25);
      m.position.copy(origin);
      labGroup.add(m);

      const spread = params.burstSpread * (0.55 + Math.random() * 0.95);
      const theta = Math.random() * Math.PI * 2;
      const vx = (dir.x * (2.4 + Math.random() * 3.8) + Math.cos(theta) * spread * 3.5) * speedMul;
      const vz = (dir.z * (2.4 + Math.random() * 3.8) + Math.sin(theta) * spread * 3.5) * speedMul;
      const vy = (2.8 + Math.random() * 5.2) * speedMul;

      droplets.push({
        mesh: m,
        pos: origin.clone(),
        vel: new THREE.Vector3(vx, vy, vz),
        r,
      });
    }
  }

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
    popped: false,
    propsActive: false,
  };

  function cleanupRapierProps() {
    if (labState.cupBody) {
      world.removeRigidBody(labState.cupBody);
      labState.cupBody = null;
    }
    labState.cupDetached = false;
    for (const c of debrisChunks) {
      if (c.body) world.removeRigidBody(c.body);
      labGroup.remove(c.mesh);
    }
    debrisChunks.length = 0;
    for (const d of droplets) {
      labGroup.remove(d.mesh);
    }
    droplets.length = 0;
    labState.propsActive = false;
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
    if (labState.popped) reset();

    const curPos = jelly.bodyMesh.geometry.attributes.position.array;
    const res = softBody.applyShot(worldPoint, rayDir, {
      ...opts,
      currentPositions: curPos,
    });
    softBody.skinToJelly(jelly);

    detachCupWithImpulse(res.launchVel);

    // Spray glossy syrup droplets + initial ground spatter drop
    const sprayDir = res.dirXZ.clone().add(new THREE.Vector3(0, 0.52, 0)).normalize();
    spawnDroplets(worldPoint.clone(), sprayDir, Math.round(params.dropletCount * 0.36), 0.92);
    queueStamp(worldPoint.x + res.dirXZ.x * 0.35, worldPoint.z + res.dirXZ.z * 0.35, 0.30, 0.26, Math.random() * 6.28, 0.52);

    // 3rd shot triggers explosive gelatin burst!
    if (res.craterCount >= 3) {
      triggerPop(worldPoint, rayDir);
    }
  }

  function triggerPop(hitPoint = new THREE.Vector3(0, 0.82, 0.7), dir = new THREE.Vector3(0, -0.2, -1)) {
    if (labState.popped || labState.popTimer >= 0) return;
    labState.popTimer = 0;
    labState.popHit = { hitPoint: hitPoint.clone(), dir: dir.clone() };
    softBody.state.expr = 'startled';
    softBody.state.asleep = false;
    softBody.state.active = true;
  }

  function executeBurstExplosion(hitPoint, dir) {
    const [cx, cy, cz] = softBody.computeCentroid([0, 0, 0]);
    const center = new THREE.Vector3(cx, cy, cz);

    detachCupWithImpulse(new THREE.Vector3(dir.x * 4, 5.2, dir.z * 4));
    jelly.rig.visible = false;
    jelly.shadowMesh.visible = false;
    labState.popped = true;
    softBody.state.active = false;
    softBody.state.swell = 0;

    // Lush central multi-lobe cherry-red puddle
    queueStamp(center.x, center.z, 1.15, 0.98, Math.random() * 6.28, 0.98);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + Math.random() * 0.45;
      const d = 0.48 + Math.random() * 0.62;
      queueStamp(
        center.x + Math.cos(a) * d,
        center.z + Math.sin(a) * d,
        0.52 + Math.random() * 0.28,
        0.36 + Math.random() * 0.22,
        a,
        0.78,
      );
    }

    // Burst airborne glossy droplets
    spawnDroplets(center.clone(), dir, params.dropletCount, 1.18);

    // Spawn 12 Rapier3D dynamic glossy jelly chunks
    for (let i = 0; i < 12; i++) {
      const sz = 0.13 + Math.random() * 0.13;
      const chunkMesh = new THREE.Mesh(dropGeo, chunkMat);
      chunkMesh.scale.set(sz, sz * 0.82, sz * 1.12);
      chunkMesh.position.copy(center);
      labGroup.add(chunkMesh);

      const cb = world.createRigidBody(
        RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(center.x + (Math.random() - 0.5) * 0.45, Math.max(0.25, center.y + 0.1), center.z + (Math.random() - 0.5) * 0.45)
          .setLinearDamping(0.30)
          .setAngularDamping(0.40)
          .setCcdEnabled(true),
      );
      world.createCollider(
        RAPIER.ColliderDesc.ball(sz * 0.85).setRestitution(0.42).setFriction(0.52),
        cb,
      );
      const a = (i / 12) * Math.PI * 2 + Math.random() * 0.35;
      const sp = (2.8 + Math.random() * 4.2) * params.burstSpread;
      cb.setLinvel({ x: Math.cos(a) * sp, y: 3.4 + Math.random() * 4.8, z: Math.sin(a) * sp }, true);
      cb.setAngvel({ x: (Math.random() - 0.5) * 12, y: (Math.random() - 0.5) * 12, z: (Math.random() - 0.5) * 12 }, true);
      debrisChunks.push({ mesh: chunkMesh, body: cb, sz, splatted: false });
    }
    labState.propsActive = true;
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
    labState.popTimer = -1;
    labState.popHit = null;
    labState.popped = false;
    jelly.resetSoftBody();
    softBody.reset(Math.floor(Math.random() * 90000) + 1000);
    softBody.skinToJelly(jelly);
  }

  function step(dt) {
    const scaledDt = Math.min(0.035, Math.max(0, dt)) * params.timeScale;
    if (scaledDt <= 1e-6) return;

    // 1. Pre-pop hydrostatic swelling + high-frequency tremor
    if (labState.popTimer >= 0) {
      labState.popTimer += scaledDt * 1000;
      const p = clamp01(labState.popTimer / Math.max(40, params.swellMs));
      softBody.applySwell(p * p * 1.15, p > 0.25 ? 2.6 * p : 0);
      if (p >= 1) {
        const hit = labState.popHit;
        labState.popTimer = -1;
        labState.popHit = null;
        executeBurstExplosion(hit.hitPoint, hit.dir);
      }
    }

    // 2. Step volumetric gelatin soft-body solver
    if (!labState.popped && (softBody.state.active || softBody.state.swell > 0.001)) {
      softBody.step(scaledDt, {
        onFloorImpact(cx, cz, imp) {
          const w = Math.min(0.55, imp * 0.055);
          queueStamp(cx, cz, 0.42, 0.36, Math.random() * 6.28, w);
        },
        onWallImpact(wx, wy, wz, imp) {
          spawnDroplets(new THREE.Vector3(wx, wy, wz + 0.08), new THREE.Vector3(0, -0.35, 0.4), Math.round(params.dropletCount * 0.22), 0.55);
          queueStamp(wx, wz + 0.22, 0.35, 0.25, 0, Math.min(0.45, imp * 0.05));
        },
      });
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
        const cp = c.body.translation();
        const cr = c.body.rotation();
        const lv = c.body.linvel();
        c.mesh.position.set(cp.x, cp.y, cp.z);
        c.mesh.quaternion.set(cr.x, cr.y, cr.z, cr.w);
        if (!c.splatted && cp.y <= c.sz * 1.15 && lv.y < -0.5) {
          c.splatted = true;
          queueStamp(cp.x, cp.z, c.sz * 2.2, c.sz * 1.9, Math.random() * 6.28, 0.48);
        }
        if (lv.x * lv.x + lv.y * lv.y + lv.z * lv.z > 0.015 || cp.y > c.sz * 1.4) anyMoving = true;
      }

      if (!anyMoving) {
        labState.propsActive = false;
      }
    }

    // 4. Step airborne glossy droplets -> splat floor metaballs
    for (let i = droplets.length - 1; i >= 0; i--) {
      const d = droplets[i];
      d.vel.y -= 18.5 * scaledDt;
      d.pos.addScaledVector(d.vel, scaledDt);
      if (params.backWall && d.pos.z < WALL_Z + 0.04) {
        d.pos.z = WALL_Z + 0.04;
        d.vel.z = Math.abs(d.vel.z) * 0.28;
        d.vel.y *= 0.45;
      }
      if (d.pos.y <= 0.02) {
        const spd = Math.hypot(d.vel.x, d.vel.z);
        const ang = Math.atan2(-d.vel.z, d.vel.x);
        const stretch = 1.0 + Math.min(1.65, spd * 0.22);
        const baseR = d.r * 3.5;
        queueStamp(d.pos.x, d.pos.z, baseR * stretch, baseR, ang, 0.62);
        labGroup.remove(d.mesh);
        droplets.splice(i, 1);
      } else {
        d.mesh.position.copy(d.pos);
        const speed = d.vel.length();
        d.mesh.scale.set(d.r * 0.85, d.r * 0.85, d.r * (1.0 + Math.min(1.4, speed * 0.14)));
        d.mesh.lookAt(d.pos.x + d.vel.x, d.pos.y + d.vel.y, d.pos.z + d.vel.z);
      }
    }

    flushStamps();
  }

  function syncParams(patch = {}) {
    Object.assign(params, patch);
    softBody.syncParams(patch);
    backWallCollider.setEnabled(!!params.backWall);
    wallMesh.visible = !!params.backWall;
    splatFloorMat.uniforms.uThickness.value = params.splatThickness;
    splatFloorMat.uniforms.uLipRim.value = params.lipRim;
    splatFloorMat.uniforms.uGloss.value = params.glossStrength;
    splatFloorMat.uniforms.uInnerGlow.value = params.innerGlow;
  }

  function setEnabled(enabled) {
    labGroup.visible = !!enabled;
  }

  function isActive() {
    return !!(
      softBody.state.active ||
      softBody.state.swell > 0.001 ||
      labState.popTimer >= 0 ||
      labState.propsActive ||
      droplets.length > 0 ||
      pendingStamps.length > 0
    );
  }

  function dispose() {
    cleanupRapierProps();
    splatRT.dispose();
    stampGeo.dispose();
    stampMeshes.forEach(m => m.material.dispose());
    splatFloorGeo.dispose();
    splatFloorMat.dispose();
    wallGeo.dispose();
    wallMat.dispose();
    dropGeo.dispose();
    dropMat.dispose();
    chunkMat.dispose();
    world.free();
  }

  return {
    params,
    softBody,
    labGroup,
    setEnabled,
    syncParams,
    shootAt,
    triggerPresetShot,
    triggerPop,
    reset,
    clearSplats,
    step,
    isActive,
    exportParamsJSON: () => JSON.stringify(params, null, 2),
    dispose,
  };
}
