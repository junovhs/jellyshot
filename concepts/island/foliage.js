// Palmetto Point foliage: palms, bushes, grass, reeds, rocks, coconuts and the two hero flower
// beds, placed from the cut sprites in assets/foliage (see manifest.js). The look between the
// pieces comes from code: a soft ground patch under each group, contact shadows (each piece's
// own bottom slice, tinted and blurred, see contact.js) where things
// meet the ground, and cast shadows from one light at the upper left. Every placed piece is its
// own element standing on its ground point and ordered by it, so later a jelly can walk behind a
// trunk, a palm can fall, or lights can hang from it.
(() => {
  const SPRITES = window.FOLIAGE_SPRITES;
  const pool = (test) => SPRITES.filter(test);
  const P = {
    palm: pool((s) => s.group.startsWith('palm-') && !/twin|trio/.test(s.group)),
    multi: pool((s) => /palm-(twin|trio)/.test(s.group)),
    young: pool((s) => s.group === 'palm-young'),
    bush: pool((s) => s.kind === 'bush'),
    edge: pool((s) => s.kind === 'bush' || s.group === 'bush-b'),
    grass: pool((s) => s.kind === 'grass'),
    reeds: pool((s) => s.kind === 'reeds'),
    rock: pool((s) => s.group === 'rock'),
    rockrow: pool((s) => s.group === 'rockrow'),
    strip: pool((s) => s.group === 'strip'),
  };
  const coconut = SPRITES.filter((s) => s.kind === 'coconut').sort((a, b) => b.srcW * b.srcH - a.srcW * a.srcH)[0];
  const hero = { left: SPRITES.find((s) => s.id === 'hero-left'), right: SPRITES.find((s) => s.id === 'hero-right') };
  // Pieces cut from one sheet keep their sizes relative to each other.
  const groupMax = {};
  for (const s of SPRITES) groupMax[s.group] = Math.max(groupMax[s.group] || 0, s.srcW, s.srcH);
  const palmMaxH = Math.max(...SPRITES.filter((s) => s.kind === 'palm').map((s) => s.srcH));

  const sliders = [
    ['Palms', [
      ['folGroves', 'Palm groves', 0, 60, 1, 59],
      ['folGroveApart', 'Grove spacing (px)', 60, 500, 10, 180],
      ['folCoastBias', 'Groves near the coast (%)', 0, 100, 5, 100],
      ['folPalmSize', 'Palm height (px)', 60, 320, 2, 146],
      ['folCoconuts', 'Coconuts per palm (max)', 0, 3, 1, 2],
      ['folSway', 'Sway (deg)', 0, 3, 0.1, 2.8],
    ]],
    ['Plants and rocks', [
      ['folBushes', 'Bush clumps', 0, 80, 1, 37],
      ['folBushSize', 'Bush width (px)', 20, 200, 2, 60],
      ['folTrailBias', 'Bushes along trails (%)', 0, 100, 5, 80],
      ['folStrips', 'Flower strips', 0, 12, 1, 3],
      ['folGrass', 'Grass tufts', 0, 250, 1, 64],
      ['folGrassSize', 'Grass width (px)', 10, 120, 1, 42],
      ['folReeds', 'Reed clumps', 0, 40, 1, 9],
      ['folReedSize', 'Reed height (px)', 15, 150, 1, 51],
      ['folRocks', 'Rock clusters', 0, 40, 1, 20],
      ['folRockSize', 'Rock width (px)', 15, 150, 1, 26],
      ['folHeroSize', 'Hero bed width (px)', 120, 700, 5, 330],
      ['folHeroGap', 'Hero beds from entrance (px)', 60, 500, 5, 215],
    ]],
    ['Foliage shading', [
      ['folPatch', 'Ground patch', 0, 1, 0.02, 0],
      ['folShOpacity', 'Drop shadow: opacity', 0, 1, 0.01, 0.35],
      ['folShAngle', 'Drop shadow: angle (°)', 0, 360, 1, 99],
      ['folShDistance', 'Drop shadow: distance (px)', 0, 80, 0.5, 6.5],
      ['folShSpread', 'Drop shadow: spread (px)', 0, 40, 0.5, 0],
      ['folShSize', 'Drop shadow: size / blur (px)', 0, 40, 0.5, 3.5],
      ['folShHard', 'Drop shadow: hardness', 1, 12, 0.1, 5.1],
      ['folShTrim', 'Drop shadow: trim from top (%)', 0, 100, 1, 65],
      ['folShFade', "Drop shadow: trim fade (% of what's left)", 0, 100, 1, 42],
    ]],
  ];

  function build(S, H) {
    const { $, rng, SW, SH, onLand, nearWater, nearTrail, ring, inP, island, lagoonPath } = H;
    const ground = $('fol-ground'), shadows = $('fol-shadows'), plants = $('foliage');
    ground.replaceChildren(); shadows.replaceChildren(); plants.replaceChildren();
    shadows.style.opacity = S.folShadow;
    const contactLayer = $('fol-contact');
    contactLayer.replaceChildren();
    CONTACT.install(contactLayer);
    CONTACT.set(contactLayer, { opacity: S.folShOpacity, angle: S.folShAngle, distance: S.folShDistance, spread: S.folShSpread, size: S.folShSize, hard: S.folShHard, trim: S.folShTrim, fade: S.folShFade });
    shadows.style.setProperty('--blur', `${S.folShadowBlur}px`);
    const r = rng(51);
    const pick = (list) => list[Math.floor(r() * list.length)];

    // Space each group takes, so groups never pile into each other or onto the treasures.
    const taken = [...document.querySelectorAll('#treasures img')].map((i) => ({ x: parseFloat(i.style.left), y: parseFloat(i.style.top), rad: 22 }));
    const free = (x, y, rad) => taken.every((t) => Math.hypot(t.x - x, t.y - y) >= t.rad + rad);
    const find = (rad, ok, tries = 400) => {
      for (let t = 0; t < tries; t++) {
        const x = r() * SW, y = r() * SH;
        if (ok(x, y) && free(x, y, rad)) return [x, y];
      }
      return null;
    };
    const shore = (x, y, d) => ring(x, y, d, (a, b) => !inP(island, a, b));
    const land = (x, y, pad = 14) => onLand(x, y, pad) && !nearWater(x, y, pad + 6) && !nearTrail(x, y, pad);

    // Width of a sprite on the island for a given size slider.
    const scaleFor = (s, size) => (size * Math.max(s.srcW, s.srcH) / groupMax[s.group]) / Math.max(s.w, s.h);
    const palmScale = (s) => (S.folPalmSize * s.srcH / palmMaxH) / s.h;

    function blob(x, y, w, h, color, a) {
      if (a <= 0) return;
      const d = document.createElement('div');
      d.className = 'fol-blob';
      d.style.cssText = `left:${(x - w / 2).toFixed(0)}px;top:${(y - h / 2).toFixed(0)}px;width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;--c:${color};--a:${a.toFixed(2)}`;
      ground.append(d);
    }

    // One standing piece: sprite on its ground point, contact shadow, cast shadow.
    function put(s, x, y, k, opt = {}) {
      const w = s.w * k, h = s.h * k;
      const el = document.createElement('div');
      el.className = 'fol';
      el.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;z-index:${Math.round(y)}`;
      const body = document.createElement('div');
      body.className = 'fol-body';
      if (opt.sway) body.style.cssText = `--sway:${(S.folSway * (0.6 + r() * 0.8)).toFixed(2)}deg;--d:${(4 + r() * 3).toFixed(1)}s;--delay:${(-r() * 6).toFixed(1)}s`;
      // Coconuts tuck in under the fronds, drawn behind the palm so the leaves overlap them.
      for (const [cx, cy] of opt.coconuts || []) {
        const c = new Image();
        c.src = `assets/foliage/${coconut.id}.webp`; c.alt = ''; c.className = 'fol-img';
        const cw = h * 0.075 * (0.85 + r() * 0.3);
        c.style.cssText = `left:${((cx - s.bx) * k - cw / 2).toFixed(1)}px;top:${((cy - s.by) * k - cw * 0.35).toFixed(1)}px;width:${cw.toFixed(1)}px`;
        body.append(c);
      }
      const img = new Image();
      img.src = `assets/foliage/${s.id}.webp`; img.alt = ''; img.className = 'fol-img';
      const tint = opt.tint ? `filter:hue-rotate(${(r() * 12 - 6).toFixed(1)}deg) brightness(${(0.94 + r() * 0.1).toFixed(2)})` : '';
      img.style.cssText = `left:${(-s.bx * k).toFixed(1)}px;top:${(-s.by * k).toFixed(1)}px;width:${w.toFixed(1)}px;${tint}`;
      body.append(img);
      el.append(body);
      plants.append(el);

      const sh = document.createElement('div');
      sh.className = 'fol-shadow';
      sh.style.cssText = `left:${x.toFixed(1)}px;top:${y.toFixed(1)}px;transform:skewX(${S.folShadowSkew}deg) scaleY(${-S.folShadowLen})`;
      const si = img.cloneNode(); si.style.filter = '';
      sh.append(si);
      shadows.append(sh);

      // Contact shadow: this piece's own bottom slice, tinted, blurred, behind it (contact.js).
      CONTACT.add(contactLayer, x.toFixed(1), y.toFixed(1), { left: (-s.bx * k).toFixed(1), top: (-s.by * k).toFixed(1), width: w.toFixed(1), height: h.toFixed(1) }, img.src);
      return { w, h };
    }

    // Palm groves: 1 to 3 palms (or a twin or trio), plants at their feet, a ground patch.
    for (let g = 0; g < S.folGroves; g++) {
      const coast = r() * 100 < S.folCoastBias;
      const at = find(S.folGroveApart / 2, (x, y) => land(x, y, 30) && (!coast || shore(x, y, 240)));
      if (!at) continue;
      const [gx, gy] = at;
      const multi = r() < 0.22, n = multi ? 1 : 1 + Math.floor(r() * 3);
      const spots = [];
      for (let i = 0, t = 0; i < n && t < 30; t++) {
        const s = multi ? pick(P.multi) : (i > 0 && r() < 0.3 ? pick(P.young) : pick(P.palm));
        const k = palmScale(s);
        const x = gx + (i ? (r() - 0.5) * S.folPalmSize * 0.7 : 0), y = gy + (i ? (r() - 0.5) * S.folPalmSize * 0.3 : 0);
        if (!land(x, y, 10) || spots.some((p) => Math.hypot(p[0] - x, p[1] - y) < S.folPalmSize * 0.22)) continue;
        const max = Math.round(r() * S.folCoconuts);
        const nuts = [];
        for (const [cx, cy] of dedupe(s.crowns || [])) {
          for (let c = 0; c < max; c++) nuts.push([cx + (c - (max - 1) / 2) * s.w * 0.07 + (r() - 0.5) * 4, cy + s.h * (0.025 + r() * 0.02)]);
        }
        put(s, x, y, k, { sway: true, coconuts: nuts, aoWidth: S.folPalmSize * 0.35, aoScale: 1.2 });
        spots.push([x, y]); i++;
      }
      // Plants at the feet: mostly in front of the trunks so the bases sit in greenery.
      const feet = 2 + Math.floor(r() * 3);
      for (let i = 0; i < feet; i++) {
        const [px, py] = pick(spots);
        const s = r() < 0.55 ? pick(P.grass) : pick(P.bush);
        const size = s.kind === 'grass' ? S.folGrassSize * 1.2 : S.folBushSize * 0.8;
        const x = px + (r() - 0.5) * size * 1.4, y = py + 2 + r() * size * 0.25;
        if (onLand(x, y, 6) && !nearTrail(x, y, 4)) put(s, x, y, scaleFor(s, size), { tint: true });
      }
      const span = S.folPalmSize * (0.55 + 0.25 * spots.length);
      blob(gx, gy, span * 1.5, span * 0.7, '96, 112, 30', S.folPatch);
      taken.push({ x: gx, y: gy, rad: S.folGroveApart / 2 });
    }

    // Hero flower beds either side of the entrance at the end of the south trail.
    const ent = [1156, 1336];
    for (const [side, s] of [[-1, hero.left], [1, hero.right]]) {
      const x = ent[0] + side * S.folHeroGap, y = ent[1];
      const k = S.folHeroSize / s.w;
      put(s, x, y, k, { aoScale: 0.8 });
      blob(x, y - s.h * k * 0.3, S.folHeroSize * 1.1, s.h * k * 0.9, '96, 112, 30', S.folPatch);
      taken.push({ x, y: y - s.h * k * 0.4, rad: S.folHeroSize * 0.55 });
    }

    // Bush clumps: mostly along the edges of the trails, the rest anywhere on the sand.
    for (let c = 0; c < S.folBushes; c++) {
      const edge = r() * 100 < S.folTrailBias;
      const at = find(S.folBushSize * 0.9, (x, y) => land(x, y, 16) && (!edge || nearTrail(x, y, 16 + S.folBushSize * 0.6)));
      if (!at) continue;
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const s = pick(i ? [...P.bush, ...P.grass] : P.edge);
        const size = s.kind === 'grass' ? S.folGrassSize : S.folBushSize;
        const x = at[0] + (i ? (r() - 0.5) * S.folBushSize : 0), y = at[1] + (i ? (r() - 0.3) * S.folBushSize * 0.3 : 0);
        if (land(x, y, 6)) put(s, x, y, scaleFor(s, size), { tint: true });
      }
      blob(at[0], at[1] - 4, S.folBushSize * 1.6, S.folBushSize * 0.6, '96, 112, 30', S.folPatch * 0.8);
      taken.push({ x: at[0], y: at[1], rad: S.folBushSize * 0.9 });
    }

    // Flower strips along trail edges.
    for (let c = 0; c < S.folStrips; c++) {
      const s = pick(P.strip), w = S.folBushSize * 3;
      const at = find(w * 0.55, (x, y) => land(x, y, 14) && nearTrail(x, y, 34) && land(x - w * 0.45, y, 8) && land(x + w * 0.45, y, 8));
      if (!at) continue;
      put(s, at[0], at[1], w / s.w, { tint: true, aoScale: 0.8 });
      blob(at[0], at[1] - 6, w * 1.1, w * 0.3, '96, 112, 30', S.folPatch * 0.8);
      taken.push({ x: at[0], y: at[1], rad: w * 0.55 });
    }

    // Reeds standing in the lagoon and river, close to the bank.
    for (let c = 0; c < S.folReeds; c++) {
      const at = find(S.folReedSize * 0.6, (x, y) => inP(lagoonPath, x, y) && ring(x, y, 22, (a, b) => !inP(lagoonPath, a, b)));
      if (!at) continue;
      const s = pick(P.reeds);
      put(s, at[0], at[1], (S.folReedSize * s.srcH / groupMax[s.group]) / s.h, { aoScale: 0.4 });
      taken.push({ x: at[0], y: at[1], rad: S.folReedSize * 0.6 });
    }

    // Rocks: clusters in the shallows just off the beach, a few on the sand by the shore.
    for (let c = 0; c < S.folRocks; c++) {
      const wet = r() < 0.6;
      const at = find(S.folRockSize, (x, y) => wet
        ? !inP(island, x, y) && ring(x, y, 34, (a, b) => inP(island, a, b))
        : land(x, y, 12) && shore(x, y, 70));
      if (!at) continue;
      const n = 1 + Math.floor(r() * 3);
      for (let i = 0; i < n; i++) {
        const s = r() < 0.2 ? pick(P.rockrow) : pick(P.rock);
        const size = S.folRockSize * (i ? 0.55 + r() * 0.3 : 1);
        put(s, at[0] + (i ? (r() - 0.5) * S.folRockSize * 1.3 : 0), at[1] + (i ? (r() - 0.2) * S.folRockSize * 0.4 : 0), size / s.w, { aoScale: wet ? 0.3 : 0.8 });
      }
      taken.push({ x: at[0], y: at[1], rad: S.folRockSize });
    }

    // Grass tufts scattered over the open sand.
    for (let c = 0; c < S.folGrass; c++) {
      const at = find(S.folGrassSize * 0.6, (x, y) => land(x, y, 10), 60);
      if (!at) continue;
      const s = pick(P.grass);
      put(s, at[0], at[1], scaleFor(s, S.folGrassSize), { tint: true, aoScale: 0.6 });
      taken.push({ x: at[0], y: at[1], rad: S.folGrassSize * 0.6 });
    }
  }

  // Some palms report two crown points a few pixels apart; keep one.
  function dedupe(list) {
    const out = [];
    for (const p of list) if (!out.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) < 40)) out.push(p);
    return out;
  }

  window.FOLIAGE = { sliders, build };
})();
