import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { createGlossyJelly } from '../game/jelly-model.js';
import {
  OFFICIAL_PHYSICS_PARAMS,
  createSoftBodyTemplate,
  createSoftBodyInstance,
} from '../game/jelly-softbody.js';
import {
  DEFAULT_PHYSICS_PARAMS,
  DEFAULT_SPLAT_DESIGN_PARAMS,
  DEFAULT_RUPTURE_PARAMS,
  computeBurstLayout,
} from '../game/jelly-physics-lab.js';
import {
  ANIMATIONS,
  DEFAULT_JIGGLE_INTENSITY,
  applyAnimation,
  getSimulatedClip,
} from '../game/jelly-animations.js';
import { FACES, FACES_BY_ID, resolveFaceSpec } from '../game/jelly-faces.js';

const EXPECTED_OFFICIAL_PARAMS = {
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
};

const EXPECTED_SPLAT_DESIGN_PARAMS = {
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
  splatMerge: 0.48,
  glossSize: 0.36,
  lightAngle: 88,
  lightElev: 58,
  shadowOpacity: 0.4,
};

const EXPECTED_RUPTURE_PARAMS = {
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
  particleInwardPull: 0,
  particleSuckMs: 0,
  particleSuckHeight: 0.55,
};

const EXPECTED_ALL_51_PARAMS = {
  ...EXPECTED_OFFICIAL_PARAMS,
  ...EXPECTED_SPLAT_DESIGN_PARAMS,
  ...EXPECTED_RUPTURE_PARAMS,
};

