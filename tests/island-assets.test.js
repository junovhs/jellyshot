import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { CAMERA_PITCH, CAMERA_PITCH_DEG, BASELINE_PITCH, PITCH_SIN, PITCH_COS, parsePitchParam } from '../game/projection.js';
import { ASSETS, ASSETS_BY_ID, OUTFIT_PRESETS, SLOTS, validateCatalog, catalogHash } from '../game/jelly-assets.js';

const island = 'game/island';
const sheets = join(island, 'assets/jellies');
const load = (file, key) => {
  const context = { window: {} };
  vm.runInNewContext(readFileSync(join(sheets, file), 'utf8'), context, { filename: file });
  return context.window[key];
};
const cel = load('cel-manifest.js', 'JELLY_CEL');
const hit = load('hit-manifest.js', 'JELLY_HIT');
const dimensions = file => {
  const png = readFileSync(join(sheets, file.split('?')[0]));
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};
function rect(r, w, h) {
  expect(r).toHaveLength(6);
  expect(r.every(Number.isFinite)).toBe(true);
  expect(r[0]).toBeGreaterThanOrEqual(0);
  expect(r[1]).toBeGreaterThanOrEqual(0);
  expect(r[2]).toBeGreaterThan(0);
  expect(r[3]).toBeGreaterThan(0);
  expect(r[0] + r[2]).toBeLessThanOrEqual(w);
  expect(r[1] + r[3]).toBeLessThanOrEqual(h);
}
describe('canonical shared-body atlas', () => {
  test('walking and hit bakes share one projection and valid directional convention', () => {
    expect(cel.pitch).toBeCloseTo(hit.pitch, 8);
    expect(cel.pitch).toBeCloseTo(CAMERA_PITCH, 6);
    expect(hit.pitch).toBeCloseTo(CAMERA_PITCH, 6);
    expect(cel.pitch).toBeGreaterThan(0);
    expect(cel.pitch).toBeLessThan(Math.PI / 2);
    expect(cel.dirs).toBe(32);
    // canonical glossy bake (2026-12-03): the studio's glossy jelly, never mirrored (its shine is fixed to the view)
    expect(cel.look).toBe('glossy');
    expect(cel.bodyMirror).toBe(false);
    expect(cel.dirs % cel.bodyDirs).toBe(0);
    expect(cel.refColour).toMatch(/^#[0-9a-f]{6}$/i);
    expect(cel.idleFrame).toBe(cel.frames);
    expect(cel.body.cells).toHaveLength(cel.bodyDirs * (cel.frames + 1));
    expect(cel.sockets).toHaveLength(cel.dirs * (cel.frames + 1));
    for (const s of cel.sockets) {
      expect(s).toHaveLength(4);
      expect(s.every(Number.isFinite)).toBe(true);
      expect([0, 1]).toContain(s[3]);
    }
  });
  test('texture files exist and original sizes match metadata', () => {
    for (const key of ['a', 'b']) expect(dimensions(cel.files[key])).toEqual([cel.body.w, cel.body.h]);
    expect(dimensions(cel.files.acc)).toEqual([cel.acc.w, cel.acc.h]);
    expect(Object.keys(hit.files)).toEqual(['a']);   // glossy clips: one colour sheet, face included
    expect(dimensions(hit.files.a)).toEqual([hit.sheet.w, hit.sheet.h]);
  });
  test('cells, accessory pivots and anchor metadata remain in the atlas contract', () => {
    for (const r of cel.body.cells) rect(r, cel.body.w, cel.body.h);
    for (const [id, group] of Object.entries(cel.acc.groups)) {
      expect(['eye', 'headwear', 'eyewear', 'face', 'rightHand']).toContain(group.kind);
      expect(group.cells, id).toHaveLength(cel.dirs);
      expect(group.off, id).toHaveLength(cel.dirs);
      for (const r of group.cells) rect(r, cel.acc.w, cel.acc.h);
      for (const p of group.off) {
        expect(p).toHaveLength(2);
        expect(p.every(Number.isFinite)).toBe(true);
      }
    }
    expect(cel.acc.groups.eyeL.kind).toBe('eye');
    expect(cel.acc.groups.eyeR.kind).toBe('eye');
  });
  test('recorded hit clips reference valid frame rectangles', () => {
    expect(hit.look).toBe('glossy');
    expect(hit.refColour).toBe(cel.refColour);
    expect(hit.clips.length).toBe(hit.headings.length * 5);   // every heading x the five hit spots
    for (const clip of hit.clips) {
      expect(hit.headings).toContain(clip.heading);
      expect(clip.facing).toBe(Math.round(clip.heading / 11.25) % 32);
      expect(clip.landed).toBeGreaterThan(0);
      expect(clip.landed).toBeLessThan(clip.frames.length);
      expect(clip.frames.length).toBeGreaterThan(0);
      for (const frame of clip.frames) {
        rect(frame.r, hit.sheet.w, hit.sheet.h);
        expect(Number.isFinite(frame.t)).toBe(true);
        expect(Number.isFinite(frame.h)).toBe(true);
      }
    }
  });
});
describe('active island files', () => {
  test('the root developer entry and actual island runtime resolve', () => {
    expect(readFileSync('index.html', 'utf8')).toContain('./game/island/index.html');
    const html = readFileSync(join(island, 'index.html'), 'utf8');
    for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
      const path = match[1].split('?')[0];
      if (path.startsWith('http') || path.startsWith('#')) continue;
      expect(existsSync(join(island, path)), path).toBe(true);
    }
    expect(existsSync(join(island, 'jelly-world.js'))).toBe(true);
    expect(existsSync('game/jelly-cel.js')).toBe(true);
  });
  test('all declared environment sprites exist', () => {
    const context = { window: {} };
    for (const [kind, key] of [['foliage', 'FOLIAGE_SPRITES'], ['props', 'PROP_SPRITES']]) {
      vm.runInNewContext(readFileSync(join(island, 'assets', kind, 'manifest.js'), 'utf8'), context);
      for (const sprite of context.window[key]) {
        expect(existsSync(join(island, 'assets', kind, sprite.id + '.webp')), sprite.id).toBe(true);
      }
    }
  });
  test('the offline rig mesh and metadata are paired', () => {
    const metadata = JSON.parse(readFileSync('game/assets/jelly-body.json', 'utf8'));
    expect(statSync(join('game', metadata.file)).size).toBe(metadata.bytes);
  });
});

