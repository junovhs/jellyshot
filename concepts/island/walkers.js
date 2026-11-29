// Baked jellies (assets/jellies, from the workshop rig: ART-02, DEC-15) walking around a set piece.
// They live in the scene's own units, inside the same layers as the set piece, so they scale with it,
// sort by depth with its pieces (z = 1000 + y) and get the same drop shadow (contact.js) as everything else.
window.WALKERS = (() => {
  // Rosa's rounds at the main entrance: the pier, up through the arch, and around the plaza behind it.
  // Each node lists the nodes she may walk to next.
  const ENTRANCE_PATHS = {
    pierEnd: [[790, 655], ['pierHead']],
    pierHead: [[790, 505], ['pierEnd', 'arch']],
    arch: [[790, 420], ['pierHead', 'plazaL', 'plazaR', 'plazaC']],
    plazaL: [[680, 365], ['arch', 'plazaC', 'backL']],
    plazaR: [[905, 372], ['arch', 'plazaC', 'backR']],
    plazaC: [[795, 330], ['plazaL', 'plazaR', 'backL', 'backR', 'arch']],
    backL: [[700, 270], ['plazaL', 'plazaC', 'backR']],
    backR: [[885, 272], ['plazaR', 'plazaC', 'backL']],
  };

  const walkers = [];
  let size = 40, speed = 30, last = 0, running = false;

  function make(spriteKey, start, paths) {
    const m = window.JELLY_SPRITES[spriteKey];
    const src = `assets/jellies/${m.file}?v=${m.version ?? ''}`;
    const el = document.createElement('div'); el.className = 'piece walker';
    const img = document.createElement('div'); img.className = 'sprite';
    el.append(img);
    // shadow: the same structure contact.js builds for a piece, with the atlas as a background
    const sh = document.createElement('div');
    const shape = document.createElement('div'); shape.className = 'shape';
    const cut = document.createElement('div'); cut.className = 'cut';
    shape.append(cut); sh.append(shape);
    const atlasW = m.pad + m.frames * m.cell.stride[0], atlasH = m.pad + m.dirs * m.cell.stride[1];
    const w = { m, src, el, img, sh, shape, cut, atlasW, atlasH, paths, node: start, x: paths[start][0][0], y: paths[start][0][1], t: Math.random() * 10, dir: 0 };
    w.target = pickNext(w);
    for (const e of [img, cut]) Object.assign(e.style, { position: 'absolute', backgroundImage: `url(${src})`, backgroundRepeat: 'no-repeat' });
    walkers.push(w);
    return w;
  }
  function pickNext(w) {
    const next = w.paths[w.node][1];
    let n; do n = next[Math.floor(Math.random() * next.length)]; while (next.length > 1 && n === w.prev);
    w.prev = w.node; return n;
  }
  const PAD = 80;   // contact.js room around each shadow
  function layout(w) {
    const { m } = w, k = size / m.jellyPx, cw = m.cell.w * k, ch = m.cell.h * k;
    const L = -m.pivot[0] * k, T = -m.pivot[1] * k;
    w.k = k;
    Object.assign(w.img.style, { left: `${L}px`, top: `${T}px`, width: `${cw}px`, height: `${ch}px`, backgroundSize: `${w.atlasW * k}px ${w.atlasH * k}px` });
    Object.assign(w.shape.style, { left: `${L - PAD}px`, top: `${T - PAD}px`, width: `${cw + 2 * PAD}px`, height: `${ch + 2 * PAD}px` });
    w.shape.style.setProperty('--hpx', `${ch}px`);
    Object.assign(w.cut.style, { left: `${PAD}px`, top: `${PAD}px`, width: `${cw}px`, height: `${ch}px`, backgroundSize: `${w.atlasW * k}px ${w.atlasH * k}px` });
  }
  function draw(w) {
    const { m, k } = w;
    const f = Math.floor(w.t * m.fps) % m.frames;
    const bx = -(m.cell.origin[0] + f * m.cell.stride[0]) * k, by = -(m.cell.origin[1] + w.dir * m.cell.stride[1]) * k;
    w.img.style.backgroundPosition = w.cut.style.backgroundPosition = `${bx}px ${by}px`;
    const pos = `left:${w.x.toFixed(1)}px;top:${w.y.toFixed(1)}px`;
    w.el.style.cssText = `${pos};z-index:${Math.round(1000 + w.y)}`;
    w.sh.style.cssText = pos;
  }
  // She steers rather than snapping: her heading turns toward the next node at a limited rate, so
  // corners become curves and her facing sweeps through the baked directions one by one.
  const TURN = 3.2;   // rad/s
  function step(dt) {
    for (const w of walkers) {
      const [tx, ty] = w.paths[w.target][0];
      const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy);
      if (d < 14) { w.node = w.target; w.target = pickNext(w); }
      const want = Math.atan2(dx, dy);   // 0 = down the screen, +pi/2 = right
      if (w.h == null) w.h = want;
      let dh = want - w.h; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      w.h += Math.max(-TURN * dt, Math.min(TURN * dt, dh));
      // slow down while turning hard, so she never orbits a node
      const v = speed * (0.45 + 0.55 * Math.max(0, Math.cos(dh)));
      w.x += Math.sin(w.h) * v * dt; w.y += Math.cos(w.h) * v * dt;
      const n = w.m.dirs;
      w.dir = ((Math.round(w.h / (Math.PI * 2 / n)) % n) + n) % n;
      w.t += dt * (v / Math.max(1, speed));   // the step cycle keeps pace with her speed
      draw(w);
    }
  }
  function tick(now) {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0; last = now;
    step(dt);
    requestAnimationFrame(tick);
  }

  // (Re)attach to the scene's layers; call after SCENE.render, which empties them.
  function attach(pieces, shadows) {
    if (!walkers.length && window.JELLY_SPRITES?.['rosa-walking']) make('rosa-walking', 'arch', ENTRANCE_PATHS);
    for (const w of walkers) { layout(w); pieces.append(w.el); shadows.append(w.sh); draw(w); }
    if (!running) { running = true; requestAnimationFrame(tick); }
  }
  function set(opts) { if (opts.size) size = opts.size; if (opts.speed != null) speed = opts.speed; for (const w of walkers) { layout(w); draw(w); } }
  // where the first walker is, in scene units (for following her with the view)
  const where = () => walkers[0] && [walkers[0].x, walkers[0].y];
  return { attach, set, where };
})();
