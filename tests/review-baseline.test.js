import { describe, test, expect } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  REVIEW_DEFAULTS,
  FACING_PRESETS,
  formatFacingLabel,
  normalizeReviewPatch,
  parseReviewParams,
  serializeReviewParams,
} from '../game/island/review-state.js';

const SAMPLE_HEADWEAR = ['sun-hat-mini-40', 'sun-hat-mini-35', 'sun-hat-mini-45', 'sun-hat', 'visor-mint', 'cap-back', 'bucket-hat'];
const SAMPLE_EYEWEAR = ['cat-eye', 'aviators'];
const SAMPLE_FACE = ['moustache-classic'];
const SAMPLE_PROPS = ['champagne', 'drink-green', 'drink-yellow', 'ice-cream', 'phone', 'hot-dog'];

describe('review-state presets and formatting', () => {
  test('exports expected defaults and 7 facing presets', () => {
    expect(REVIEW_DEFAULTS.mode).toBe('pair');
    expect(REVIEW_DEFAULTS.atlasMode).toBe('full');
    expect(REVIEW_DEFAULTS.headwear).toBe('sun-hat-mini-40');
    expect(REVIEW_DEFAULTS.eyewear).toBeNull();
    expect(REVIEW_DEFAULTS.face).toBeNull();
    expect(REVIEW_DEFAULTS.prop).toBe('drink-green');
    expect(REVIEW_DEFAULTS.accTune).toEqual({ dx: 0, dy: 0, scale: 1 });
    expect(REVIEW_DEFAULTS.eyeTune).toEqual({ dx: 0, dy: 0, scale: 1 });
    expect(REVIEW_DEFAULTS.scalePreset).toBe('gameplay');
    expect(REVIEW_DEFAULTS.panel).toBe(true);
    expect(FACING_PRESETS).toHaveLength(7);
    expect(FACING_PRESETS.map(p => p.facing)).toEqual([0, 4, 8, 12, 16, 24, 28]);
  });

  test('formatFacingLabel formats angles and mirrored indicator', () => {
    expect(formatFacingLabel(0)).toBe('#0 · 0.0°');
    expect(formatFacingLabel(8)).toBe('#8 · 90.0°');
    expect(formatFacingLabel(16)).toBe('#16 · 180.0°');
    expect(formatFacingLabel(24)).toBe('#24 · 270.0° (mirrored)');
    expect(formatFacingLabel(-1)).toBe('#31 · 348.8° (mirrored)');
  });
});

describe('normalizeReviewPatch', () => {
  test('wraps facing and frame indices and clamps numeric bounds', () => {
    expect(normalizeReviewPatch({ facing: -1 }).facing).toBe(31);
    expect(normalizeReviewPatch({ facing: 33 }).facing).toBe(1);
    expect(normalizeReviewPatch({ facing: 32 }).facing).toBe(0);
    expect(normalizeReviewPatch({ frame: -2 }).frame).toBe(14);
    expect(normalizeReviewPatch({ frame: 17 }).frame).toBe(1);

    const clamped = normalizeReviewPatch({
      crowdCount: 999,
      rel: 0.1,
      jellyHeight: 250,
      turntableSpeed: 0,
      accTune: { dx: -99, dy: 99, scale: 5.0 },
      eyeTune: { dx: 99, dy: -99, scale: 0.1 },
    });
    expect(clamped.crowdCount).toBe(200);
    expect(clamped.rel).toBe(0.6);
    expect(clamped.jellyHeight).toBe(120);
    expect(clamped.turntableSpeed).toBe(1);
    expect(clamped.accTune).toEqual({ dx: -40, dy: 40, scale: 1.8 });
    expect(clamped.eyeTune).toEqual({ dx: 40, dy: -40, scale: 0.4 });
  });

  test('maps unknown or none accessories to null and invalid enums to defaults', () => {
    const out = normalizeReviewPatch({
      mode: 'bogus',
      backdrop: 'void',
      atlasMode: 'ultra',
      pose: 'dance',
      blinkMode: 'wink',
      scalePreset: 'planet',
      col: 'not-a-hex',
      headwear: 'missing-hat',
      eyewear: 'missing-shades',
      face: 'missing-stache',
      prop: 'none',
    }, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);

    expect(out).toEqual({
      mode: 'pair',
      backdrop: 'island-plaza',
      atlasMode: 'full',
      pose: 'idle',
      blinkMode: 'auto',
      scalePreset: 'gameplay',
      col: REVIEW_DEFAULTS.col,
      headwear: null,
      eyewear: null,
      face: null,
      prop: null,
    });
  });

  test('supports legacy head and rightHand patch aliases with primary key precedence', () => {
    expect(normalizeReviewPatch({ head: 'sun-hat', rightHand: 'champagne' }, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE)).toEqual({
      headwear: 'sun-hat',
      prop: 'champagne',
    });
    expect(normalizeReviewPatch({
      headwear: 'sun-hat-mini-40',
      head: 'sun-hat',
      prop: 'champagne',
      rightHand: 'drink-green',
    }, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE)).toEqual({
      headwear: 'sun-hat-mini-40',
      prop: 'champagne',
    });
  });

  test('preserves partial accTune and eyeTune updates without clobbering unspecified keys', () => {
    expect(normalizeReviewPatch({ accTune: { dx: 120 } })).toEqual({ accTune: { dx: 40 } });
    expect(normalizeReviewPatch({ eyeTune: { dy: -120 } })).toEqual({ eyeTune: { dy: -40 } });
  });
});