describe('camera projection module', () => {
  test('exports canonical 18° pitch constants and validates pitch query parameters', () => {
    expect(CAMERA_PITCH_DEG).toBe(18);
    expect(CAMERA_PITCH).toBeCloseTo(Math.PI / 10, 10);
    expect(BASELINE_PITCH).toBe(0.42);
    expect(PITCH_SIN).toBeCloseTo(Math.sin(CAMERA_PITCH), 10);
    expect(PITCH_COS).toBeCloseTo(Math.cos(CAMERA_PITCH), 10);

    expect(parsePitchParam('')).toBe(CAMERA_PITCH);
    expect(parsePitchParam('?pitch=0.42')).toBeCloseTo(0.42, 10);
    expect(parsePitchParam('?pitchDeg=24')).toBeCloseTo(24 * Math.PI / 180, 10);
    expect(parsePitchParam('?pitch=0')).toBe(CAMERA_PITCH);
    expect(parsePitchParam('?pitch=2')).toBe(CAMERA_PITCH);
    expect(parsePitchParam('?pitchDeg=90')).toBe(CAMERA_PITCH);
    expect(parsePitchParam('?pitchDeg=-5')).toBe(CAMERA_PITCH);
    expect(parsePitchParam('?pitch=NaN')).toBe(CAMERA_PITCH);
  });
});

