// The lens stays centered. Aiming, sway and recoil move the shared terrain/WebGL camera.
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (a, b, t) => a + (b - a) * t;
const [stageWidth, stageHeight] = window.ISLAND.stage;

export function createScope(frame, camera, fire) {
  const lens = document.createElement('div');
  lens.className = 'scope-lens';
  lens.setAttribute('aria-hidden', 'true');
  frame.append(lens);

  const controls = document.createElement('div');
  controls.className = 'scope-controls';
  controls.innerHTML = `
    <div class="scope-guide" aria-live="polite"></div>
    <button type="button" class="scope-toggle">Raise scope</button>
    <button type="button" class="scope-steady" aria-pressed="false">Hold breath</button>`;
  document.body.append(controls);
  const guide = controls.querySelector('.scope-guide');
  const toggle = controls.querySelector('.scope-toggle');
  const steadyButton = controls.querySelector('.scope-steady');
  const finePointer = matchMedia('(pointer: fine)');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');

  const { entX, entY, entScale } = window.ISLAND_S();
  const [entranceWidth] = window.SCENES.entrance.size;
  let x = entX + entranceWidth * entScale / 2, y = entY + 64 * entScale;
  let zoom = 1.8, raised = false, reload = false, open = 0;
  let shift = false, steadyFinger = null, steady = 0, breath = 1, winded = false;
  let cx = 0, cy = 0, radius = 0, fit = 1, minScale = 1;
  let markAt = -Infinity;
  const pointers = new Map();
  let pinching = false, pinchDistance = 0;

  function resize() {
    const portrait = innerWidth < innerHeight;
    cx = innerWidth / 2;
    cy = innerHeight * (portrait ? .47 : .52);
    radius = Math.min(innerWidth * .455, innerHeight * .445);
    fit = Math.min(innerWidth / stageWidth, innerHeight / stageHeight);
    minScale = Math.max(fit * 1.4, radius / 215);
    lens.style.setProperty('--lens-y', cy + 'px');
    lens.style.setProperty('--lens-r', radius + 'px');
  }
  resize();
  addEventListener('resize', resize);

  function updateControls() {
    const scoped = raised && !reload;
    toggle.textContent = reload ? 'Reloading…' : raised ? 'Lower scope' : 'Raise scope';
    toggle.disabled = reload;
    steadyButton.hidden = !scoped;
    steadyButton.setAttribute('aria-pressed', String(scoped && (shift || steadyFinger !== null)));
    guide.textContent = reload ? '' : !scoped ? (finePointer.matches ? 'Click the island to scope in' : 'Tap the island to scope in')
      : finePointer.matches ? 'Drag to aim · Click to fire · Scroll to zoom'
      : 'Drag to aim · Tap to fire · Pinch to zoom';
    frame.classList.toggle('scope-raised', scoped);
  }
  finePointer.addEventListener('change', updateControls);
  updateControls();

  function raiseAt(screenX, screenY) {
    const { view } = camera;
    x = clamp((screenX - view.x) / view.k, 0, stageWidth);
    y = clamp((screenY - view.y) / view.k, 0, stageHeight);
    raised = true;
    updateControls();
  }
  function toggleScope() {
    if (reload) return;
    raised = !raised;
    updateControls();
  }
  toggle.onclick = toggleScope;

  function magnify(ratio, screenX, screenY) {
    if (reload) return;
    if (!raised) {
      if (ratio <= 1.015) return;
      zoom = 1.8;
      raiseAt(screenX, screenY);
    }
    const next = zoom * ratio;
    if (next < .9) {
      raised = false;
      zoom = 1;
      updateControls();
    } else {
      zoom = Math.min(next, 4.5);
    }
  }
  frame.addEventListener('wheel', event => {
    event.preventDefault();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? innerHeight : 1;
    magnify(Math.exp(-event.deltaY * unit * .0015), event.clientX, event.clientY);
  }, { passive: false });
  frame.addEventListener('contextmenu', event => {
    event.preventDefault();
    toggleScope();
  });

  function pinchSpan() {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  frame.addEventListener('pointerdown', event => {
    if (event.button !== 0) return;
    const { pointerId, clientX: px, clientY: py } = event;
    pointers.set(pointerId, { x: px, y: py, startX: px, startY: py, moved: false });
    frame.setPointerCapture(pointerId);
    if (pointers.size === 2) {
      pinching = true;
      pinchDistance = pinchSpan();
    }
  });
  frame.addEventListener('pointermove', event => {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    const dx = event.clientX - p.x, dy = event.clientY - p.y;
    p.x = event.clientX;
    p.y = event.clientY;
    if (pinching) {
      if (pointers.size < 2) return;
      const [a, b] = pointers.values();
      const distance = pinchSpan();
      if (pinchDistance >= 8 && distance >= 8) {
        magnify(distance / pinchDistance, (a.x + b.x) / 2, (a.y + b.y) / 2);
      }
      pinchDistance = distance;
      return;
    }
    if (!p.moved) {
      p.moved = Math.hypot(p.x - p.startX, p.y - p.startY) >= 6;
      if (!p.moved || !raised || reload) return;
      x = clamp(x - (p.x - p.startX) / camera.view.k, 0, stageWidth);
      y = clamp(y - (p.y - p.startY) / camera.view.k, 0, stageHeight);
      return;
    }
    if (raised && !reload) {
      x = clamp(x - dx / camera.view.k, 0, stageWidth);
      y = clamp(y - dy / camera.view.k, 0, stageHeight);
    }
  });
  function finishPointer(event) {
    const p = pointers.get(event.pointerId);
    if (!p) return;
    const tap = !pinching && !p.moved && Math.hypot(event.clientX - p.startX, event.clientY - p.startY) < 6;
    pointers.delete(event.pointerId);
    if (pointers.size < 2) pinchDistance = 0;
    if (!pointers.size) pinching = false;
    if (event.type !== 'pointerup' || !tap || reload) return;
    if (!raised) raiseAt(event.clientX, event.clientY);
    else if (open >= .85) fire(cx, cy);
  }
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    frame.addEventListener(type, finishPointer);
  }

  steadyButton.addEventListener('pointerdown', event => {
    if (event.button !== 0 || steadyFinger !== null) return;
    steadyFinger = event.pointerId;
    steadyButton.setPointerCapture(event.pointerId);
    updateControls();
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    steadyButton.addEventListener(type, event => {
      if (steadyFinger !== event.pointerId) return;
      steadyFinger = null;
      updateControls();
    });
  }
  addEventListener('keydown', event => {
    if (event.repeat) return;
    if (event.code === 'KeyE') toggleScope();
    if (event.key === 'Shift') { shift = true; updateControls(); }
  });
  addEventListener('keyup', event => {
    if (event.key === 'Shift') { shift = false; updateControls(); }
  });
  addEventListener('blur', () => {
    pointers.clear();
    pinching = false;
    pinchDistance = 0;
    shift = false;
    steadyFinger = null;
    updateControls();
  });

  function update(dt, now, reloading, recoilAt) {
    if (reload !== reloading) {
      reload = reloading;
      if (reload) steadyFinger = null;
      updateControls();
    }
    const scoped = raised && !reload;
    open = reducedMotion.matches ? Number(scoped) : clamp(open + dt * (scoped ? 6 : -6), 0, 1);
    const amount = open * open * (3 - 2 * open);
    const holding = scoped && (shift || steadyFinger !== null) && !winded;
    breath = clamp(breath + dt * (holding ? -.3 : .25), 0, 1);
    if (breath === 0) winded = true;
    if (winded && breath > .4 && !shift && steadyFinger === null) winded = false;
    steady = clamp(steady + dt * (holding && !winded ? 5 : -4), 0, 1);
    const sway = reducedMotion.matches ? 0 : (1 - steady * .94) * 3.4;
    const age = now - recoilAt;
    const recoil = reducedMotion.matches || age > .4 ? 0 : age < .045 ? age / .045
      : Math.exp(-(age - .045) * 16) * Math.cos((age - .045) * 22);
    const scale = minScale * Math.max(1, zoom);
    const { view, apply } = camera;
    const nextX = mix((innerWidth - stageWidth * fit) / 2,
      cx - x * scale + sway * Math.sin(now * 2.1) + recoil * 3, amount);
    const nextY = mix((innerHeight - stageHeight * fit) / 2,
      cy - y * scale + sway * Math.cos(now * 1.7) + recoil * 15, amount);
    const nextScale = mix(fit, scale, amount);
    if (view.k !== nextScale || view.x !== nextX || view.y !== nextY) {
      Object.assign(view, { k: nextScale, x: nextX, y: nextY });
      apply();
    }
    lens.style.opacity = amount;
    return { x: cx, y: cy, active: scoped };
  }

  function draw(ctx, now) {
    if (open === 0) return;
    const r = radius - 8;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.globalAlpha = open;
    ctx.beginPath();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      ctx.moveTo(dx * 13, dy * 13);
      ctx.lineTo(dx * r, dy * r);
      for (let i = 1; i <= 4; i++) {
        const tick = r * i * .15, width = i === 4 ? 5 : 3;
        ctx.moveTo(dx * tick - dy * width, dy * tick - dx * width);
        ctx.lineTo(dx * tick + dy * width, dy * tick + dx * width);
      }
    }
    ctx.moveTo(8, 0);
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.strokeStyle = '#fff9ecb0';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.strokeStyle = '#241831';
    ctx.lineWidth = 1.25;
    ctx.stroke();
    ctx.fillStyle = '#241831';
    ctx.beginPath();
    ctx.arc(0, 0, 1.7, 0, Math.PI * 2);
    ctx.fill();

    if (breath < 1) {
      ctx.beginPath();
      ctx.arc(0, 0, r - 6, Math.PI * .3, Math.PI * (.3 + .4 * breath));
      ctx.strokeStyle = '#b6f8e9';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    if (now - markAt < .36) {
      ctx.globalAlpha *= 1 - (now - markAt) / .36;
      ctx.beginPath();
      for (const dx of [-1, 1]) for (const dy of [-1, 1]) {
        ctx.moveTo(dx * 7, dy * 7);
        ctx.lineTo(dx * 16, dy * 16);
      }
      ctx.strokeStyle = '#fff4bf';
      ctx.lineWidth = 3;
      ctx.stroke();
    }
    ctx.restore();
  }

  return { update, draw, hit: () => { markAt = performance.now() / 1000; } };
}
