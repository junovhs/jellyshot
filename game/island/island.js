// Palmetto Point base terrain: builds every layer from the shapes in shapes.js and the
// settings below, and rebuilds when a slider moves. Placement is seeded, so a given set
// of settings always draws the same island.
(() => {
  const NS = 'http://www.w3.org/2000/svg';
  const [SW, SH] = ISLAND.stage;
  const $ = (id) => document.getElementById(id);
  const play = document.body.hasAttribute('data-play');
  const reviewRoute = document.body.hasAttribute('data-review');
  const lite = ((play || reviewRoute) && matchMedia('(any-pointer: coarse)').matches) || new URLSearchParams(location.search).has('lite');
  document.body.toggleAttribute('data-lite', lite);

  // ---- settings -------------------------------------------------------------------------
  const SLIDERS = [
    ['Water', [
      ['white', 'Coast foam line', 1, 14, 0.5, 7],
      ['light', 'Light band', 0, 40, 1, 12],
      ['mid', 'Mid band', 0, 120, 1, 25],
      ['soft', 'Band softness', 0, 12, 0.5, 0],
      ['lagoonWhite', 'Lagoon foam line', 0, 10, 0.5, 4],
      ['lagoonLight', 'Lagoon light rim', 0, 30, 1, 5],
    ]],
    ['Foam streaks', [
      ['foamCount', 'Count', 0, 200, 1, 68],
      ['foamLen', 'Length', 10, 200, 1, 60],
      ['foamWidth', 'Thickness', 0.5, 6, 0.1, 2],
      ['foamDist', 'Distance out', 4, 120, 1, 34],
      ['foamSpeed', 'Shimmer time (s)', 4, 40, 1, 14],
    ]],
    ['Wave decals', [
      ['waveCount', 'Ocean count', 0, 160, 1, 98],
      ['lagoonWaves', 'Lagoon count', 0, 80, 1, 5],
      ['waveSize', 'Size', 0.04, 0.5, 0.01, 0.26],
      ['waveOpacity', 'Opacity', 0.1, 1, 0.05, 0.75],
    ]],
    ['Sand', [
      ['sandTile', 'Light sand scale (px)', 120, 1200, 10, 570],
      ['darkTile', 'Dark sand scale (px)', 120, 1200, 10, 560],
    ]],
    ['Dunes (dark sand)', [
      ['duneRowGap', 'Row spacing (px)', 30, 300, 2, 220],
      ['duneCoverage', 'Coverage', 0, 1, 0.02, 0.56],
      ['duneSize', 'Ridge length', 0.3, 3, 0.05, 1.2],
      ['duneHeight', 'Ridge height (px)', 20, 200, 2, 84],
      ['duneHold', 'Solid top (%)', 0, 80, 1, 0],
      ['duneOpacity', 'Opacity', 0.1, 1, 0.05, 0.25],
      ['duneShade', 'Top darkening', 0, 0.6, 0.02, 0],
    ]],
    ['Dirt decals', [
      ['dirtCount', 'Count', 0, 400, 1, 240],
      ['dirtSize', 'Size', 0.03, 0.4, 0.005, 0.145],
      ['dirtOpacity', 'Opacity', 0.1, 1, 0.05, 0.4],
    ]],
    ['Beach treasures', [
      ['treasureClusters', 'Clusters', 0, 60, 1, 29],
      ['treasureApart', 'Min spacing between clusters (px)', 60, 600, 10, 220],
      ['treasureSpread', 'Cluster spread (px)', 0, 80, 1, 18],
      ['treasureSize', 'Size', 0.02, 0.2, 0.002, 0.03],
      ['treasureShore', 'Max distance from shore (px)', 20, 400, 5, 240],
    ]],
    ['Trails', [
      ['trailLight', 'Lightness', 0, 0.8, 0.02, 0.2],
      ['trailSoft', 'Edge softness (px)', 0, 8, 0.25, 0],
      ['trailGap', 'Decal clearance (px)', 0, 60, 1, 24],
    ]],
    ['Entrance set piece', [
      ['entX', 'Position X (px)', 0, 2288, 1, 686],
      ['entY', 'Position Y (px)', 0, 1760, 1, 1188],
      ['entScale', 'Scale (island px per scene unit)', 0.3, 1.2, 0.005, 0.525],
    ]],
    ['Jellies (cel shared-body bake, click one to shoot it)', [
      ['jellyHeight', 'Height (scene units)', 10, 160, 1, 55],
      ['jellyPace', 'Walking speed (scene units/s)', 0, 120, 1, 30],
      ['jellyCrowd', 'Crowd (besides Rosa)', 0, 200, 1, 60],
    ]],
    ['Lighting', [
      ['lightDark', 'Night (darkness)', 0, 0.9, 0.01, 0],
      ['lightDusk', 'Dusk (warm wash)', 0, 1, 0.01, 0.09],
      ['lightCursor', 'Flashlight on the cursor: radius (0 = off)', 0, 400, 5, 0],
    ]],
    ['Atmosphere', [
      ['atmSun', 'Sunlight (warm, from the top left)', 0, 1, 0.01, 0.6],
      ['atmRays', 'Light shafts', 0, 1, 0.01, 1],
      ['atmCloud', 'Drifting cloud shadows', 0, 1, 0.01, 0.48],
      ['atmShade', 'Edge shade (cool violet)', 0, 1, 0.01, 1],
      ['atmGrain', 'Film grain', 0, 1, 0.01, 0],
    ]],
    ['Reference', [
      ['refOpacity', 'Canonical map overlay', 0, 1, 0.05, 0],
      ['refX', 'Position X (px)', -1200, 2288, 1, 160],
      ['refY', 'Position Y (px)', -1200, 1760, 1, 136],
      ['refScale', 'Scale (island px per map px)', 0.6, 2.4, 0.001, 1.32],
    ]],
    ['Shadows', [
      ['shOpacity', 'Drop shadow: opacity', 0, 1, 0.01, 0.35],
      ['shAngle', 'Drop shadow: angle (°)', 0, 360, 1, 99],
      ['shDistance', 'Drop shadow: distance (px)', 0, 80, 0.5, 6.5],
      ['shSpread', 'Drop shadow: spread (px)', 0, 40, 0.5, 0],
      ['shSize', 'Drop shadow: size / blur (px)', 0, 40, 0.5, 3.5],
      ['shHard', 'Drop shadow: hardness', 1, 12, 0.1, 5.1],
      ['shTrim', 'Drop shadow: trim from top (%)', 0, 100, 1, 65],
      ['shFade', "Drop shadow: trim fade (% of what's left)", 0, 100, 1, 42],
    ]],
  ];
  const DEFAULTS = Object.fromEntries(SLIDERS.flatMap(([, s]) => s.map(([k, , , , , v]) => [k, v])));
  const KEY = 'jellyshot.island.v4';
  let S = { ...DEFAULTS };
  if (!play && !reviewRoute) {
    try { Object.assign(S, JSON.parse(localStorage.getItem(KEY) || '{}')); }
    catch { /* Use defaults when storage is unavailable or corrupt. */ }
  }
  window.ISLAND_S = () => S;   // jelly-world.js reads the live settings

  // ---- geometry helpers -------------------------------------------------------------------
  const ctx = document.createElement('canvas').getContext('2d');
  const island = new Path2D(ISLAND.island), lagoonPath = new Path2D(ISLAND.water);
  const trails = Object.values(ISLAND.trails).map((d) => new Path2D(d));
  const inP = (p, x, y) => ctx.isPointInPath(p, x, y);
  const ring = (x, y, r, test) => {
    if (test(x, y)) return true;
    for (let a = 0; a < 8; a++) if (test(x + r * Math.cos(a * Math.PI / 4), y + r * Math.sin(a * Math.PI / 4))) return true;
    return false;
  };
  const onLand = (x, y, r) => !ring(x, y, r, (a, b) => !inP(island, a, b));
  const nearWater = (x, y, r) => ring(x, y, r, (a, b) => inP(lagoonPath, a, b));
  const nearTrail = (x, y, r) => r > 0 && ring(x, y, r, (a, b) => trails.some((t) => inP(t, a, b)));
  const rng = (seed) => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const svgEl = (tag, attrs) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); return e; };
  const pad = (n) => String(n).padStart(2, '0');

  // Smooth closed-free curve through points (Catmull-Rom as cubic Beziers).
  const smooth = (pts) => {
    let d = `M ${pts[0][0].toFixed(1)} ${pts[0][1].toFixed(1)}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
      const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6];
      const c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
      d += ` C ${c1[0].toFixed(1)} ${c1[1].toFixed(1)}, ${c2[0].toFixed(1)} ${c2[1].toFixed(1)}, ${p2[0].toFixed(1)} ${p2[1].toFixed(1)}`;
    }
    return d;
  };

  // ---- static shapes --------------------------------------------------------------------
  const stage = $('stage');
  stage.style.width = `${SW}px`;
  stage.style.height = `${SH}px`;
  for (const id of ['sea', 'lagoon']) $(id).setAttribute('viewBox', `0 0 ${SW} ${SH}`);
  stage.style.setProperty('--island', `path("${ISLAND.island}")`);
  stage.style.setProperty('--water', `path("${ISLAND.water}")`);
  $('trails').innerHTML = Object.values(ISLAND.trails).map((d) => `<div class="trail" style="clip-path: path('${d}')"></div>`).join('');
  for (const id of ['coast-mid', 'coast-light', 'coast-white']) $(id).setAttribute('d', ISLAND.island);
  for (const id of ['lagoon-clip-path', 'lagoon-fill', 'lagoon-light', 'lagoon-white']) $(id).setAttribute('d', ISLAND.water);
  const coast = $('coast-white');
  const coastLen = coast.getTotalLength();

  // ---- builders -------------------------------------------------------------------------
  function water() {
    const w = S.white, l = S.light, m = S.mid;
    $('coast-mid').setAttribute('stroke-width', 2 * (w + l + m));
    $('coast-light').setAttribute('stroke-width', 2 * (w + l));
    $('coast-white').setAttribute('stroke-width', 2 * w);
    $('band-blur').setAttribute('stdDeviation', S.soft);
    $('lagoon-light').setAttribute('stroke-width', 2 * (S.lagoonWhite + S.lagoonLight));
    $('lagoon-white').setAttribute('stroke-width', 2 * S.lagoonWhite);
  }

  // Foam streaks: thin, pointed at both ends, offset outward along the coastline.
  function foam() {
    const g = $('foam'); g.replaceChildren();
    const r = rng(11);
    for (let i = 0; i < S.foamCount; i++) {
      const len = S.foamLen * (0.55 + r() * 0.9), s0 = r() * coastLen;
      const dist = S.white + 4 + r() * S.foamDist, wmax = S.foamWidth * (0.6 + r() * 0.7);
      const n = Math.max(6, Math.round(len / 6)), left = [], right = [];
      for (let k = 0; k <= n; k++) {
        const t = k / n, s = (s0 + t * len) % coastLen;
        const p = coast.getPointAtLength(s), q = coast.getPointAtLength((s + 1) % coastLen);
        let nx = q.y - p.y, ny = -(q.x - p.x); const nl = Math.hypot(nx, ny) || 1; nx /= nl; ny /= nl;
        if (inP(island, p.x + nx * 3, p.y + ny * 3)) { nx = -nx; ny = -ny; }
        const off = dist + Math.sin(t * Math.PI) * dist * 0.08;
        const half = wmax * Math.pow(Math.sin(t * Math.PI), 1.4) / 2;
        const cx = p.x + nx * off, cy = p.y + ny * off;
        left.push([cx + nx * half, cy + ny * half]); right.unshift([cx - nx * half, cy - ny * half]);
      }
      const o = 0.45 + r() * 0.5;
      g.append(svgEl('path', {
        d: smooth(left) + ' L' + smooth(right).slice(1) + ' Z',
        class: 'streak',
        style: `--o:${o.toFixed(2)};--d:${(S.foamSpeed * (0.7 + r() * 0.6)).toFixed(1)}s;--delay:${(-r() * S.foamSpeed).toFixed(1)}s`,
      }));
    }
  }

  function decals(layer, count, seed, file, files, place, style) {
    const el = $(layer); el.replaceChildren();
    const r = rng(seed);
    for (let placed = 0, tries = 0; placed < count && tries < count * 60; tries++) {
      const x = r() * SW, y = r() * SH;
      if (!place(x, y)) continue;
      const img = new Image();
      img.src = `assets/${file}-${pad(1 + Math.floor(r() * files))}.png`;
      img.alt = ''; img.className = 'decal';
      img.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;` + style(r);
      el.append(img); placed++;
    }
  }

  function waves() {
    const coastBand = S.white + S.light + S.mid + 30;
    const st = (r) => `--s:${(S.waveSize * (0.7 + r() * 0.6)).toFixed(3)};--o:${(S.waveOpacity * (0.6 + r() * 0.4)).toFixed(2)};--d:${(7 + r() * 6).toFixed(1)}s;--delay:${(-r() * 10).toFixed(1)}s`;
    decals('ocean-waves', S.waveCount, 21, 'waves/wave', 8, (x, y) => !ring(x, y, coastBand, (a, b) => inP(island, a, b)), st);
    decals('lagoon-waves', S.lagoonWaves, 22, 'waves/wave', 8, (x, y) => !ring(x, y, S.lagoonWhite + S.lagoonLight + 22, (a, b) => !inP(lagoonPath, a, b)), st);
  }

  function dirt() {
    decals('dirt', S.dirtCount, 31, 'dirt/dirt', 16,
      (x, y) => onLand(x, y, 40) && !nearWater(x, y, 30) && !nearTrail(x, y, S.trailGap + 12),
      (r) => `--s:${(S.dirtSize * (0.7 + r() * 0.6)).toFixed(3)};--o:${(S.dirtOpacity * (0.75 + r() * 0.25)).toFixed(2)};--r:${(r() * 10 - 5).toFixed(1)}deg`);
  }

  // Designed set pieces (scenes/*.js), placed on the island. Scene units are mapped to island
  // pixels by entScale and positioned by entX/entY (top-left of the scene). Shadows are drawn in
  // the same space, so they scale with the scene.
  const ENT = SCENES.entrance;
  function scene() {
    // In the phone build, avoid building a second set of sprites and SVG shadows under WebGL.
    if (lite && !document.body.hasAttribute('data-graphics-failed')) return;
    for (const id of ['ent-shadow-wrap', 'ent-pieces']) {
      $(id).style.transform = `translate(${S.entX}px, ${S.entY}px) scale(${S.entScale})`;
    }
    CONTACT.install($('ent-shadows'));
    SCENE.render($('ent-pieces'), ENT.items, '', $('ent-shadows'));
    WALKERS.attach($('ent-pieces'), $('ent-shadows'));
    walkers();
    shadow();
  }
  // The canonical map, laid over the island. Its position and scale are set by its own sliders, so
  // it can be fitted to the island; "Snap entrance" then puts the entrance at its spot on it.
  function reference() {
    const img = $('ref');
    if (!img) return;
    img.style.left = `${S.refX}px`; img.style.top = `${S.refY}px`;
    img.style.width = `${(img.naturalWidth || 1448) * S.refScale}px`;
    img.style.opacity = S.refOpacity;
  }
  function snapEntrance() {
    const [ox, oy] = ENT.canonicalOrigin;
    S.entScale = +(S.refScale * ENT.canonicalPerUnit).toFixed(4);
    S.entX = Math.round(S.refX + ox * S.refScale);
    S.entY = Math.round(S.refY + oy * S.refScale);
    for (const k of ['entX', 'entY', 'entScale']) { inputs[k][0].value = S[k]; inputs[k][1].value = S[k]; }
    localStorage.setItem(KEY, JSON.stringify(S)); scene(); treasures();
  }
  const shadow = () => CONTACT.set($('ent-shadows'), { opacity: S.shOpacity, angle: S.shAngle, distance: S.shDistance,
    spread: S.shSpread, size: S.shSize, hard: S.shHard, trim: S.shTrim, fade: S.shFade });
  // Island-space circles covering each scene piece, so scattered decals keep clear of it.
  const sceneBlockers = () => ENT.items.map((it) => {
    const sp = SCENE.sprites[it.id], k = it.w / sp.w, h = sp.h * k;
    return { x: S.entX + it.x * S.entScale, y: S.entY + (it.y - h / 2) * S.entScale, rad: Math.max(it.w, h) / 2 * S.entScale };
  });

  // Starfish and shells: small clusters of 1 to 3 on the beach sand near the shore, clear of
  // trails and water. Clusters keep a minimum spacing, and no two pieces ever overlap.
  const TREASURE_PX = [[603, 482], [382, 288], [640, 507]]; // natural sizes of treasure-01..03
  function treasures() {
    const el = $('treasures'); el.replaceChildren();
    const r = rng(41), placed = [], blocked = sceneBlockers();
    const ok = (x, y) => onLand(x, y, 18) && ring(x, y, S.treasureShore, (a, b) => !inP(island, a, b))
      && !nearWater(x, y, 40) && !nearTrail(x, y, S.trailGap + 16)
      && blocked.every((b) => Math.hypot(b.x - x, b.y - y) >= b.rad + 20);
    const free = (x, y, rad, gap) => placed.every((p) => Math.hypot(p.x - x, p.y - y) >= p.rad + rad + gap);
    for (let c = 0, tries = 0; c < S.treasureClusters && tries < S.treasureClusters * 200; tries++) {
      const cx = r() * SW, cy = r() * SH;
      if (!ok(cx, cy) || !placed.every((p) => Math.hypot(p.x - cx, p.y - cy) >= S.treasureApart)) continue;
      const n = 1 + Math.floor(r() * 3), kinds = [0, 1, 2].sort(() => r() - 0.5);
      let got = 0;
      for (let i = 0, t = 0; i < n && t < 40; t++) {
        const k = kinds[i % 3], sc = S.treasureSize * (0.8 + r() * 0.4);
        const rad = Math.hypot(...TREASURE_PX[k]) / 2 * sc;
        const a = r() * Math.PI * 2, d = i === 0 ? 0 : rad + r() * S.treasureSpread;
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        if (!ok(x, y) || !free(x, y, rad, 4)) continue;
        placed.push({ x, y, rad });
        const img = new Image();
        img.src = `assets/treasures/treasure-${pad(k + 1)}.png`;
        img.alt = ''; img.className = 'decal';
        img.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;--s:${sc.toFixed(3)};--o:1;--r:${(r() * 50 - 25).toFixed(1)}deg`;
        el.append(img); i++; got++;
      }
      if (got) c++;
    }
  }

  // Dunes: rows of long wavy ridges running across the island, like wind-swept sand.
  // Each ridge has a crisp, darkest crest that undulates gently, ends that taper away,
  // and a body that fades out toward the bottom.
  function dunes() {
    const el = $('dunes'); el.replaceChildren();
    const r = rng(41);
    const ease = (a) => a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a);
    for (let row = -S.duneRowGap * r(); row < SH; row += S.duneRowGap * (0.8 + r() * 0.4)) {
      for (let x = -r() * 300 * S.duneSize; x < SW;) {
        const w = (240 + r() * 340) * S.duneSize, h = S.duneHeight * (0.75 + r() * 0.5);
        const gap = (40 + r() * 220) * S.duneSize, y = row + (r() - 0.5) * S.duneRowGap * 0.3;
        const keep = r() < S.duneCoverage && onLand(x + w / 2, y + h * 0.3, 20) && !nearWater(x + w / 2, y + h * 0.3, 24);
        if (keep) {
          const f1 = 0.8 + r() * 1.4, f2 = 2.2 + r() * 2.2, p1 = r(), p2 = r();
          const lead = 0.22 + r() * 0.2, tail = 0.25 + r() * 0.25, pts = [];
          for (let i = 0; i <= 40; i++) {
            const t = i / 40;
            const crest = h * (0.12 + 0.08 * Math.sin(2 * Math.PI * (f1 * t + p1)) + 0.04 * Math.sin(2 * Math.PI * (f2 * t + p2)));
            const env = Math.min(1, t / lead) ** 0.8 * Math.min(1, (1 - t) / tail) ** 0.8;
            pts.push([t * w, h - env * (h - crest)]);
          }
          const d = `${smooth(pts)} L 0 ${h.toFixed(1)} Z`;
          const div = document.createElement('div');
          div.className = 'dune';
          div.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${w.toFixed(0)}px;height:${h.toFixed(0)}px;` +
            `clip-path:path('${d}');background-position:0 0,${(-x).toFixed(0)}px ${(-y).toFixed(0)}px`;
          el.append(div);
        }
        x += w + gap;
      }
    }
  }

  function vars() {
    const st = stage.style;
    st.setProperty('--sand-tile', `${S.sandTile}px`);
    st.setProperty('--dark-tile', `${S.darkTile}px`);
    st.setProperty('--dune-hold', `${S.duneHold}%`);
    st.setProperty('--dune-opacity', S.duneOpacity);
    st.setProperty('--dune-shade', S.duneShade);
    st.setProperty('--trail-light', S.trailLight);
    st.setProperty('--trail-soft', `${S.trailSoft}px`);
  }

  const walkers = () => WALKERS.set({ size: S.jellyHeight, speed: S.jellyPace, crowd: S.jellyCrowd });
  const BUILD = { water, foam, waves, dirt, treasures, scene, reference, dunes, vars, walkers };
  // Which builders each setting needs; anything not listed only updates CSS variables.
  const NEEDS = (k) =>
    /^(white|light|mid|soft|lagoonWhite|lagoonLight)$/.test(k) ? ['water', 'foam', 'waves'] :
    /^foam/.test(k) ? ['foam'] :
    /^(wave|lagoonWaves)/.test(k) ? ['waves'] :
    /^dune(RowGap|Coverage|Size|Height)$/.test(k) ? ['dunes'] :
    /^treasure/.test(k) ? ['treasures'] :
    /^ent/.test(k) ? ['scene', 'treasures'] :
    /^ref/.test(k) ? ['reference'] :
    /^jelly/.test(k) ? ['walkers'] :
    /^sh[A-Z]/.test(k) ? [] :
    /^light/.test(k) ? [] :
    /^atm/.test(k) ? [] :
    /^dirt|trailGap/.test(k) ? ['dirt', 'treasures'] : ['vars'];
  const buildAll = () => Object.values(BUILD).forEach((f) => f());
  if (lite) addEventListener('island-graphics-failed', scene, { once: true });

  const inputs = {};
  if (!play && !reviewRoute) {
    // ---- review panel -------------------------------------------------------------------------
    const panel = $('sliders');
    for (const [title, list] of SLIDERS) {
      const sec = document.createElement('details');
      sec.open = true;
      sec.innerHTML = `<summary>${title}</summary>`;
      for (const [k, label, min, max, step] of list) {
        const row = document.createElement('label');
        row.className = 'row';
        const out = document.createElement('output');
        const inp = Object.assign(document.createElement('input'), { type: 'range', min, max, step, value: S[k] });
        out.value = S[k];
        let pending = null;
        inp.oninput = () => {
          S[k] = +inp.value; out.value = inp.value;
          localStorage.setItem(KEY, JSON.stringify(S));
          if (/^sh[A-Z]/.test(k)) { shadow(); return; }
          if (!pending) pending = requestAnimationFrame(() => { pending = null; NEEDS(k).forEach((b) => BUILD[b]()); });
        };
        inputs[k] = [inp, out];
        row.append(Object.assign(document.createElement('span'), { textContent: label }), inp, out);
        sec.append(row);
      }
      panel.append(sec);
    }
    const layers = document.createElement('details');
    layers.innerHTML = '<summary>Layers</summary>';
    for (const el of stage.querySelectorAll('[data-layer]')) {
      const row = document.createElement('label');
      row.className = 'check';
      const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
      box.onchange = () => (el.style.visibility = box.checked ? '' : 'hidden');
      row.append(box, el.dataset.layer);
      layers.append(row);
    }
    panel.append(layers);

    $('reset').onclick = () => {
      S = { ...DEFAULTS }; localStorage.removeItem(KEY);
      for (const k in inputs) { inputs[k][0].value = S[k]; inputs[k][1].value = S[k]; }
      buildAll();
    };
    $('copy').onclick = async () => {
      const text = JSON.stringify(S, null, 2);
      try { await navigator.clipboard.writeText(text); $('copy').textContent = 'Copied'; }
      catch { prompt('Settings', text); }
      setTimeout(() => ($('copy').textContent = 'Copy settings'), 1500);
    };
    // Reference toggle: the button and the R key flip the overlay between off and the last strength.
    let refLast = 0.5;
    const toggleRef = () => {
      if (S.refOpacity > 0) { refLast = S.refOpacity; S.refOpacity = 0; } else S.refOpacity = refLast;
      inputs.refOpacity[0].value = S.refOpacity; inputs.refOpacity[1].value = S.refOpacity;
      localStorage.setItem(KEY, JSON.stringify(S)); reference();
    };
    $('reftoggle').onclick = toggleRef;
    $('snapent').onclick = snapEntrance;
    addEventListener('keydown', (e) => { if ((e.key === 'r' || e.key === 'R') && e.target.tagName !== 'INPUT') toggleRef(); });
    $('ref').onload = reference;
    $('hide').onclick = () => document.body.classList.toggle('panel-hidden');

  }

  // View: scroll to zoom around the cursor, drag to pan. The button toggles fit and actual size.
  const frame = $('frame');
  const frameSize = () => [frame.clientWidth || innerWidth, frame.clientHeight || innerHeight];
  const view = { k: 1, x: 0, y: 0 };
  window.ISLAND_VIEW = view;   // jelly-world.js draws through the same pan and zoom
  const apply = () => { stage.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.k})`; };
  const fit = () => {
    const [vw, vh] = frameSize();
    view.k = Math.min(vw / SW, vh / SH);
    view.x = (vw - SW * view.k) / 2; view.y = (vh - SH * view.k) / 2;
    apply();
    if (!play && !reviewRoute) $('zoom').textContent = 'Actual size';
  };
  const zoomAt = (px, py, k) => {
    k = Math.min(4, Math.max(0.1, k));
    view.x = px - (px - view.x) * (k / view.k); view.y = py - (py - view.y) * (k / view.k); view.k = k;
    apply();
    if (!play && !reviewRoute) $('zoom').textContent = 'Fit to window';
  };
  // The scope, review UI, and the WebGL scene share the same terrain transform.
  window.ISLAND_CAMERA = { view, apply, fit, zoomAt };
  buildAll();
  fit();
  if (play) {
    addEventListener('resize', () => { if (!window.WORLD) fit(); });
    return;
  }

  const frameXY = (e) => { const r = frame.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  frame.addEventListener('wheel', (e) => { e.preventDefault(); const [px, py] = frameXY(e); zoomAt(px, py, view.k * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  let drag = null;
  frame.addEventListener('pointerdown', (e) => { e.preventDefault(); const [px, py] = frameXY(e); drag = [px - view.x, py - view.y]; frame.setPointerCapture(e.pointerId); frame.classList.add('dragging'); });
  frame.addEventListener('pointermove', (e) => { if (drag) { const [px, py] = frameXY(e); view.x = px - drag[0]; view.y = py - drag[1]; apply(); } });
  frame.addEventListener('pointerup', () => { drag = null; frame.classList.remove('dragging'); });
  if (reviewRoute) {
    addEventListener('resize', () => {
      if (window.WORLD?.review?.isActive?.()) window.WORLD.review.frameCamera();
      else fit();
    });
    return;
  }
  $('zoom').onclick = () => { const [vw, vh] = frameSize(); $('zoom').textContent === 'Actual size' ? zoomAt(vw / 2, vh / 2, 1) : fit(); };
  addEventListener('resize', fit);
  // Follow Rosa: zoom in on the walking jelly and keep her centred until clicked again or the view is dragged.
  let following = false;
  const follow = () => {
    if (!following) return;
    const p = WALKERS.where();
    if (p) {
      const [vw, vh] = frameSize();
      const k = 3, x = S.entX + p[0] * S.entScale, y = S.entY + p[1] * S.entScale;
      view.k = k; view.x = vw / 2 - x * k; view.y = vh / 2 - y * k; apply();
    }
    requestAnimationFrame(follow);
  };
  const setFollow = (on) => { following = on; $('follow').textContent = on ? 'Stop following' : 'Follow Rosa'; if (on) { $('zoom').textContent = 'Fit to window'; follow(); } };
  $('follow').onclick = () => setFollow(!following);
  frame.addEventListener('pointerdown', () => setFollow(false));
  frame.addEventListener('wheel', () => setFollow(false));

})();
