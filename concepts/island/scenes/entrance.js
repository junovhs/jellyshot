// The main entrance, rebuilt piece by piece from docs/reference/palmetto-point-canonical.webp.
// Coordinates are in the scene's own space (1542 x 700, the entrance crop at 2x), so every
// piece keeps the size it has on the canonical map relative to everything else.
// x, y: where the piece touches the ground. w: width on screen. flip: mirror it.
// z (optional): sort depth instead of y, for pieces that stand behind something nearer.
window.SCENES = window.SCENES || {};
window.SCENES.entrance = {
  size: [1542, 700],
  // Scale: 1 scene unit = 0.455 canonical-map pixels (the crop matched the canonical at 0.91,
  // and the scene is the crop at 2x). The crop's top-left sits at (350, 768) on the canonical.
  canonicalPerUnit: 0.455,
  canonicalOrigin: [350, 768],
  reference: '../../docs/reference/entrance-crop.png',
  shore: [[0, 470], [100, 480], [250, 500], [400, 540], [560, 562], [700, 578], [870, 578], [950, 562], [1050, 545], [1200, 512], [1350, 482], [1450, 452], [1542, 432]],
  // LOCKED by the person, 2026-11-29: the entrance set piece as approved.
  items: [
    {id: 'pier', x: 787, y: 730, w: 545, z: 475, noShadow: true},
    {id: 'pennant-left', x: 488, y: 313, w: 189, z: 214},
    {id: 'pennant-right', x: 1124, y: 310, w: 245, z: 231},
    {id: 'palm-tall', x: 232, y: 335, w: 180},
    {id: 'palm-lean', x: 190, y: 338, w: 145, flip: true},
    {id: 'hero-left', x: 416, y: 456, w: 530},
    {id: 'hero-right', x: 1205, y: 461, w: 426},
    {id: 'entrance-sign', x: 794, y: 478, w: 500, z: 473},
    {id: 'flamingo', x: 486, y: 451, w: 110, z: 457},
    {id: 'flamingo', x: 1100, y: 452, w: 110, flip: true},
    {id: 'grass-a-02', x: 520, y: 215, w: 70, z: 213},
    {id: 'grass-a-01', x: 1095, y: 246, w: 42},
    {id: 'grass-b-04', x: 647, y: 356, w: 105},
    {id: 'grass-b-03', x: 919, y: 366, w: 105},
    {id: 'bush-a-07', x: 562, y: 470, w: 132, z: 474},
    {id: 'grass-b-01', x: 1068, y: 470, w: 72},
    {id: 'grass-a-05', x: 1048, y: 439, w: 177},
    {id: 'palm-twin', x: 1357, y: 325, w: 268},
    {id: 'bush-a-09', x: 990, y: 482, w: 150, z: 474},
    {id: 'bush-a-06', x: 417, y: 494, w: 164, z: 474},
  ],
};