describe('parseReviewParams / serializeReviewParams', () => {
  test('round-trip preserves valid values including headwear, eyewear, prop, lite atlas, and panel=0', () => {
    const input = {
      mode: 'crowd',
      crowdCount: 150,
      backdrop: 'neutral-dark',
      shadows: false,
      atlasMode: 'lite',
      col: '#4fdcb9',
      headwear: 'sun-hat-mini-40',
      eyewear: 'cat-eye',
      face: 'moustache-classic',
      prop: 'champagne',
      rel: 1.25,
      jellyHeight: 72,
      accTune: { dx: -6.5, dy: 14, scale: 1.35 },
      eyeTune: { dx: 2.5, dy: -2, scale: 1.25 },
      facing: 28,
      turntable: true,
      turntableSpeed: 12,
      pose: 'walk',
      paused: true,
      frame: 11,
      blinkMode: 'closed',
      jiggle: false,
      scalePreset: 'max-scope',
      mobileFrame: true,
      panel: false,
    };

    const serialized = serializeReviewParams(input);
    expect(serialized.startsWith('review=1&')).toBe(true);
    expect(serializeReviewParams(input)).toBe(serialized);

    const parsed = parseReviewParams(serialized, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);
    expect(parsed).toEqual(input);
  });

  test('round-trip preserves null headwear, eyewear, face, and prop as bare candidates', () => {
    const serialized = serializeReviewParams({
      ...REVIEW_DEFAULTS,
      headwear: null,
      eyewear: null,
      face: null,
      prop: null,
      scalePreset: 'closeup',
    });
    const parsed = parseReviewParams(`?${serialized}`, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);
    expect(parsed.headwear).toBeNull();
    expect(parsed.eyewear).toBeNull();
    expect(parsed.face).toBeNull();
    expect(parsed.prop).toBeNull();
    expect(parsed.scalePreset).toBe('closeup');
  });

  test('supports backward-compatible ?head= and ?rightHand= aliases with primary precedence', () => {
    const legacy = parseReviewParams('?head=sun-hat&rightHand=hot-dog', SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);
    expect(legacy.headwear).toBe('sun-hat');
    expect(legacy.prop).toBe('hot-dog');

    const precedence = parseReviewParams(
      '?headwear=sun-hat-mini-40&head=sun-hat&eyewear=aviators&face=moustache-classic&prop=champagne&rightHand=drink-green',
      SAMPLE_HEADWEAR,
      SAMPLE_PROPS,
      SAMPLE_EYEWEAR,
      SAMPLE_FACE,
    );
    expect(precedence.headwear).toBe('sun-hat-mini-40');
    expect(precedence.eyewear).toBe('aviators');
    expect(precedence.face).toBe('moustache-classic');
    expect(precedence.prop).toBe('champagne');
  });

  test('normalizes out-of-range params, unknown IDs, invalid enums, and empty numeric fields', () => {
    const query = [
      'review=1',
      'mode=invalid',
      'crowd=',
      'backdrop=space',
      'shadows=0',
      'atlas=mega',
      'col=abc',
      'headwear=crown',
      'eyewear=monocle',
      'face=beard',
      'prop=trident',
      'rel=9',
      'height=4',
      'dx=-80',
      'dy=80',
      'accScale=0.1',
      'edx=80',
      'edy=-80',
      'eyeScale=4.2',
      'facing=-1',
      'turntable=1',
      'pose=fly',
      'paused=1',
      'frame=19',
      'blink=half',
      'jiggle=0',
      'scale=zoom',
      'mobile=1',
      'panel=0',
    ].join('&');

    const parsed = parseReviewParams(query, SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);
    expect(parsed.mode).toBe('pair');
    expect(parsed.crowdCount).toBe(REVIEW_DEFAULTS.crowdCount);
    expect(parsed.backdrop).toBe('island-plaza');
    expect(parsed.shadows).toBe(false);
    expect(parsed.atlasMode).toBe('full');
    expect(parsed.col).toBe('#aabbcc');
    expect(parsed.headwear).toBeNull();
    expect(parsed.eyewear).toBeNull();
    expect(parsed.face).toBeNull();
    expect(parsed.prop).toBeNull();
    expect(parsed.rel).toBe(1.5);
    expect(parsed.jellyHeight).toBe(16);
    expect(parsed.accTune).toEqual({ dx: -40, dy: 40, scale: 0.4 });
    expect(parsed.eyeTune).toEqual({ dx: 40, dy: -40, scale: 1.8 });
    expect(parsed.facing).toBe(31);
    expect(parsed.turntable).toBe(true);
    expect(parsed.pose).toBe('idle');
    expect(parsed.paused).toBe(true);
    expect(parsed.frame).toBe(3);
    expect(parsed.blinkMode).toBe('auto');
    expect(parsed.jiggle).toBe(false);
    expect(parsed.scalePreset).toBe('gameplay');
    expect(parsed.mobileFrame).toBe(true);
    expect(parsed.panel).toBe(false);

    const wrapUp = parseReviewParams('?facing=33', SAMPLE_HEADWEAR, SAMPLE_PROPS, SAMPLE_EYEWEAR, SAMPLE_FACE);
    expect(wrapUp.facing).toBe(1);
  });
});

