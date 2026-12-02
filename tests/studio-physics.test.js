import { describe, test, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { createGlossyJelly } from '../game/jelly-model.js';
import {
  OFFICIAL_PHYSICS_PARAMS,
  createSoftBodyTemplate,
  createSoftBodyInstance,
} from '../game/jelly-softbody.js';
import { DEFAULT_PHYSICS_PARAMS } from '../game/jelly-physics-lab.js';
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

  test('DEFAULT_PHYSICS_PARAMS re-exports OFFICIAL_PHYSICS_PARAMS with identical JSON serialization', () => {
    expect(DEFAULT_PHYSICS_PARAMS).toBe(OFFICIAL_PHYSICS_PARAMS);
    expect(JSON.stringify(DEFAULT_PHYSICS_PARAMS, null, 2)).toBe(
      JSON.stringify(EXPECTED_OFFICIAL_PARAMS, null, 2),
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

  test('jelly-model-studio.html toggles and slider bounds agree with OFFICIAL_PHYSICS_PARAMS', () => {
    const html = readFileSync('game/jelly-model-studio.html', 'utf8');
    expect(html).toContain('<button id="phys-cup">Detach Cup</button>');
    expect(html).not.toMatch(/<button\s+id="phys-cup"[^>]*\bclass="[^"]*\bon\b/);
    expect(html).toContain("document.getElementById('phys-cup').classList.toggle('on', !!physVals.cupDetach);");
    expect(html).toContain("document.getElementById('phys-wall').classList.toggle('on', !!physVals.backWall);");

    const sliderBlock = html.match(
      /const PHYS_SLIDERS = \[([\s\S]*?)\];[\s\S]*?const SPLAT_SLIDERS = \[([\s\S]*?)\];/,
    );
    expect(sliderBlock).toBeTruthy();

    const combined = `${sliderBlock[1]}\n${sliderBlock[2]}`;
    const sliderRe = /key:\s*'([^']+)'[^}]*?min:\s*([\d.]+),\s*max:\s*([\d.]+)/g;
    const matchedKeys = [];
    for (const m of combined.matchAll(sliderRe)) {
      const key = m[1];
      const min = Number(m[2]);
      const max = Number(m[3]);
      matchedKeys.push(key);
      const val = OFFICIAL_PHYSICS_PARAMS[key];
      expect(typeof val, key).toBe('number');
      expect(val, `${key} >= ${min}`).toBeGreaterThanOrEqual(min);
      expect(val, `${key} <= ${max}`).toBeLessThanOrEqual(max);
    }
    expect(matchedKeys).toHaveLength(15);
  });
});
