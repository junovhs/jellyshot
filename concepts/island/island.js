// Deterministic placement of decals inside or outside the coastline, plus review controls.
(() => {
  const stage = document.getElementById('stage');
  const island = new Path2D(ISLAND.island), water = new Path2D(ISLAND.water);
  const ctx = document.createElement('canvas').getContext('2d');
  const inIsland = (x, y) => ctx.isPointInPath(island, x, y);
  const inWater = (x, y) => ctx.isPointInPath(water, x, y);
  let seed = 20261128;
  const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const pick = (n) => Math.floor(rand() * n);

  // Dirt decals: on dry sand, clear of the waterway by a margin.
  const dirt = document.getElementById('dirt');
  const near = (x, y, r, test) => [[0,0],[r,0],[-r,0],[0,r],[0,-r]].some(([dx, dy]) => test(x + dx, y + dy));
  for (let placed = 0, tries = 0; placed < 90 && tries < 5000; tries++) {
    const x = 60 + rand() * 1928, y = 60 + rand() * 1262;
    if (!inIsland(x, y) || near(x, y, 60, (a, b) => !inIsland(a, b)) || near(x, y, 50, inWater)) continue;
    const img = new Image();
    img.src = `assets/dirt/dirt-${String(1 + pick(16)).padStart(2, '0')}.png`;
    img.className = 'dirt'; img.alt = '';
    img.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;--s:${(.2 + rand() * .16).toFixed(2)};--r:${(rand() * 16 - 8).toFixed(1)}deg;--o:${(.45 + rand() * .35).toFixed(2)}`;
    dirt.append(img); placed++;
  }

  // Wave decals: open water only, away from the shelf.
  const waves = document.getElementById('waves');
  for (let placed = 0, tries = 0; placed < 46 && tries < 5000; tries++) {
    const x = rand() * 2048, y = rand() * 1382;
    if (near(x, y, 90, inIsland)) continue;
    const img = new Image();
    img.src = `assets/waves/wave-${String(1 + pick(8)).padStart(2, '0')}.png`;
    img.className = 'wave'; img.alt = '';
    img.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;--s:${(.28 + rand() * .2).toFixed(2)};--o:${(.55 + rand() * .4).toFixed(2)};--d:${(5 + rand() * 5).toFixed(1)}s;--delay:${(-rand() * 8).toFixed(1)}s`;
    waves.append(img); placed++;
  }

  // Layer toggles (layers sharing a name toggle together).
  const toggles = document.getElementById('toggles');
  const groups = new Map();
  for (const el of stage.querySelectorAll('[data-layer]')) {
    const name = el.dataset.layer;
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(el);
  }
  for (const [name, els] of groups) {
    const label = document.createElement('label');
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
    box.onchange = () => els.forEach((el) => (el.style.visibility = box.checked ? '' : 'hidden'));
    label.append(box, name);
    toggles.append(label);
  }

  // Fit to window, or show at actual size (2048 x 1382) and scroll.
  const zoom = document.getElementById('zoom');
  let actual = false;
  const fit = () => {
    const k = actual ? 1 : Math.min(innerWidth / 2048, innerHeight / 1382);
    stage.style.transform = `scale(${k})`;
    stage.style.marginBottom = actual ? '' : `${1382 * (k - 1)}px`;
    document.body.classList.toggle('actual', actual);
    zoom.textContent = actual ? 'Fit to window' : 'Actual size';
  };
  zoom.onclick = () => { actual = !actual; fit(); };
  addEventListener('resize', fit);
  fit();
})();
