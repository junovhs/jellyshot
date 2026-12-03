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
  computeBurstLayout,
} from '../game/jelly-physics-lab.js';
import { ANIMATIONS, getSimulatedClip } from '../game/jelly-animations.js';

const EXPECTED_OFFICIAL_PARAMS = {
  impulse: 7.5,
  lift: 1.75,
  spin: 16,
  firmness: 0.12,
  jiggleDamping: 0.2,
  bounciness: 0.42,
  friction: 0.65,
  craterSize: 0.52,
  timeScale: 1.05,
  cupDetach: false,
  backWall: false,
  dropletCount: 32,
  burstSpread: 0.8,
  splatThickness: 2,
  lipRim: 0.3,
  glossStrength: 1.2,
  innerGlow: 0.45,
  swellMs: 190,
};

describe('official soft-body physics & liquid splat settings (DEC-24)', () => {
  test('OFFICIAL_PHYSICS_PARAMS is frozen and matches the exact 18-key owner preset', () => {
    expect(Object.isFrozen(OFFICIAL_PHYSICS_PARAMS)).toBe(true);
    expect(Object.keys(OFFICIAL_PHYSICS_PARAMS)).toEqual(Object.keys(EXPECTED_OFFICIAL_PARAMS));
    expect(OFFICIAL_PHYSICS_PARAMS).toEqual(EXPECTED_OFFICIAL_PARAMS);
  });

  test('DEFAULT_PHYSICS_PARAMS preserves all 18 DEC-24 keys and adds all 16 splat design keys', () => {
    expect(Object.isFrozen(DEFAULT_PHYSICS_PARAMS)).toBe(true);
    expect(Object.isFrozen(DEFAULT_SPLAT_DESIGN_PARAMS)).toBe(true);
    expect(Object.keys(DEFAULT_SPLAT_DESIGN_PARAMS)).toHaveLength(16);

    for (const [key, val] of Object.entries(EXPECTED_OFFICIAL_PARAMS)) {
      expect(DEFAULT_PHYSICS_PARAMS[key], key).toBe(val);
    }
    for (const [key, val] of Object.entries(DEFAULT_SPLAT_DESIGN_PARAMS)) {
      expect(DEFAULT_PHYSICS_PARAMS[key], key).toBe(val);
    }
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
    expect(a.chunkDefs).toHaveLength(DEFAULT_PHYSICS_PARAMS.chunkCount);
    expect(a.centerStamps).toHaveLength(1 + DEFAULT_PHYSICS_PARAMS.centerLobes);

    for (const d of a.dropletDefs) {
      for (const v of [d.landX, d.landZ, d.r, d.vx, d.vy, d.vz, d.rx, d.rz, d.angle]) {
        expect(Number.isFinite(v)).toBe(true);
      }
    }

    const noCenter = computeBurstLayout(origin, dir, 4242, { centerPoolSize: 0, chunkCount: 0 });
    expect(noCenter.centerStamps).toHaveLength(0);
    expect(noCenter.chunkDefs).toHaveLength(0);

    const wide = computeBurstLayout(origin, dir, 4242, { burstSpread: 2.0 });
    const meanRadius = arr => arr.reduce((s, d) => s + Math.hypot(d.landX, d.landZ), 0) / arr.length;
    expect(meanRadius(wide.dropletDefs)).toBeGreaterThan(meanRadius(a.dropletDefs) * 1.6);

    const stretched = computeBurstLayout(origin, dir, 4242, { dropStretch: 2.4 });
    const flat = computeBurstLayout(origin, dir, 4242, { dropStretch: 0.0 });
    const meanAspect = arr => arr.reduce((s, d) => s + d.rx / d.rz, 0) / arr.length;
    expect(meanAspect(stretched.dropletDefs)).toBeGreaterThan(meanAspect(flat.dropletDefs));
    expect(meanAspect(flat.dropletDefs)).toBeCloseTo(1.0, 5);
  });

  test('jelly-model-studio.html toggles and all slider bounds agree with DEFAULT_PHYSICS_PARAMS', () => {
    const html = readFileSync('game/jelly-model-studio.html', 'utf8');
    expect(html).toContain('<button id="phys-cup">Detach Cup</button>');
    expect(html).not.toMatch(/<button\s+id="phys-cup"[^>]*\bclass="[^"]*\bon\b/);
    expect(html).toContain("document.getElementById('phys-cup').classList.toggle('on', !!physVals.cupDetach);");
    expect(html).toContain("document.getElementById('phys-wall').classList.toggle('on', !!physVals.backWall);");

    const sliderBlock = html.match(
      /const PHYS_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const SPLAT_SPREAD_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const SPLAT_LOOK_SLIDERS = \[([\s\S]*?)\];/,
    );
    expect(sliderBlock).toBeTruthy();

    const combined = `${sliderBlock[1]}\n${sliderBlock[2]}\n${sliderBlock[3]}`;
    const sliderRe = /key:\s*'([^']+)'[^}]*?min:\s*([\d.]+),\s*max:\s*([\d.]+)/g;
    const matchedKeys = [];
    for (const m of combined.matchAll(sliderRe)) {
      const key = m[1];
      const min = Number(m[2]);
      const max = Number(m[3]);
      matchedKeys.push(key);
      const val = DEFAULT_PHYSICS_PARAMS[key];
      expect(typeof val, key).toBe('number');
      expect(val, `${key} >= ${min}`).toBeGreaterThanOrEqual(min);
      expect(val, `${key} <= ${max}`).toBeLessThanOrEqual(max);
    }
    expect(matchedKeys).toHaveLength(31);
  });
});