describe('official soft-body physics & liquid splat settings (DEC-25)', () => {
  test('OFFICIAL_PHYSICS_PARAMS is frozen and matches the exact 18-key owner preset', () => {
    expect(Object.isFrozen(OFFICIAL_PHYSICS_PARAMS)).toBe(true);
    expect(Object.keys(OFFICIAL_PHYSICS_PARAMS)).toEqual(Object.keys(EXPECTED_OFFICIAL_PARAMS));
    expect(OFFICIAL_PHYSICS_PARAMS).toEqual(EXPECTED_OFFICIAL_PARAMS);
  });

  test('DEFAULT_PHYSICS_PARAMS preserves all 34 DEC-25 keys plus 17 Voronoi/suction keys (51 total)', () => {
    expect(Object.isFrozen(DEFAULT_PHYSICS_PARAMS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SPLAT_DESIGN_PARAMS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_RUPTURE_PARAMS)).toBe(true);
    expect(Object.keys(DEFAULT_SPLAT_DESIGN_PARAMS)).toHaveLength(16);
    expect(Object.keys(DEFAULT_RUPTURE_PARAMS)).toHaveLength(17);
    expect(DEFAULT_SPLAT_DESIGN_PARAMS).toEqual(EXPECTED_SPLAT_DESIGN_PARAMS);
    expect(DEFAULT_RUPTURE_PARAMS).toEqual(EXPECTED_RUPTURE_PARAMS);
    expect(DEFAULT_PHYSICS_PARAMS).toEqual(EXPECTED_ALL_51_PARAMS);
    expect(JSON.stringify(DEFAULT_PHYSICS_PARAMS, null, 2)).toBe(
      JSON.stringify(EXPECTED_ALL_51_PARAMS, null, 2),
    );
  });

  test('createSoftBodyInstance defaults match OFFICIAL_PHYSICS_PARAMS', () => {
    const jelly = createGlossyJelly();
    const template = createSoftBodyTemplate(jelly);
    const sb = createSoftBodyInstance(template);
    for (const [key, value] of Object.entries(OFFICIAL_PHYSICS_PARAMS)) {
      expect(sb.params[key], key).toBe(value);
    }
  });

  test('all 9 simulated hit clips simulate cleanly with official defaults (cupDetach: false)', () => {
    const jelly = createGlossyJelly();
    const simulated = ANIMATIONS.filter(a => a.simulated);
    expect(simulated).toHaveLength(9);

    for (const anim of simulated) {
      const clip = getSimulatedClip(anim.id, jelly);
      expect(clip, anim.id).toBeTruthy();
      expect(clip.frames.length, anim.id).toBeGreaterThan(1);
      for (const frame of clip.frames) {
        expect(frame.cupDetached, anim.id).toBe(false);
        for (let i = 0; i < frame.x.length; i++) {
          expect(Number.isFinite(frame.x[i]), `${anim.id}[${i}]`).toBe(true);
        }
      }
    }
  });

  test('computeBurstLayout is deterministic, finite, and responds to spread/drop/chunk parameters', () => {
    const origin = new THREE.Vector3(0, 0.85, 0);
    const dir = new THREE.Vector3(0, -0.2, -1);

    const a = computeBurstLayout(origin, dir, 4242, DEFAULT_PHYSICS_PARAMS);
    const b = computeBurstLayout(origin, dir, 4242, DEFAULT_PHYSICS_PARAMS);
    const c = computeBurstLayout(origin, dir, 9876, DEFAULT_PHYSICS_PARAMS);

    expect(a).toEqual(b);
    expect(a.dropletDefs).not.toEqual(c.dropletDefs);

    expect(a.dropletDefs).toHaveLength(DEFAULT_PHYSICS_PARAMS.dropletCount);
    expect(a.microSpeckStamps).toHaveLength(DEFAULT_PHYSICS_PARAMS.microSpecks);
    expect(a.chunkDefs).toHaveLength(0);
    expect(a.centerStamps).toHaveLength(1 + DEFAULT_PHYSICS_PARAMS.centerLobes);

    const meanAspect = arr => arr.reduce((s, d) => s + d.rx / d.rz, 0) / arr.length;
    expect(meanAspect(a.dropletDefs)).toBeCloseTo(1.0, 5);

    for (const d of a.dropletDefs) {
      for (const v of [d.landX, d.landZ, d.r, d.vx, d.vy, d.vz, d.rx, d.rz, d.angle]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }

    const withChunks = computeBurstLayout(origin, dir, 4242, { chunkCount: 6 });
    expect(withChunks.chunkDefs).toHaveLength(6);

    const noCenter = computeBurstLayout(origin, dir, 4242, { centerPoolSize: 0, chunkCount: 0 });
    expect(noCenter.centerStamps).toHaveLength(0);
    expect(noCenter.chunkDefs).toHaveLength(0);

    const wide = computeBurstLayout(origin, dir, 4242, { burstSpread: 2.0 });
    const meanRadius = arr => arr.reduce((s, d) => s + Math.hypot(d.landX, d.landZ), 0) / arr.length;
    expect(meanRadius(wide.dropletDefs)).toBeGreaterThan(meanRadius(a.dropletDefs) * 2.0);

    const stretched = computeBurstLayout(origin, dir, 4242, { dropStretch: 2.4 });
    expect(meanAspect(stretched.dropletDefs)).toBeGreaterThan(meanAspect(a.dropletDefs));
  });

  test('jelly-physics-lab.js restricts liquid juice to pop bursts only (no bleeding on shots or bounces)', () => {
    const labSrc = readFileSync('game/jelly-physics-lab.js', 'utf8');
    expect(labSrc).not.toContain('onFloorImpact');
    expect(labSrc).not.toContain('onWallImpact');
    expect(labSrc).not.toContain('spawnDroplets(');
    expect(labSrc).not.toContain('recordManualStamp(');
    const shootFn = labSrc.match(/function shootAt\([\s\S]*?\n  \}/);
    expect(shootFn).toBeTruthy();
    expect(shootFn[0]).not.toContain('queueStamp');
  });

  test('jelly-physics-lab.js renders airborne pop spray via screen-space metaballs instead of sphere meshes', () => {
    const labSrc = readFileSync('game/jelly-physics-lab.js', 'utf8');
    expect(labSrc).toContain('airRT');
    expect(labSrc).toContain('airOverlayMesh');
    expect(labSrc).toContain('renderAirMetaballs');
    expect(labSrc).toContain('activeBloom');
    expect(labSrc).not.toContain('shockRingMesh');
    expect(labSrc).toContain('ruptureTimer');
    const burstFn = labSrc.match(/function executeBurstExplosion\([\s\S]*?\n  \}/);
    expect(burstFn).toBeTruthy();
    // dropletDefs push into airDrops (metaballs), never individual 3D sphere meshes
    expect(burstFn[0]).toContain('airDrops.push');
    expect(burstFn[0]).not.toContain('droplets.push');
  });

  test('jelly-model.js setRupture and setRuptureParams drive Voronoi uniforms, outlines, eyes, and reset cleanly', () => {
    const jelly = createGlossyJelly();
    expect(typeof jelly.setRupture).toBe('function');
    expect(typeof jelly.setRuptureParams).toBe('function');
    expect(jelly.uniforms.uRupture.value).toBe(0);
    expect(jelly.outlineMesh.visible).toBe(true);
    expect(jelly.eyes[0].visible).toBe(true);

    jelly.setRuptureParams({
      voronoiScale: 3.4,
      voronoiJitter: 0.65,
      voronoiWarp: 0.42,
      voronoiWarpFreq: 3.8,
      voronoiStretchY: 1.5,
      seamRandomness: 0.4,
      seamSplitCurve: 1.2,
      seamRimDark: 0.5,
      seamRimWidth: 0.08,
      seamPinkSheen: 1.1,
      eyePopPoint: 0.80,
    });
    expect(jelly.uniforms.uVoronoiScale.value).toBeCloseTo(3.4, 6);
    expect(jelly.uniforms.uVoronoiJitter.value).toBeCloseTo(0.65, 6);
    expect(jelly.uniforms.uVoronoiWarp.value).toBeCloseTo(0.42, 6);
    expect(jelly.uniforms.uVoronoiWarpFreq.value).toBeCloseTo(3.8, 6);
    expect(jelly.uniforms.uVoronoiStretchY.value).toBeCloseTo(1.5, 6);
    expect(jelly.uniforms.uSeamRandomness.value).toBeCloseTo(0.4, 6);
    expect(jelly.uniforms.uSeamSplitCurve.value).toBeCloseTo(1.2, 6);
    expect(jelly.uniforms.uSeamRimDark.value).toBeCloseTo(0.5, 6);
    expect(jelly.uniforms.uSeamRimWidth.value).toBeCloseTo(0.08, 6);
    expect(jelly.uniforms.uSeamPinkSheen.value).toBeCloseTo(1.1, 6);

    jelly.setRupture(0.10, 4.2);
    expect(jelly.uniforms.uRupture.value).toBeCloseTo(0.10, 6);
    expect(jelly.uniforms.uRuptureSeed.value).toBeCloseTo(4.2, 6);
    expect(jelly.outlineMesh.visible).toBe(true);

    // At eyePopPoint = 0.80, eyes remain visible at r = 0.55 and hide past 0.80
    jelly.setRupture(0.55, 4.2);
    expect(jelly.uniforms.uRupture.value).toBeCloseTo(0.55, 6);
    expect(jelly.outlineMesh.visible).toBe(false);
    expect(jelly.leftArmOutline.visible).toBe(false);
    expect(jelly.rightArmOutline.visible).toBe(false);
    expect(jelly.eyes[0].visible).toBe(true);

    jelly.setRupture(0.85, 4.2);
    expect(jelly.eyes[0].visible).toBe(false);

    jelly.resetSoftBody();
    expect(jelly.uniforms.uRupture.value).toBe(0);
    expect(jelly.outlineMesh.visible).toBe(true);
    expect(jelly.eyes[0].visible).toBe(true);
  });

  test('softBody.applySwell(-0.8) shrinks cleanly with finite non-inverted geometry', () => {
    const jelly = createGlossyJelly();
    const template = createSoftBodyTemplate(jelly);
    const sb = createSoftBodyInstance(template);
    sb.applySwell(-0.8, 0);
    sb.skinToJelly(jelly);

    const pos = jelly.bodyMesh.geometry.attributes.position.array;
    const nor = jelly.bodyMesh.geometry.attributes.normal.array;
    let minY = Infinity, maxY = -Infinity;
    for (let i = 0; i < pos.length; i += 3) {
      expect(Number.isFinite(pos[i])).toBe(true);
      expect(Number.isFinite(pos[i + 1])).toBe(true);
      expect(Number.isFinite(pos[i + 2])).toBe(true);
      expect(Number.isFinite(nor[i])).toBe(true);
      if (pos[i + 1] < minY) minY = pos[i + 1];
      if (pos[i + 1] > maxY) maxY = pos[i + 1];
    }
    expect(maxY).toBeGreaterThan(minY);
  });

  test('jelly-model-studio.html toggles, Voronoi Break-Apart still controls, and all 48 sliders agree with DEFAULT_PHYSICS_PARAMS', () => {
    const html = readFileSync('game/jelly-model-studio.html', 'utf8');
    expect(html).toContain('<button id="phys-cup">Detach Cup</button>');
    expect(html).not.toMatch(/<button\s+id="phys-cup"[^>]*\bclass="[^"]*\bon\b/);
    expect(html).toContain("document.getElementById('phys-cup').classList.toggle('on', !!physVals.cupDetach);");
    expect(html).toContain("document.getElementById('phys-wall').classList.toggle('on', !!physVals.backWall);");
    expect(html).toContain('id="rupture-preview"');
    expect(html).toContain('id="rupture-scrub"');
    expect(html).toContain('id="rupture-show-spray"');

    const sliderBlock = html.match(
      /const PHYS_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const SPLAT_SPREAD_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const SPLAT_LOOK_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const RUPTURE_SLIDERS = \[([\s\S]*?)\];/,
    );
    expect(sliderBlock).toBeTruthy();

    const combined = `${sliderBlock[1]}\n${sliderBlock[2]}\n${sliderBlock[3]}\n${sliderBlock[4]}`;
    const sliderRe = /key:\s*'([^']+)'[^}]*?min:\s*(-?[\d.]+),\s*max:\s*(-?[\d.]+)/g;
    const bounds = {};
    const matchedKeys = [];
    for (const m of combined.matchAll(sliderRe)) {
      const key = m[1];
      const min = Number(m[2]);
      const max = Number(m[3]);
      bounds[key] = { min, max };
      matchedKeys.push(key);
      const val = DEFAULT_PHYSICS_PARAMS[key];
      expect(typeof val, key).toBe('number');
      expect(val, `${key} >= ${min}`).toBeGreaterThanOrEqual(min);
      expect(val, `${key} <= ${max}`).toBeLessThanOrEqual(max);
    }
    expect(matchedKeys).toHaveLength(48);
    expect(bounds.swellMs.min).toBe(0);
    expect(bounds.ruptureSwellBoost.min).toBeLessThan(0);
  });

  test('DEFAULT_JIGGLE_INTENSITY and studio UI default jiggle physics to 50%', () => {
    expect(DEFAULT_JIGGLE_INTENSITY).toBe(0.5);
    const html = readFileSync('game/jelly-model-studio.html', 'utf8');
    expect(html).toContain('<input id="jiggle-slider" type="range" min="0" max="150" step="5" value="50">');
    expect(html).toContain('<span class="param-val" id="jiggle-val">50%</span>');
    expect(html).toContain('data-mode="faces"');
    expect(html).toContain('id="face-grid"');
    expect(html).toContain('id="anim-face-select"');
  });

  test('FACES catalog provides 20 distinct faces and all apply cleanly to jelly-model', () => {
    expect(FACES.length).toBeGreaterThanOrEqual(20);
    const ids = FACES.map(f => f.id);
    expect(new Set(ids).size).toBe(FACES.length);
    for (const required of [
      'normal', 'happy', 'joy', 'angry', 'furious', 'sad', 'crying',
      'sleepy', 'asleep', 'crazed', 'manic', 'evil', 'smug',
      'suspicious', 'startled', 'dazed', 'ko', 'goofy', 'love', 'starry',
    ]) {
      expect(FACES_BY_ID[required], required).toBeTruthy();
    }
    expect(resolveFaceSpec('closed').id).toBe('asleep');

    const jelly = createGlossyJelly();
    for (const f of FACES) {
      jelly.setExpression(f.id);
      expect(jelly.currentExpr).toBe(f.id);
      for (const eye of jelly.eyes) {
        expect(Number.isFinite(eye.scale.x)).toBe(true);
        expect(Number.isFinite(eye.scale.y)).toBe(true);
      }
    }

    // Normal hides all face extras
    jelly.setExpression('normal');
    expect(jelly.faceExtras.browL.visible).toBe(false);
    expect(jelly.faceExtras.browR.visible).toBe(false);
    expect(jelly.faceExtras.blushL.visible).toBe(false);
    expect(Object.values(jelly.faceExtras.mouths).some(m => m.visible)).toBe(false);

    // Eyes Only hides brows/mouth/blush/tears/sweat while keeping eyes or closed-eye arcs
    jelly.setExpression('crying');
    expect(jelly.faceExtras.browL.visible).toBe(true);
    expect(jelly.faceExtras.mouths.wail.visible).toBe(true);
    expect(jelly.faceExtras.eyeArcsL.wince.visible).toBe(true);
    jelly.setFaceExtrasVisible(false);
    expect(jelly.faceExtras.browL.visible).toBe(false);
    expect(jelly.faceExtras.mouths.wail.visible).toBe(false);
    expect(jelly.faceExtras.eyeArcsL.tearStream.visible).toBe(false);
    expect(jelly.faceExtras.eyeArcsL.wince.visible).toBe(true);
    jelly.setFaceExtrasVisible(true);

    // Rupture hides face groups along with eyes; reset restores clean normal
    jelly.setExpression('crazed');
    jelly.setRupture(0.85);
    expect(jelly.eyes[0].visible).toBe(false);
    expect(jelly.faceGroups.browGroup.visible).toBe(false);
    expect(jelly.faceGroups.mouthGroup.visible).toBe(false);
    jelly.resetSoftBody();
    expect(jelly.currentExpr).toBe('normal');
    expect(jelly.faceGroups.browGroup.visible).toBe(true);
    expect(jelly.faceExtras.browL.visible).toBe(false);
  });

  test('applyAnimation supports faceOverride on both procedural and simulated clips', () => {
    const jelly = createGlossyJelly();
    applyAnimation(jelly, 'walk', 0.25, { faceOverride: 'crazed' });
    expect(jelly.currentExpr).toBe('crazed');
    expect(jelly.faceExtras.mouths.deranged_grin.visible).toBe(true);

    applyAnimation(jelly, 'fly_back_center', 0.35, { faceOverride: 'angry' });
    expect(jelly.currentExpr).toBe('angry');
    expect(jelly.faceExtras.mouths.angry_scowl.visible).toBe(true);

    const pos = jelly.bodyMesh.geometry.attributes.position.array;
    for (let i = 0; i < pos.length; i++) {
      expect(Number.isFinite(pos[i])).toBe(true);
    }
  });
});
