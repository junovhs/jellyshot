/** Pure state normalization and URL query codec for the Jellyshot island review studio. */

export const REVIEW_DEFAULTS = Object.freeze({
  mode: 'pair',
  crowdCount: 60,
  backdrop: 'island-plaza',
  shadows: true,
  atlasMode: 'full',
  col: '#ff5a6e',
  headwear: 'sun-hat-mini-40',
  eyewear: null,
  face: null,
  prop: 'drink-green',
  rel: 1.0,
  jellyHeight: 40,
  accTune: Object.freeze({ dx: 0, dy: 0, scale: 1.0 }),
  eyeTune: Object.freeze({ dx: 0, dy: 0, scale: 1.0 }),
  facing: 0,
  turntable: false,
  turntableSpeed: 6,
  pose: 'idle',
  paused: false,
  frame: 0,
  blinkMode: 'auto',
  jiggle: true,
  scalePreset: 'gameplay',
  mobileFrame: false,
  panel: true,
});

export const FACING_PRESETS = Object.freeze([
  Object.freeze({ label: 'Front', facing: 0 }),
  Object.freeze({ label: '3/4 R', facing: 4 }),
  Object.freeze({ label: 'Side R', facing: 8 }),
  Object.freeze({ label: 'Rear 3/4', facing: 12 }),
  Object.freeze({ label: 'Rear', facing: 16 }),
  Object.freeze({ label: 'Side L', facing: 24 }),
  Object.freeze({ label: '3/4 L', facing: 28 }),
]);

const MODES = new Set(['pair', 'crowd']);
const BACKDROPS = new Set(['island-plaza', 'island-occlusion', 'neutral-light', 'neutral-dark']);
const ATLAS_MODES = new Set(['full', 'lite']);
const POSES = new Set(['idle', 'walk']);
const BLINK_MODES = new Set(['auto', 'open', 'closed']);
const SCALE_PRESETS = new Set(['survey', 'gameplay', 'scope', 'max-scope', 'closeup']);

function clampNumber(value, min, max, fallback) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function wrapIndex(value, mod, fallback = 0) {
  if (value === '' || value === null || value === undefined || typeof value === 'boolean') return fallback;
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return ((Math.round(n) % mod) + mod) % mod;
}

