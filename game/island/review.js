import {
  FACING_PRESETS,
  formatFacingLabel,
  parseReviewParams,
  serializeReviewParams,
} from './review-state.js';

const SCALE_PRESETS = [
  { id: 'survey', label: 'Survey' },
  { id: 'gameplay', label: 'Gameplay' },
  { id: 'scope', label: 'Scope' },
  { id: 'max-scope', label: 'Max Scope' },
  { id: 'closeup', label: 'Close-up' },
];

const BACKDROPS = [
  { id: 'island-plaza', label: 'Island Plaza' },
  { id: 'island-occlusion', label: 'Island Occlusion' },
  { id: 'neutral-light', label: 'Neutral Light' },
  { id: 'neutral-dark', label: 'Neutral Dark' },
];

const BLINK_MODES = [
  { id: 'auto', label: 'Auto' },
  { id: 'open', label: 'Open' },
  { id: 'closed', label: 'Closed' },
];

const REVIEW_QUERY_KEYS = [
  'review', 'mode', 'crowd', 'backdrop', 'shadows', 'atlas', 'col',
  'headwear', 'head', 'eyewear', 'face', 'prop', 'rightHand',
  'rel', 'height', 'dx', 'dy', 'accScale', 'edx', 'edy', 'eyeScale', 'facing', 'turntable', 'turntableSpeed',
  'pose', 'paused', 'frame', 'blink', 'jiggle', 'scale', 'mobile', 'panel',
];

let rafId = 0;
let panelVisible = true;
let uiRefs = null;

function ensureReviewStylesheet() {
  const existing = document.head.querySelector('link[data-review-css], link[href="review.css"], link[href$="/review.css"]');
  if (existing) return existing;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = new URL('review.css', import.meta.url).href;
  link.dataset.reviewCss = '1';
  document.head.appendChild(link);
  return link;
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === null) continue;
    if (k === 'className') node.className = v;
    else if (k === 'style') node.setAttribute('style', String(v));
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k in node && k !== 'list') node[k] = v;
    else node.setAttribute(k, String(v));
  }
  for (const child of children) {
    if (child === null || child === undefined) continue;
    node.append(typeof child === 'string' ? document.createTextNode(child) : child);
  }
  return node;
}

function makeSection(title, badgeText = null) {
  const titleEl = el('div', { className: 'review-section-title' }, el('span', {}, title));
  if (badgeText) titleEl.append(el('span', { className: 'review-badge' }, badgeText));
  return el('section', { className: 'review-section' }, titleEl);
}

function makeSliderRow(label, { min, max, step, format = v => String(v), onInput }) {
  const output = el('output', {});
  const input = el('input', {
    type: 'range',
    min: String(min),
    max: String(max),
    step: String(step),
    onInput: () => {
      const value = Number(input.value);
      output.value = format(value);
      onInput(value);
    },
  });
  const row = el('label', { className: 'review-row' }, el('span', {}, label), input, output);
  return {
    row,
    input,
    output,
    set(value) {
      input.value = String(value);
      output.value = format(Number(value));
    },
  };
}

function flashButton(btn, tempText, durationMs = 1500) {
  const original = btn.dataset.originalLabel || btn.textContent;
  btn.dataset.originalLabel = original;
  btn.textContent = tempText;
  clearTimeout(btn._flashTimer);
  btn._flashTimer = setTimeout(() => {
    btn.textContent = original;
  }, durationMs);
}

async function copyWithFallback(text, btn, promptLabel) {
  try {
    await navigator.clipboard.writeText(text);
    flashButton(btn, 'Copied!');
  } catch {
    window.prompt(promptLabel, text);
  }
}

function syncBodyClasses(state) {
  document.body.classList.add('review-mode');
  document.body.classList.toggle('review-pair', state.mode === 'pair');
  document.body.classList.toggle('review-panel-hidden', !panelVisible);
  document.body.classList.toggle('review-mobile', Boolean(state.mobileFrame));
}

function syncUrl(state) {
  const query = serializeReviewParams({ ...state, panel: panelVisible });
  history.replaceState(null, '', `${location.pathname}?${query}`);
}

