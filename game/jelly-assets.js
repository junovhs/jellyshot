// Data-only catalog of wearable/held jelly accessories and outfit presets.
// Zero Three.js or DOM imports so both bakers and runtime code can share IDs and metadata safely.

export const ASSET_CATALOG_VERSION = 2;

export const SLOTS = ['headwear', 'eyewear', 'face', 'rightHand'];

export const HUES = [
  '#ff5a6e', '#4fdcb9', '#fff275', '#9d7aff', '#ffa646',
  '#58acff', '#ff86c4', '#3cc8e0', '#8ad84a', '#ff7aa8',
];

export const ASSETS = [
  // headwear
  {
    id: 'sun-hat-mini-40',
    slot: 'headwear',
    label: 'Mini Sun Hat (40%)',
    source: { type: 'procedural', factory: 'mini sun hat', params: { widthRatio: 0.40, col: '#fff1d6', band: '#ff4f9a' } },
    placement: { socket: 'crown', occlude: true },
    detachOnHit: true,
    ambientPool: false,
  },
  {
    id: 'sun-hat-mini-35',
    slot: 'headwear',
    label: 'Mini Sun Hat (35%)',
    source: { type: 'procedural', factory: 'mini sun hat', params: { widthRatio: 0.35, col: '#fff1d6', band: '#ff4f9a' } },
    placement: { socket: 'crown', occlude: true },
    detachOnHit: true,
    ambientPool: false,
  },
  {
    id: 'sun-hat-mini-45',
    slot: 'headwear',
    label: 'Mini Sun Hat (45%)',
    source: { type: 'procedural', factory: 'mini sun hat', params: { widthRatio: 0.45, col: '#fff1d6', band: '#ff4f9a' } },
    placement: { socket: 'crown', occlude: true },
    detachOnHit: true,
    ambientPool: false,
  },
  {
    id: 'sun-hat',
    slot: 'headwear',
    label: 'Resort Sun Hat (0.82x Tuned)',
    source: { type: 'procedural', factory: 'sun hat', params: { col: '#fff1d6', band: '#ff4f9a', scale: 0.82, lift: 0.075 } },
    placement: { socket: 'head', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'visor-mint',
    slot: 'headwear',
    label: 'Mint Visor',
    source: { type: 'procedural', factory: 'visor', params: { col: '#ffffff', bill: '#2fc4a8' } },
    placement: { socket: 'head', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'cap-back',
    slot: 'headwear',
    label: 'Backwards Cap',
    source: { type: 'procedural', factory: 'backwards cap', params: { col: '#2a2035' } },
    placement: { socket: 'head', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'bucket-hat',
    slot: 'headwear',
    label: 'Bucket Hat',
    source: { type: 'procedural', factory: 'bucket hat', params: {} },
    placement: { socket: 'head', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'bow-red',
    slot: 'headwear',
    label: 'Red Bow (2D)',
    source: { type: 'image', path: 'assets/2d/bow.png' },
    placement: { mode: 'body-card', socket: 'crown', width: 0.54, dy: 0.02, dz: 0.02, tiltX: -0.06, occlude: true },
    detachOnHit: true,
    ambientPool: false,
  },

  // eyewear
  {
    id: 'cat-eye',
    slot: 'eyewear',
    label: 'Cat-Eye Shades',
    source: { type: 'procedural', factory: 'cat-eye shades', params: {} },
    placement: { socket: 'eyes', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'aviators',
    slot: 'eyewear',
    label: 'Aviators',
    source: { type: 'procedural', factory: 'aviators', params: {} },
    placement: { socket: 'eyes', occlude: true },
    detachOnHit: true,
    ambientPool: true,
  },

  // face
  {
    id: 'moustache-classic',
    slot: 'face',
    label: 'Classic Moustache (2D Decal)',
    source: { type: 'image', path: 'assets/2d/moustache.png' },
    placement: { mode: 'surface-decal', y: 0.56, arcWidth: 0.62, bias: 0.02, occlude: true },
    detachOnHit: false,
    ambientPool: false,
  },

  // rightHand
  {
    id: 'champagne',
    slot: 'rightHand',
    label: 'Champagne Flute',
    source: { type: 'procedural', factory: 'champagne', params: {} },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: false,
  },
  {
    id: 'drink-green',
    slot: 'rightHand',
    label: 'Green Drink',
    source: { type: 'procedural', factory: 'drink', params: { col: '#8ad84a' } },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'drink-yellow',
    slot: 'rightHand',
    label: 'Yellow Drink',
    source: { type: 'procedural', factory: 'drink', params: { col: '#ffd84a' } },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'ice-cream',
    slot: 'rightHand',
    label: 'Ice Cream',
    source: { type: 'procedural', factory: 'ice cream', params: {} },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'phone',
    slot: 'rightHand',
    label: 'Phone',
    source: { type: 'procedural', factory: 'phone', params: {} },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'hot-dog',
    slot: 'rightHand',
    label: 'Hot Dog',
    source: { type: 'procedural', factory: 'hot dog', params: {} },
    placement: { socket: 'rightHand', occlude: false },
    detachOnHit: true,
    ambientPool: true,
  },
  {
    id: 'lollipop-swirl',
    slot: 'rightHand',
    label: 'Swirl Lollipop (2D)',
    source: { type: 'image', path: 'assets/2d/lollipop.png' },
    placement: { mode: 'body-card', socket: 'rightHand', width: 0.42, dy: 0.19, dz: 0.0, occlude: false },
    detachOnHit: true,
    ambientPool: false,
  },
];

export const ASSETS_BY_ID = Object.fromEntries(ASSETS.map(a => [a.id, a]));

export const OUTFIT_PRESETS = {
  rosa: {
    label: 'Rosa (Benchmark)',
    col: '#ff5a6e',
    headwear: null,
    eyewear: null,
    face: null,
    rightHand: 'drink-green',
  },
  'tanya-test': {
    label: 'Tanya Test Outfit',
    col: '#ff5a6e',
    headwear: 'sun-hat',
    eyewear: 'cat-eye',
    face: null,
    rightHand: 'champagne',
  },
  'sun-hat-control': {
    label: 'Oversized Sunhat Control',
    col: '#ff5a6e',
    headwear: 'sun-hat',
    eyewear: null,
    face: null,
    rightHand: 'drink-green',
  },
  '2d-test': {
    label: '2D Art & Decal Test',
    col: '#4fdcb9',
    headwear: 'bow-red',
    eyewear: null,
    face: 'moustache-classic',
    rightHand: 'lollipop-swirl',
  },
};

export const assetsForSlot = slot => ASSETS.filter(a => a.slot === slot);

export const ambientAssetsForSlot = slot => ASSETS.filter(a => a.slot === slot && a.ambientPool);

/** Compute a deterministic 8-char FNV-1a hex hash over the serialized catalog. */
export function catalogHash(assets = ASSETS) {
  const str = JSON.stringify(assets);
  let hash = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** Validate catalog uniqueness, slot membership, source shape, and preset references. */
export function validateCatalog(assets = ASSETS, presets = OUTFIT_PRESETS) {
  const seen = new Map();
  for (const asset of assets) {
    if (!asset?.id || typeof asset.id !== 'string') {
      throw new Error('Catalog asset is missing a valid string id.');
    }
    if (!asset.source?.type || !['procedural', 'image'].includes(asset.source.type)) {
      throw new Error(`Catalog asset "${asset.id}" has invalid source.type "${asset.source?.type}".`);
    }
    if (asset.source.type === 'image' && (typeof asset.source.path !== 'string' || !asset.source.path)) {
      throw new Error(`Catalog asset "${asset.id}" with image source is missing source.path.`);
    }
    if (typeof asset.detachOnHit !== 'boolean') {
      throw new Error(`Catalog asset "${asset.id}" must define boolean detachOnHit.`);
    }
    if (!SLOTS.includes(asset.slot)) {
      throw new Error(`Catalog asset "${asset.id}" has unknown slot "${asset.slot}".`);
    }
    if (seen.has(asset.id)) {
      throw new Error(`Duplicate catalog asset id "${asset.id}".`);
    }
    seen.set(asset.id, asset);
  }

  for (const [presetId, preset] of Object.entries(presets)) {
    for (const slot of SLOTS) {
      const assetId = preset?.[slot];
      if (assetId == null) continue;
      const asset = seen.get(assetId);
      if (!asset) {
        throw new Error(`Preset "${presetId}" references unknown asset id "${assetId}" in slot "${slot}".`);
      }
      if (asset.slot !== slot) {
        throw new Error(`Preset "${presetId}" references asset "${assetId}" (slot "${asset.slot}") in wrong slot "${slot}".`);
      }
    }
  }

  return { ok: true, count: assets.length, hash: catalogHash(assets) };
}