function normalizeBool(value, fallback) {
  if (typeof value === 'boolean') return value;
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function normalizeHex(value, fallback) {
  if (typeof value !== 'string') return fallback;
  const trimmed = value.trim();
  if (/^#?[0-9a-f]{6}$/i.test(trimmed)) {
    return `#${trimmed.replace(/^#/, '').toLowerCase()}`;
  }
  if (/^#?[0-9a-f]{3}$/i.test(trimmed)) {
    const hex = trimmed.replace(/^#/, '').toLowerCase();
    return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
  }
  return fallback;
}

function normalizeAccessory(value, validIds = []) {
  if (value === null || value === undefined || value === '' || value === 'none') return null;
  if (typeof value !== 'string') return null;
  if (Array.isArray(validIds) && validIds.length > 0 && !validIds.includes(value)) return null;
  return value;
}

function formatDecimal(value, digits) {
  return String(Number(value.toFixed(digits)));
}

/** Formats a facing index (0..dirs-1) with angle and mirroring indicator. */
export function formatFacingLabel(facing, dirs = 32) {
  const safeDirs = Number.isFinite(Number(dirs)) && Number(dirs) > 0 ? Math.round(Number(dirs)) : 32;
  const wrapped = wrapIndex(facing, safeDirs, 0);
  const deg = (wrapped / safeDirs) * 360;
  const mirrored = wrapped > safeDirs / 2 ? ' (mirrored)' : '';
  return `#${wrapped} · ${deg.toFixed(1)}°${mirrored}`;
}

function normalizeTunePatch(tunePatch, defaults) {
  if (!tunePatch || typeof tunePatch !== 'object') return null;
  const tune = {};
  const hasTune = key => Object.prototype.hasOwnProperty.call(tunePatch, key) && tunePatch[key] !== undefined;
  if (hasTune('dx')) tune.dx = clampNumber(tunePatch.dx, -40, 40, defaults.dx);
  if (hasTune('dy')) tune.dy = clampNumber(tunePatch.dy, -40, 40, defaults.dy);
  if (hasTune('scale')) tune.scale = clampNumber(tunePatch.scale, 0.4, 1.8, defaults.scale);
  return Object.keys(tune).length > 0 ? tune : null;
}

/** Sanitizes and clamps a partial review state patch against valid bounds and asset lists. */
export function normalizeReviewPatch(patch, validHeadwear = [], validProps = [], validEyewear = [], validFace = []) {
  if (!patch || typeof patch !== 'object') return {};
  const has = key => Object.prototype.hasOwnProperty.call(patch, key) && patch[key] !== undefined;
  const out = {};

  if (has('mode')) out.mode = MODES.has(patch.mode) ? patch.mode : REVIEW_DEFAULTS.mode;
  if (has('crowdCount')) out.crowdCount = Math.round(clampNumber(patch.crowdCount, 0, 200, REVIEW_DEFAULTS.crowdCount));
  if (has('backdrop')) out.backdrop = BACKDROPS.has(patch.backdrop) ? patch.backdrop : REVIEW_DEFAULTS.backdrop;
  if (has('shadows')) out.shadows = normalizeBool(patch.shadows, REVIEW_DEFAULTS.shadows);
  if (has('atlasMode')) out.atlasMode = ATLAS_MODES.has(patch.atlasMode) ? patch.atlasMode : REVIEW_DEFAULTS.atlasMode;
  if (has('col')) out.col = normalizeHex(patch.col, REVIEW_DEFAULTS.col);
  if (has('headwear') || has('head')) {
    out.headwear = normalizeAccessory(has('headwear') ? patch.headwear : patch.head, validHeadwear);
  }
  if (has('eyewear')) out.eyewear = normalizeAccessory(patch.eyewear, validEyewear);
  if (has('face')) out.face = normalizeAccessory(patch.face, validFace);
  if (has('prop') || has('rightHand')) {
    out.prop = normalizeAccessory(has('prop') ? patch.prop : patch.rightHand, validProps);
  }
  if (has('rel')) out.rel = clampNumber(patch.rel, 0.6, 1.5, REVIEW_DEFAULTS.rel);
  if (has('jellyHeight')) out.jellyHeight = clampNumber(patch.jellyHeight, 16, 120, REVIEW_DEFAULTS.jellyHeight);

  if (has('accTune')) {
    const tune = normalizeTunePatch(patch.accTune, REVIEW_DEFAULTS.accTune);
    if (tune) out.accTune = tune;
  }
  if (has('eyeTune')) {
    const tune = normalizeTunePatch(patch.eyeTune, REVIEW_DEFAULTS.eyeTune);
    if (tune) out.eyeTune = tune;
  }

  if (has('facing')) out.facing = wrapIndex(patch.facing, 32, REVIEW_DEFAULTS.facing);
  if (has('turntable')) out.turntable = normalizeBool(patch.turntable, REVIEW_DEFAULTS.turntable);
  if (has('turntableSpeed')) out.turntableSpeed = clampNumber(patch.turntableSpeed, 1, 24, REVIEW_DEFAULTS.turntableSpeed);
  if (has('pose')) out.pose = POSES.has(patch.pose) ? patch.pose : REVIEW_DEFAULTS.pose;
  if (has('paused')) out.paused = normalizeBool(patch.paused, REVIEW_DEFAULTS.paused);
  if (has('frame')) out.frame = wrapIndex(patch.frame, 16, REVIEW_DEFAULTS.frame);
  if (has('blinkMode')) out.blinkMode = BLINK_MODES.has(patch.blinkMode) ? patch.blinkMode : REVIEW_DEFAULTS.blinkMode;
  if (has('jiggle')) out.jiggle = normalizeBool(patch.jiggle, REVIEW_DEFAULTS.jiggle);
  if (has('scalePreset')) out.scalePreset = SCALE_PRESETS.has(patch.scalePreset) ? patch.scalePreset : REVIEW_DEFAULTS.scalePreset;
  if (has('mobileFrame')) out.mobileFrame = normalizeBool(patch.mobileFrame, REVIEW_DEFAULTS.mobileFrame);
  if (has('panel')) out.panel = normalizeBool(patch.panel, REVIEW_DEFAULTS.panel);

  return out;
}

function mergeWithDefaults(patch) {
  return {
    ...REVIEW_DEFAULTS,
    ...patch,
    accTune: {
      ...REVIEW_DEFAULTS.accTune,
      ...(patch?.accTune ?? {}),
    },
    eyeTune: {
      ...REVIEW_DEFAULTS.eyeTune,
      ...(patch?.eyeTune ?? {}),
    },
  };
}

/** Parses URL query parameters into a normalized review state merged over REVIEW_DEFAULTS. */
export function parseReviewParams(search, validHeadwear = [], validProps = [], validEyewear = [], validFace = []) {
  const params = search instanceof URLSearchParams ? search : new URLSearchParams(search || '');
  const raw = {};

  if (params.has('mode')) raw.mode = params.get('mode');
  if (params.has('crowd')) raw.crowdCount = params.get('crowd');
  if (params.has('backdrop')) raw.backdrop = params.get('backdrop');
  if (params.has('shadows')) raw.shadows = params.get('shadows');
  if (params.has('atlas')) raw.atlasMode = params.get('atlas');
  if (params.has('col')) raw.col = params.get('col');
  if (params.has('headwear')) raw.headwear = params.get('headwear');
  else if (params.has('head')) raw.headwear = params.get('head');
  if (params.has('eyewear')) raw.eyewear = params.get('eyewear');
  if (params.has('face')) raw.face = params.get('face');
  if (params.has('prop')) raw.prop = params.get('prop');
  else if (params.has('rightHand')) raw.prop = params.get('rightHand');
  if (params.has('rel')) raw.rel = params.get('rel');
  if (params.has('height')) raw.jellyHeight = params.get('height');

  const parseTuneParams = (dxKey, dyKey, scaleKey) => {
    const tune = {};
    if (params.has(dxKey)) tune.dx = params.get(dxKey);
    if (params.has(dyKey)) tune.dy = params.get(dyKey);
    if (params.has(scaleKey)) tune.scale = params.get(scaleKey);
    return Object.keys(tune).length > 0 ? tune : null;
  };
  const accTune = parseTuneParams('dx', 'dy', 'accScale');
  if (accTune) raw.accTune = accTune;
  const eyeTune = parseTuneParams('edx', 'edy', 'eyeScale');
  if (eyeTune) raw.eyeTune = eyeTune;

  if (params.has('facing')) raw.facing = params.get('facing');
  if (params.has('turntable')) raw.turntable = params.get('turntable');
  if (params.has('turntableSpeed')) raw.turntableSpeed = params.get('turntableSpeed');
  if (params.has('pose')) raw.pose = params.get('pose');
  if (params.has('paused')) raw.paused = params.get('paused');
  if (params.has('frame')) raw.frame = params.get('frame');
  if (params.has('blink')) raw.blinkMode = params.get('blink');
  if (params.has('jiggle')) raw.jiggle = params.get('jiggle');
  if (params.has('scale')) raw.scalePreset = params.get('scale');
  if (params.has('mobile')) raw.mobileFrame = params.get('mobile');
  if (params.has('panel')) raw.panel = params.get('panel');

  return mergeWithDefaults(normalizeReviewPatch(raw, validHeadwear, validProps, validEyewear, validFace));
}

/** Serializes review state into a deterministic query string starting with review=1. */
export function serializeReviewParams(state) {
  const normalized = mergeWithDefaults(normalizeReviewPatch(state));
  const params = new URLSearchParams();
  params.set('review', '1');
  params.set('mode', normalized.mode);
  params.set('crowd', String(normalized.crowdCount));
  params.set('backdrop', normalized.backdrop);
  params.set('shadows', normalized.shadows ? '1' : '0');
  params.set('atlas', normalized.atlasMode);
  params.set('col', normalized.col);
  params.set('headwear', normalized.headwear ?? 'none');
  params.set('eyewear', normalized.eyewear ?? 'none');
  params.set('face', normalized.face ?? 'none');
  params.set('prop', normalized.prop ?? 'none');
  params.set('rel', formatDecimal(normalized.rel, 3));
  params.set('height', formatDecimal(normalized.jellyHeight, 2));
  params.set('dx', formatDecimal(normalized.accTune.dx, 2));
  params.set('dy', formatDecimal(normalized.accTune.dy, 2));
  params.set('accScale', formatDecimal(normalized.accTune.scale, 3));
  params.set('edx', formatDecimal(normalized.eyeTune.dx, 2));
  params.set('edy', formatDecimal(normalized.eyeTune.dy, 2));
  params.set('eyeScale', formatDecimal(normalized.eyeTune.scale, 3));
  params.set('facing', String(normalized.facing));
  params.set('turntable', normalized.turntable ? '1' : '0');
  params.set('turntableSpeed', formatDecimal(normalized.turntableSpeed, 2));
  params.set('pose', normalized.pose);
  params.set('paused', normalized.paused ? '1' : '0');
  params.set('frame', String(normalized.frame));
  params.set('blink', normalized.blinkMode);
  params.set('jiggle', normalized.jiggle ? '1' : '0');
  params.set('scale', normalized.scalePreset);
  params.set('mobile', normalized.mobileFrame ? '1' : '0');
  params.set('panel', normalized.panel ? '1' : '0');
  return params.toString();
}