function readAtlasDimensions(review, state, stats) {
  const manifest = review.manifest || {};
  const scale = state.atlasMode === 'lite' ? 0.5 : 1;
  const bodyW = stats?.bodyW ?? stats?.body?.w ?? Math.round((manifest.body?.w ?? 0) * scale);
  const bodyH = stats?.bodyH ?? stats?.body?.h ?? Math.round((manifest.body?.h ?? 0) * scale);
  const accW = stats?.accW ?? stats?.acc?.w ?? Math.round((manifest.acc?.w ?? 0) * scale);
  const accH = stats?.accH ?? stats?.acc?.h ?? Math.round((manifest.acc?.h ?? 0) * scale);
  return { bodyW, bodyH, accW, accH };
}

function buildReviewDom(review) {
  const state = review.getState();
  const manifest = review.manifest || {};
  const dirs = manifest.dirs ?? 32;
  const pitchRad = manifest.pitch ?? 0.42;
  const pitchDeg = (pitchRad * 180 / Math.PI).toFixed(2);

  const applyPatch = (patch, { updateUrl = true } = {}) => {
    review.setState(patch);
    const next = review.getState();
    syncBodyClasses(next);
    syncControls(next);
    if (updateUrl) syncUrl(next);
    return next;
  };

  // Info header
  const metaProjection = el('div', {}, `Pitch ${pitchDeg}° / ${pitchRad.toFixed(2)} rad · ${dirs} dirs`);
  const metaAtlas = el('div', {});
  const metaPerf = el('div', {});
  const hideBtn = el('button', {
    title: 'Hide review panel (panel=0)',
    onClick: () => {
      if (matchMedia('(max-width: 640px)').matches) {
        setDrawerCollapsed(true);
        return;
      }
      panelVisible = false;
      const cur = review.getState();
      syncBodyClasses(cur);
      syncUrl(cur);
    },
  }, '◧');

  const header = el(
    'div',
    { className: 'review-header' },
    el('div', { className: 'review-title-row' }, el('span', { className: 'review-title' }, 'Jelly Review Studio'), hideBtn),
    el('div', { className: 'review-meta' }, metaProjection, metaAtlas, metaPerf),
  );

  // 1. Mode section
  const modeSec = makeSection('Mode');
  const modeButtons = [
    { key: 'pair', label: 'Pair', onClick: () => applyPatch({ mode: 'pair' }) },
    { key: 'crowd-60', label: 'Crowd 60', onClick: () => applyPatch({ mode: 'crowd', crowdCount: 60 }) },
    { key: 'crowd-150', label: 'Dense 150', onClick: () => applyPatch({ mode: 'crowd', crowdCount: 150 }) },
  ].map(item => el('button', { dataset: { modeBtn: item.key }, onClick: item.onClick }, item.label));
  modeSec.append(el('div', { className: 'review-grid-3' }, ...modeButtons));

  // 2. Outfit section
  const outfitSec = makeSection('Outfit');
  const swatchButtons = (review.HUES || []).map(hex => el('button', {
    className: 'review-swatch',
    title: hex,
    style: `background:${hex}`,
    dataset: { swatch: hex.toLowerCase() },
    onClick: () => applyPatch({ col: hex }),
  }));
  const colorPicker = el('input', {
    type: 'color',
    title: 'Custom jelly color',
    onInput: () => applyPatch({ col: colorPicker.value }),
  });
  outfitSec.append(el('div', { className: 'review-swatches' }, ...swatchButtons, colorPicker));

  const validHeadwear = review.HEADWEAR || review.HEADS || [];
  const validEyewear = review.EYEWEAR || [];
  const validFace = review.FACE || [];
  const validProps = review.PROPS || [];
  const presets = review.PRESETS || {};

  const presetSelect = el(
    'select',
    {
      onChange: () => {
        const preset = presets[presetSelect.value];
        if (!preset) return;
        applyPatch({
          col: preset.col ?? review.getState().col,
          headwear: preset.headwear ?? null,
          eyewear: preset.eyewear ?? null,
          face: preset.face ?? null,
          prop: preset.rightHand ?? null,
        });
      },
    },
    el('option', { value: 'custom' }, 'Custom'),
    ...Object.entries(presets).map(([id, preset]) => el('option', { value: id }, preset.label || id)),
  );
  const headwearSelect = el(
    'select',
    { onChange: () => applyPatch({ headwear: headwearSelect.value === 'none' ? null : headwearSelect.value }) },
    el('option', { value: 'none' }, 'None (Bare)'),
    ...validHeadwear.map(id => el('option', { value: id }, id)),
  );
  const eyewearSelect = el(
    'select',
    { onChange: () => applyPatch({ eyewear: eyewearSelect.value === 'none' ? null : eyewearSelect.value }) },
    el('option', { value: 'none' }, 'None (Bare)'),
    ...validEyewear.map(id => el('option', { value: id }, id)),
  );
  const faceSelect = el(
    'select',
    { onChange: () => applyPatch({ face: faceSelect.value === 'none' ? null : faceSelect.value }) },
    el('option', { value: 'none' }, 'None (Bare)'),
    ...validFace.map(id => el('option', { value: id }, id)),
  );
  const propSelect = el(
    'select',
    { onChange: () => applyPatch({ prop: propSelect.value === 'none' ? null : propSelect.value }) },
    el('option', { value: 'none' }, 'None (Bare)'),
    ...validProps.map(id => el('option', { value: id }, id)),
  );
  outfitSec.append(
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Preset'), presetSelect),
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Headwear'), headwearSelect),
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Eyewear'), eyewearSelect),
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Face'), faceSelect),
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Right Hand'), propSelect),
  );

  const relSlider = makeSliderRow('Body Scale', {
    min: 0.6,
    max: 1.5,
    step: 0.05,
    format: v => `${v.toFixed(2)}×`,
    onInput: rel => applyPatch({ rel }),
  });
  const heightSlider = makeSliderRow('Scene Height', {
    min: 16,
    max: 120,
    step: 1,
    format: v => `${Math.round(v)} px`,
    onInput: jellyHeight => applyPatch({ jellyHeight }),
  });
  outfitSec.append(relSlider.row, heightSlider.row);

  // Preview Tune subpanel
  let tuneTarget = 'accTune';
  const tuneTargetBtns = [
    { key: 'accTune', label: 'Headwear' },
    { key: 'eyeTune', label: 'Eyewear' },
  ].map(item => el('button', {
    dataset: { tuneTarget: item.key },
    onClick: () => {
      tuneTarget = item.key;
      syncControls(review.getState());
    },
  }, item.label));
  const updateActiveTune = patch => {
    const cur = review.getState();
    applyPatch({ [tuneTarget]: { ...cur[tuneTarget], ...patch } });
  };
  const tuneDx = makeSliderRow('Offset X', {
    min: -40,
    max: 40,
    step: 0.5,
    format: v => `${v.toFixed(1)}`,
    onInput: dx => updateActiveTune({ dx }),
  });
  const tuneDy = makeSliderRow('Offset Y', {
    min: -40,
    max: 40,
    step: 0.5,
    format: v => `${v.toFixed(1)}`,
    onInput: dy => updateActiveTune({ dy }),
  });
  const tuneScale = makeSliderRow('Scale', {
    min: 0.4,
    max: 1.8,
    step: 0.02,
    format: v => `${v.toFixed(2)}×`,
    onInput: scale => updateActiveTune({ scale }),
  });
  const resetTuneBtn = el('button', {
    onClick: () => applyPatch({ [tuneTarget]: { dx: 0, dy: 0, scale: 1.0 } }),
  }, 'Reset');
  const tunePanel = el(
    'div',
    { className: 'review-subpanel' },
    el(
      'div',
      { className: 'review-section-title' },
      el('span', {}, 'Preview Tune'),
      el('span', { className: 'review-badge' }, 'PREVIEW ONLY'),
    ),
    el('div', { className: 'review-grid-2' }, ...tuneTargetBtns),
    tuneDx.row,
    tuneDy.row,
    tuneScale.row,
    resetTuneBtn,
  );
  outfitSec.append(tunePanel);

  // 3. Facing section
  const facingSec = makeSection('Facing');
  const facingPresetBtns = FACING_PRESETS.map(p => el('button', {
    dataset: { facingPreset: String(p.facing) },
    onClick: () => applyPatch({ facing: p.facing }),
  }, p.label));
  const facingReadout = el('div', { className: 'review-facing-readout' });
  const facingSlider = el('input', {
    type: 'range',
    min: '0',
    max: String(dirs - 1),
    step: '1',
    onInput: () => applyPatch({ facing: Number(facingSlider.value) }),
  });
  const turntableBtn = el('button', {
    onClick: () => applyPatch({ turntable: !review.getState().turntable }),
  }, 'Turntable');
  const speedSlider = makeSliderRow('Speed', {
    min: 1,
    max: 24,
    step: 1,
    format: v => `${Math.round(v)} d/s`,
    onInput: turntableSpeed => applyPatch({ turntableSpeed }),
  });
  facingSec.append(
    el('div', { className: 'review-pills' }, ...facingPresetBtns),
    el('div', { className: 'review-row review-row-wide' }, el('span', {}, 'Direction'), facingReadout),
    facingSlider,
    el('div', { className: 'review-grid-2' }, turntableBtn),
    speedSlider.row,
  );

  // 4. Motion & Expression section
  const motionSec = makeSection('Motion & Expression');
  const poseBtns = ['idle', 'walk'].map(pose => el('button', {
    dataset: { pose },
    onClick: () => applyPatch({ pose }),
  }, pose === 'idle' ? 'Idle' : 'Walk'));
  const pauseBtn = el('button', {
    onClick: () => applyPatch({ paused: !review.getState().paused }),
  }, 'Pause');
  const frameSlider = makeSliderRow('Walk Frame', {
    min: 0,
    max: 15,
    step: 1,
    format: v => `${Math.round(v)}`,
    onInput: frame => applyPatch({ pose: 'walk', paused: true, frame }),
  });
  const blinkBtns = BLINK_MODES.map(b => el('button', {
    dataset: { blink: b.id },
    onClick: () => applyPatch({ blinkMode: b.id }),
  }, b.label));
  const jiggleBtn = el('button', {
    onClick: () => applyPatch({ jiggle: !review.getState().jiggle }),
  }, 'Jiggle');
  motionSec.append(
    el('div', { className: 'review-grid-3' }, ...poseBtns, pauseBtn),
    frameSlider.row,
    el('div', { className: 'review-grid-3' }, ...blinkBtns),
    jiggleBtn,
  );

  // 5. Camera & Scene section
  const cameraSec = makeSection('Camera & Scene');
  const scaleBtns = SCALE_PRESETS.map(p => el('button', {
    dataset: { scalePreset: p.id },
    onClick: () => {
      applyPatch({ scalePreset: p.id });
      review.frameCamera(p.id);
    },
  }, p.label));
  const backdropSelect = el(
    'select',
    { onChange: () => applyPatch({ backdrop: backdropSelect.value }) },
    ...BACKDROPS.map(b => el('option', { value: b.id }, b.label)),
  );
  const shadowsCheckbox = el('input', {
    type: 'checkbox',
    onChange: () => applyPatch({ shadows: shadowsCheckbox.checked }),
  });
  const senseBtn = el('button', {
    title: 'Toggle Target Sense (T)',
    onClick: () => {
      const targetSense = document.getElementById('playSense');
      if (targetSense) targetSense.click();
      syncSenseButton();
    },
  }, 'Target Sense (T)');
  const atlasBtn = el('button', {
    onClick: async () => {
      const current = review.getState();
      const nextMode = current.atlasMode === 'full' ? 'lite' : 'full';
      atlasBtn.disabled = true;
      try {
        await review.setAtlasMode(nextMode);
        const updated = review.getState();
        syncBodyClasses(updated);
        syncControls(updated);
        syncUrl(updated);
      } finally {
        atlasBtn.disabled = false;
      }
    },
  }, 'Atlas: Full');
  const mobileBtn = el('button', {
    onClick: () => {
      const nextMobile = !review.getState().mobileFrame;
      const updated = applyPatch({ mobileFrame: nextMobile });
      requestAnimationFrame(() => review.frameCamera(updated.scalePreset));
    },
  }, 'Mobile 390×844');

  cameraSec.append(
    el('div', { className: 'review-pills' }, ...scaleBtns),
    el('label', { className: 'review-row review-row-wide' }, el('span', {}, 'Backdrop'), backdropSelect),
    el('label', { className: 'review-check' }, shadowsCheckbox, el('span', {}, 'Ground Shadows')),
    el('div', { className: 'review-grid-2' }, senseBtn, atlasBtn),
    mobileBtn,
  );

  // 6. Actions section
  const actionsSec = makeSection('Actions');
  const detachBtn = el('button', { onClick: () => review.detachTest() }, 'Test Detach');
  const resetOutfitBtn = el('button', {
    onClick: () => {
      review.resetOutfit();
      const updated = review.getState();
      syncBodyClasses(updated);
      syncControls(updated);
      syncUrl(updated);
    },
  }, 'Reset Outfit');
  const copyConfigBtn = el('button', {
    onClick: () => copyWithFallback(JSON.stringify(review.exportConfig(), null, 2), copyConfigBtn, 'Review Config'),
  }, 'Copy Config');
  const copyUrlBtn = el('button', {
    onClick: () => {
      const url = new URL(`?${serializeReviewParams({ ...review.getState(), panel: panelVisible })}`, location.href).href;
      copyWithFallback(url, copyUrlBtn, 'Review Share URL');
    },
  }, 'Copy URL');
  const exitBtn = el('button', { className: 'danger', onClick: () => closeReview() }, 'Exit Review');

  actionsSec.append(
    el('div', { className: 'review-grid-2' }, detachBtn, resetOutfitBtn, copyConfigBtn, copyUrlBtn),
    exitBtn,
  );

  const body = el('div', { className: 'review-body' }, modeSec, outfitSec, facingSec, motionSec, cameraSec, actionsSec);
  const panelEl = el('aside', { id: 'reviewPanel', ariaLabel: 'Jelly Review Studio' }, header, body);
  const legendEl = el('div', { id: 'reviewLegend' }, 'Left: Bare Reference · Right: Dressed Candidate');
  const drawerToggleEl = el('button', {
    id: 'reviewDrawerToggle',
    type: 'button',
    'aria-controls': 'reviewPanel',
    onClick: () => setDrawerCollapsed(!document.body.classList.contains('review-drawer-collapsed')),
  }, 'Hide');

  function setDrawerCollapsed(collapsed) {
    document.body.classList.toggle('review-drawer-collapsed', collapsed);
    drawerToggleEl.textContent = collapsed ? 'Controls' : 'Hide';
    drawerToggleEl.setAttribute('aria-expanded', String(!collapsed));
  }
  setDrawerCollapsed(document.body.classList.contains('review-drawer-collapsed'));

  document.body.append(panelEl, legendEl, drawerToggleEl);

  function syncSenseButton() {
    const playSense = document.getElementById('playSense');
    senseBtn.classList.toggle('active', Boolean(playSense?.classList.contains('on')));
  }

  function syncInfoHeader(cur, fps = null) {
    const stats = review.getStats?.() || {};
    const atlasMode = stats.atlasMode || cur.atlasMode || 'full';
    const { bodyW, bodyH, accW, accH } = readAtlasDimensions(review, cur, stats);
    const dpr = Number(stats.dpr ?? window.devicePixelRatio ?? 1);
    const liveFps = Number.isFinite(stats.fps) && stats.fps > 0 ? Math.round(stats.fps) : fps;
    metaAtlas.textContent = `Atlas: ${atlasMode} · Body ${bodyW}×${bodyH} · Acc ${accW}×${accH}`;
    metaPerf.textContent = `${liveFps != null ? `${liveFps} fps` : '-- fps'} · DPR ${dpr.toFixed(2)}`;
  }

  function syncControls(cur) {
    const activeModeKey = cur.mode === 'pair' ? 'pair' : (cur.crowdCount >= 150 ? 'crowd-150' : (cur.crowdCount === 60 ? 'crowd-60' : ''));
    for (const btn of modeButtons) btn.classList.toggle('active', btn.dataset.modeBtn === activeModeKey);

    const colLower = (cur.col || '').toLowerCase();
    for (const sw of swatchButtons) sw.classList.toggle('active', sw.dataset.swatch === colLower);
    if (/^#[0-9a-f]{6}$/i.test(colLower)) colorPicker.value = colLower;

    const curHeadwear = (cur.headwear ?? cur.head) ?? null;
    const curEyewear = cur.eyewear ?? null;
    const curFace = cur.face ?? null;
    const curProp = (cur.prop ?? cur.rightHand) ?? null;
    const matchingPreset = Object.entries(presets).find(([, p]) =>
      (p.col || '').toLowerCase() === colLower
      && (p.headwear ?? null) === curHeadwear
      && (p.eyewear ?? null) === curEyewear
      && (p.face ?? null) === curFace
      && (p.rightHand ?? null) === curProp,
    );
    presetSelect.value = matchingPreset ? matchingPreset[0] : 'custom';
    headwearSelect.value = curHeadwear ?? 'none';
    eyewearSelect.value = curEyewear ?? 'none';
    faceSelect.value = curFace ?? 'none';
    propSelect.value = curProp ?? 'none';
    relSlider.set(cur.rel);
    heightSlider.set(cur.jellyHeight);
    for (const btn of tuneTargetBtns) btn.classList.toggle('active', btn.dataset.tuneTarget === tuneTarget);
    const activeTune = cur[tuneTarget] ?? { dx: 0, dy: 0, scale: 1 };
    tuneDx.set(activeTune.dx ?? 0);
    tuneDy.set(activeTune.dy ?? 0);
    tuneScale.set(activeTune.scale ?? 1);

    for (const btn of facingPresetBtns) btn.classList.toggle('active', Number(btn.dataset.facingPreset) === cur.facing);
    facingSlider.value = String(cur.facing);
    facingReadout.textContent = formatFacingLabel(cur.facing, dirs);
    turntableBtn.classList.toggle('active', Boolean(cur.turntable));
    speedSlider.set(cur.turntableSpeed ?? 6);

    for (const btn of poseBtns) btn.classList.toggle('active', btn.dataset.pose === cur.pose);
    pauseBtn.classList.toggle('active', Boolean(cur.paused));
    frameSlider.set(cur.frame ?? 0);
    for (const btn of blinkBtns) btn.classList.toggle('active', btn.dataset.blink === cur.blinkMode);
    jiggleBtn.classList.toggle('active', Boolean(cur.jiggle));

    for (const btn of scaleBtns) btn.classList.toggle('active', btn.dataset.scalePreset === cur.scalePreset);
    backdropSelect.value = cur.backdrop;
    shadowsCheckbox.checked = Boolean(cur.shadows);
    atlasBtn.textContent = cur.atlasMode === 'lite' ? 'Atlas: Lite' : 'Atlas: Full';
    atlasBtn.classList.toggle('active', cur.atlasMode === 'lite');
    mobileBtn.classList.toggle('active', Boolean(cur.mobileFrame));
    syncSenseButton();
    syncInfoHeader(cur);
  }

  uiRefs = {
    panelEl,
    legendEl,
    syncControls,
    syncPlayback(cur, fps) {
      facingSlider.value = String(cur.facing);
      facingReadout.textContent = formatFacingLabel(cur.facing, dirs);
      for (const btn of facingPresetBtns) btn.classList.toggle('active', Number(btn.dataset.facingPreset) === cur.facing);
      frameSlider.set(cur.frame ?? 0);
      syncSenseButton();
      syncInfoHeader(cur, fps);
    },
  };

  syncControls(state);
}

function startSyncLoop(review) {
  cancelAnimationFrame(rafId);
  let lastTick = performance.now();
  let frameCount = 0;
  let elapsed = 0;
  let lastFps = null, lastSync = 0, lastKey = '';

  const tick = now => {
    if (!uiRefs || !review.isActive()) {
      rafId = 0;
      return;
    }
    const dt = Math.max(0, (now - lastTick) / 1000);
    lastTick = now;
    frameCount++;
    elapsed += dt;
    if (elapsed >= 0.4) {
      lastFps = Math.round(frameCount / elapsed);
      frameCount = 0;
      elapsed = 0;
    }
    // the panel only needs a few updates a second; writing inputs every frame restyles it over the live canvas
    if (now - lastSync >= 200) {
      lastSync = now;
      const st = review.getState(), key = `${st.facing}|${st.frame}|${lastFps}|${st.mode}|${st.pose}`;
      if (key !== lastKey) { lastKey = key; uiRefs.syncPlayback(st, lastFps); }
    }
    rafId = requestAnimationFrame(tick);
  };
  rafId = requestAnimationFrame(tick);
}

function teardownDom() {
  cancelAnimationFrame(rafId);
  rafId = 0;
  document.getElementById('reviewPanel')?.remove();
  document.getElementById('reviewLegend')?.remove();
  document.getElementById('reviewDrawerToggle')?.remove();
  uiRefs = null;
}

/** Opens the Jelly Review Studio drawer, enters review mode, and applies URL params. */
export async function openReview() {
  const review = window.WORLD?.review;
  if (!review) {
    console.warn('window.WORLD.review is not ready yet.');
    return null;
  }
  ensureReviewStylesheet();
  teardownDom();

  const validHeadwear = review.HEADWEAR || review.HEADS || [];
  const validEyewear = review.EYEWEAR || [];
  const validFace = review.FACE || [];
  const validProps = review.PROPS || [];
  const initial = parseReviewParams(location.search, validHeadwear, validProps, validEyewear, validFace);
  const params = new URLSearchParams(location.search);
  const isReviewRoute = document.body.hasAttribute('data-review');
  const hasExplicitOutfit = ['headwear', 'eyewear', 'face', 'prop', 'head', 'preset'].some(k => params.has(k));
  if (isReviewRoute && !hasExplicitOutfit) {
    const tanya = review.PRESETS?.['tanya-test'] ?? {
      col: '#ff5a6e',
      headwear: 'sun-hat',
      eyewear: 'cat-eye',
      face: null,
      rightHand: 'champagne',
    };
    if (!params.has('col')) initial.col = tanya.col ?? '#ff5a6e';
    initial.headwear = tanya.headwear ?? null;
    initial.eyewear = tanya.eyewear ?? null;
    initial.face = tanya.face ?? null;
    initial.prop = tanya.rightHand ?? null;
    if (!params.has('scale')) initial.scalePreset = 'scope';
  } else if (params.has('preset')) {
    const preset = review.PRESETS?.[params.get('preset')];
    if (preset) {
      if (!params.has('col') && preset.col) initial.col = preset.col;
      if (!params.has('headwear') && !params.has('head')) initial.headwear = preset.headwear ?? null;
      if (!params.has('eyewear')) initial.eyewear = preset.eyewear ?? null;
      if (!params.has('face')) initial.face = preset.face ?? null;
      if (!params.has('prop') && !params.has('rightHand')) initial.prop = preset.rightHand ?? null;
    }
  }
  if (!params.has('atlas') && document.body.hasAttribute('data-lite')) {
    initial.atlasMode = 'lite';
  }
  panelVisible = initial.panel;
  review.enter(initial);
  if (initial.atlasMode !== review.getState().atlasMode) {
    await review.setAtlasMode(initial.atlasMode);
  }
  review.frameCamera(initial.scalePreset);

  const state = review.getState();
  syncBodyClasses(state);
  buildReviewDom(review);
  startSyncLoop(review);
  return state;
}

/** Exits review mode, removes drawer/legend DOM, and strips review query parameters. */
export function closeReview() {
  teardownDom();
  document.body.classList.remove('review-mode', 'review-pair', 'review-panel-hidden', 'review-mobile', 'review-drawer-collapsed');
  const review = window.WORLD?.review;
  if (review?.isActive?.()) review.exit();

  const params = new URLSearchParams(location.search);
  let changed = false;
  for (const key of REVIEW_QUERY_KEYS) {
    if (params.has(key)) {
      params.delete(key);
      changed = true;
    }
  }
  if (changed) {
    const rest = params.toString();
    history.replaceState(null, '', rest ? `${location.pathname}?${rest}` : location.pathname);
  }
}

/** Toggles review mode on or off. */
export function toggleReview() {
  const active = Boolean(window.WORLD?.review?.isActive?.() || document.getElementById('reviewPanel'));
  if (active) {
    closeReview();
    return false;
  }
  return openReview();
}