describe('production build isolation', () => {
  test('game/island/index.html does not statically load review.js or review.css and gates review imports on !data-play', () => {
    const html = readFileSync('game/island/index.html', 'utf8');
    expect(html).not.toMatch(/<script\b[^>]*\bsrc=["'][^"']*review\.js(?:\?[^"']*)?["']/i);
    expect(html).not.toMatch(/<link\b[^>]*\bhref=["'][^"']*review\.css(?:\?[^"']*)?["']/i);
    expect(html).toContain("document.body.hasAttribute('data-play')");
    expect(html).toContain('if (!isPlay)');

    // Simulate production HTML transform from scripts/pages.mjs
    const prodHtml = html
      .replace('<body>', '<body data-play>')
      .replace(/<aside id="panel">[\s\S]*?<\/aside>\n/, '');
    expect(prodHtml).toContain('<body data-play>');
    expect(prodHtml).not.toContain('id="panel"');
    expect(prodHtml).not.toMatch(/<script\b[^>]*\bsrc=["'][^"']*review\.js/i);
    expect(prodHtml).not.toMatch(/<link\b[^>]*\bhref=["'][^"']*review\.css/i);
  });

  test('scripts/pages.mjs strips #panel, keeps dist/index.html in data-play, and emits dist/review.html with data-review', () => {
    const pagesSrc = readFileSync('scripts/pages.mjs', 'utf8');
    expect(pagesSrc).toContain('<body data-play>');
    expect(pagesSrc).toContain('<body data-review>');
    expect(pagesSrc).toContain('<base href="./concepts/island/">');
    expect(pagesSrc).toMatch(/\.replace\([^)]*<aside id="panel">/);
    expect(pagesSrc).toContain("writeFileSync(`${islandDir}/index.html`, island)");
    expect(pagesSrc).toContain("writeFileSync('dist/index.html'");
    expect(pagesSrc).toContain("writeFileSync('dist/review.html'");
    expect(pagesSrc).toContain('game/island/review.js');
    expect(pagesSrc).toContain('game/island/review.css');
    expect(pagesSrc).toContain('game/island/review-state.js');

    if (existsSync('dist/index.html') && existsSync('dist/review.html')) {
      const distIndex = readFileSync('dist/index.html', 'utf8');
      const distIslandIndex = readFileSync('dist/concepts/island/index.html', 'utf8');
      const distReview = readFileSync('dist/review.html', 'utf8');

      expect(distIndex).toContain('<body data-play>');
      expect(distIndex).toContain('<base href="./concepts/island/">');
      expect(distIndex).not.toContain('id="panel"');
      expect(distIndex).not.toContain('<body data-review>');

      expect(distIslandIndex).toContain('<body data-play>');
      expect(distIslandIndex).not.toContain('id="panel"');
      expect(distIslandIndex).not.toContain('<body data-review>');

      expect(distReview).toContain('<body data-review>');
      expect(distReview).toContain('<base href="./concepts/island/">');
      expect(distReview).not.toContain('id="panel"');
      expect(distReview).not.toContain('<body data-play>');
    }
  });
});

describe('24deg-baseline integrity', () => {
  test('baseline.json parses, records ~24.06° (0.42 rad) pitch, and every referenced PNG is valid', () => {
    const baseDir = join('docs', 'baselines', '24deg-baseline');
    const baseline = JSON.parse(readFileSync(join(baseDir, 'baseline.json'), 'utf8'));

    expect(typeof baseline.sourceCommit).toBe('string');
    expect(baseline.sourceCommit).toMatch(/^[0-9a-f]{40}$/);
    expect(Number.isFinite(baseline.pitch)).toBe(true);
    expect(baseline.pitch).toBeCloseTo(0.42, 2);
    expect(Number.isFinite(baseline.pitchDeg)).toBe(true);
    expect(baseline.pitchDeg).toBeCloseTo(24.06, 1);
    expect(baseline.viewport).toEqual([1280, 800]);
    expect(Array.isArray(baseline.captures)).toBe(true);
    expect(baseline.captures).toHaveLength(10);

    const pngMagic = Buffer.from('89504e470d0a1a0a', 'hex');
    for (const capture of baseline.captures) {
      expect(typeof capture.file).toBe('string');
      expect(typeof capture.query).toBe('string');
      expect(typeof capture.description).toBe('string');
      const pngPath = join(baseDir, capture.file);
      expect(existsSync(pngPath)).toBe(true);
      const header = readFileSync(pngPath).subarray(0, 8);
      expect(header.equals(pngMagic)).toBe(true);
    }
  });
});