describe('asset catalog and baked manifest parity', () => {
  test('validateCatalog passes on real catalog and rejects duplicate IDs, unknown slots, and broken presets', () => {
    const result = validateCatalog();
    expect(result.ok).toBe(true);
    expect(result.count).toBe(ASSETS.length);
    expect(validateCatalog(ASSETS, OUTFIT_PRESETS).ok).toBe(true);

    expect(() => validateCatalog([ASSETS[0], ASSETS[0]], {})).toThrow(/Duplicate/);
    expect(() => validateCatalog([{ ...ASSETS[0], slot: 'shoulders' }], {})).toThrow(/unknown slot/);
    expect(() => validateCatalog(ASSETS, { broken: { headwear: 'missing-asset' } })).toThrow(/unknown asset/);
    expect(() => validateCatalog(ASSETS, { broken: { headwear: 'cat-eye' } })).toThrow(/wrong slot/);
  });

  test('cel manifest v4 matches catalog slots, hash, and accessory groups', () => {
    expect(cel.version).toBe(5);
    expect(cel.slots).toEqual(SLOTS);
    expect(cel.catalogHash).toBe(catalogHash(ASSETS));

    for (const asset of ASSETS) {
      expect(ASSETS_BY_ID[asset.id]).toBe(asset);
      expect(typeof asset.detachOnHit).toBe('boolean');
      if (asset.source.type === 'image') {
        const imgPath = join('game', asset.source.path);
        expect(existsSync(imgPath), imgPath).toBe(true);
        expect(readFileSync(imgPath).subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      }
      const group = cel.acc.groups[asset.id];
      expect(group, asset.id).toBeDefined();
      expect(group.kind, asset.id).toBe(asset.slot);
      expect(group.detachOnHit, asset.id).toBe(asset.detachOnHit);
    }
  });

  test('scripts/pages.mjs copies only island runtime + shared modules and excludes raw 2D assets', () => {
    const pagesSrc = readFileSync('scripts/pages.mjs', 'utf8');
    expect(pagesSrc).toContain("cpSync('game/island'");
    expect(pagesSrc).toContain('game/island/assets/src');
    expect(pagesSrc).toContain('game/jelly-assets.js');
    expect(pagesSrc).toContain('game/jelly-cel.js');
    expect(pagesSrc).toContain('game/projection.js');
    expect(pagesSrc).toContain('sizes.json');
    expect(pagesSrc).not.toContain('assets/2d');
    if (existsSync('dist')) {
      expect(existsSync('dist/concepts/assets/2d')).toBe(false);
      expect(existsSync('dist/assets/2d')).toBe(false);
    }
  });

  test('dist lite atlases exist with ~25% pixel count and matching sizes.json', () => {
    const distLiteDir = 'dist/concepts/island/assets/jellies/lite';
    const sizesPath = join(distLiteDir, 'sizes.json');
    if (!existsSync(sizesPath)) return;

    const sizes = JSON.parse(readFileSync(sizesPath, 'utf8'));
    const expectedFiles = [
      ...Object.values(cel.files),
      ...Object.values(hit.files),
    ].map(entry => entry.split('?')[0]);

    for (const file of expectedFiles) {
      const [origW, origH] = dimensions(file);
      expect(sizes[file], file).toEqual([origW, origH]);

      const litePath = join(distLiteDir, file);
      expect(existsSync(litePath), litePath).toBe(true);
      const png = readFileSync(litePath);
      expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      const w = png.readUInt32BE(16);
      const h = png.readUInt32BE(20);
      expect(w, `${file} lite width`).toBe(Math.ceil(origW / 2));
      expect(h, `${file} lite height`).toBe(Math.ceil(origH / 2));
      expect(w * h, `${file} lite pixel budget`).toBeLessThanOrEqual(0.27 * origW * origH);
    }
  });
});
