// Capture art-review baseline screenshots and run CDP smoke checks (ART-14, ART-15).
// Drives game/island/index.html in headless Chromium over CDP (zero extra npm packages).
// Usage:
//   BASELINE_BASE=http://localhost:5188 node scripts/capture-baseline.mjs [--out=<dir>]
//   BASELINE_BASE=http://localhost:5188 node scripts/capture-baseline.mjs --smoke
//   node scripts/capture-baseline.mjs --prod-url=http://localhost:5189
import { execSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { CAMERA_PITCH } from '../game/projection.js';

const BASE = (process.env.BASELINE_BASE ?? 'http://localhost:5177').replace(/\/+$/, '');
const ROOT = new URL('..', import.meta.url).pathname;
const DEFAULT_OUT_DIR = join(ROOT, 'docs/baselines/current');
const VIEWPORT = [1280, 800];
const PNG_MAGIC = Buffer.from('89504e470d0a1a0a', 'hex');

const BASELINE_SHOTS = [
  {
    file: '01-pair-front-neutral.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0',
    description: 'Bare vs dressed (sun-hat + drink-green) pair at facing #0 (0.0°), idle pose, neutral-light closeup',
  },
  {
    file: '02-pair-34-neutral.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=4&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0',
    description: 'Bare vs dressed pair at 3/4 facing #4 (45.0°), idle pose, neutral-light closeup',
  },
  {
    file: '03-pair-side-neutral.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=8&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0',
    description: 'Bare vs dressed pair at side facing #8 (90.0°), idle pose, neutral-light closeup',
  },
  {
    file: '04-pair-rear-neutral.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=16&pose=idle&paused=1&jiggle=0&backdrop=neutral-light&scale=closeup&panel=0',
    description: 'Bare vs dressed pair at rear facing #16 (180.0°), idle pose, neutral-light closeup',
  },
  {
    file: '05-pair-plaza-gameplay.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=gameplay&atlas=full&panel=0',
    description: 'Bare vs dressed pair on island plaza at 1x gameplay zoom, full atlas',
  },
  {
    file: '06-pair-plaza-maxscope-full.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=max-scope&atlas=full&panel=0',
    description: 'Bare vs dressed pair on island plaza at max-scope zoom, full atlas',
  },
  {
    file: '07-pair-plaza-maxscope-lite.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=max-scope&atlas=lite&panel=0',
    description: 'Bare vs dressed pair on island plaza at max-scope zoom, lite (half-res) atlas',
  },
  {
    file: '08-island-crowd-survey.png',
    query: '?review=1&mode=crowd&crowd=60&backdrop=island-plaza&scale=survey&panel=0',
    description: 'Full island survey with 60-jelly crowd on island plaza',
  },
  {
    file: '09-island-crowd-maxscope.png',
    query: '?review=1&mode=crowd&crowd=60&backdrop=island-plaza&scale=max-scope&panel=0',
    description: 'Island plaza max-scope zoom with 60-jelly crowd',
  },
  {
    file: '10-review-ui-open.png',
    query: '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=scope&panel=1',
    description: 'Art Review UI drawer open on island plaza at scope zoom',
  },
];

const sleep = ms => new Promise(r => setTimeout(r, ms));

function chromePath() {
  const pw = join(homedir(), '.cache/ms-playwright');
  if (existsSync(pw)) {
    for (const d of readdirSync(pw).filter(dir => /^chromium-\d+$/.test(dir)).sort().reverse()) {
      const p = join(pw, d, 'chrome-linux64/chrome');
      if (existsSync(p)) return p;
    }
  }
  return process.env.CHROME ?? '/usr/bin/google-chrome';
}

function parseCli(argv) {
  let smoke = false;
  let prodUrl = process.env.PREVIEW_BASE ? process.env.PREVIEW_BASE.replace(/\/+$/, '') : null;
  let outDir = DEFAULT_OUT_DIR;
  for (const arg of argv) {
    if (arg === '--smoke') smoke = true;
    else if (arg.startsWith('--prod-url=')) prodUrl = arg.slice('--prod-url='.length).replace(/\/+$/, '');
    else if (arg.startsWith('--out=')) {
      const rawDir = arg.slice('--out='.length);
      if (!rawDir) throw new Error('--out requires a non-empty directory');
      outDir = resolve(ROOT, rawDir);
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  return { smoke, prodUrl, outDir };
}

function formatRemoteException(details) {
  const text = details?.exception?.description ?? details?.text ?? 'Uncaught page exception';
  return `exceptionThrown: ${text}`;
}

function createCdpClient(ws) {
  let nextId = 0;
  const pending = new Map();
  const eventWaiters = new Map();
  const errors = [];

  ws.onmessage = event => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${msg.error.message} (${msg.error.code})`));
      else resolve(msg);
      return;
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
      const args = (msg.params.args ?? []).map(a => a.description ?? a.value ?? a.type).join(' ');
      errors.push(`console.error: ${args}`);
    } else if (msg.method === 'Runtime.exceptionThrown') {
      errors.push(formatRemoteException(msg.params?.exceptionDetails));
    } else if (msg.method === 'Log.entryAdded') {
      const entry = msg.params?.entry;
      const isFavicon404 = entry?.url?.endsWith('/favicon.ico') && /404/.test(entry?.text ?? '');
      if (entry?.level === 'error' && !isFavicon404) {
        errors.push(`log.error (${entry.source}): ${entry.text}${entry.url ? ` [${entry.url}]` : ''}`);
      }
    }
    if (msg.method && eventWaiters.has(msg.method)) {
      const list = eventWaiters.get(msg.method);
      eventWaiters.delete(msg.method);
      for (const resolve of list) resolve(msg.params);
    }
  };

  function send(method, params = {}) {
    const id = ++nextId;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  function onceEvent(method, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      const list = eventWaiters.get(method) ?? [];
      const timer = setTimeout(() => {
        const cur = eventWaiters.get(method);
        if (cur) {
          const idx = cur.indexOf(onEvent);
          if (idx >= 0) cur.splice(idx, 1);
        }
        reject(new Error(`Timed out waiting for CDP event ${method}`));
      }, timeoutMs);
      function onEvent(params) {
        clearTimeout(timer);
        resolve(params);
      }
      list.push(onEvent);
      eventWaiters.set(method, list);
    });
  }

  async function evalValue(expression, awaitPromise = false) {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise,
    });
    if (res.result?.exceptionDetails) {
      throw new Error(formatRemoteException(res.result.exceptionDetails));
    }
    return res.result?.result?.value;
  }

  function assertNoErrors(context) {
    if (errors.length > 0) {
      throw new Error(`${context}: page errors detected:\n  - ${errors.join('\n  - ')}`);
    }
  }

  function clearErrors() {
    errors.length = 0;
  }

  return { send, onceEvent, evalValue, assertNoErrors, clearErrors };
}

async function navigateFresh(cdp, url) {
  cdp.clearErrors();
  const blankLoaded = cdp.onceEvent('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await blankLoaded;

  const pageLoaded = cdp.onceEvent('Page.loadEventFired');
  await cdp.send('Page.navigate', { url });
  await pageLoaded;

  await cdp.evalValue(`(() => {
    window.__art14GraphicsFailed = false;
    window.addEventListener('island-graphics-failed', () => { window.__art14GraphicsFailed = true; }, { once: true });
    return true;
  })()`);
}

async function waitForReviewReady(cdp, query) {
  const params = new URLSearchParams(query.replace(/^\?/, ''));
  const expectedAtlas = params.get('atlas') === 'lite' ? 'lite' : 'full';
  const expectedMode = params.get('mode') === 'crowd' ? 'crowd' : 'pair';
  const expectedPanel = params.get('panel') !== '0';
  const expectedCrowd = Number(params.get('crowd') ?? 60);

  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    cdp.assertNoErrors(query);
    const status = await cdp.evalValue(`(() => {
      const failed = Boolean(window.__art14GraphicsFailed || document.body?.hasAttribute('data-graphics-failed'));
      const failText = document.getElementById('island-status')?.textContent?.trim() ?? '';
      const review = window.WORLD?.review;
      const active = Boolean(review?.isActive?.());
      const state = active ? review.getState() : null;
      const stats = active ? review.getStats() : null;
      const hasPanel = Boolean(document.getElementById('reviewPanel'));
      return { failed, failText, active, state, stats, hasPanel, iw: window.innerWidth, ih: window.innerHeight };
    })()`);

    if (status.failed) {
      throw new Error(`island-graphics-failed triggered on ${query}: ${status.failText}`);
    }
    if (
      status.active &&
      status.state?.atlasMode === expectedAtlas &&
      status.stats?.atlasMode === expectedAtlas &&
      (!expectedPanel || status.hasPanel)
    ) {
      if (status.iw !== VIEWPORT[0] || status.ih !== VIEWPORT[1]) {
        throw new Error(`Unexpected viewport ${status.iw}x${status.ih}, expected ${VIEWPORT[0]}x${VIEWPORT[1]}`);
      }
      break;
    }
    await sleep(100);
  }

  const ready = await cdp.evalValue(`new Promise(resolve => {
    const mode = ${JSON.stringify(expectedMode)};
    const minCrowd = ${JSON.stringify(expectedCrowd)};
    const minFrames = mode === 'crowd' ? 24 : 6;
    const maxFrames = mode === 'crowd' ? 120 : 12;
    let frames = 0;
    function tick() {
      frames++;
      if (window.__art14GraphicsFailed || document.body?.hasAttribute('data-graphics-failed')) {
        resolve({ ok: false, reason: 'island-graphics-failed during rAF settle' });
        return;
      }
      if (frames >= minFrames) {
        if (mode !== 'crowd') {
          resolve({ ok: true, frames });
          return;
        }
        const jellies = window.WORLD?.jellies ?? [];
        const pendingFade = jellies.some(j => j.state === 'walk' && !j.inBush && !j.sinking && j.alpha < 0.999);
        if ((jellies.length >= minCrowd && !pendingFade) || frames >= maxFrames) {
          resolve({ ok: true, frames, pendingFade, count: jellies.length });
          return;
        }
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })`, true);

  if (!ready?.ok) throw new Error(`${query}: ${ready?.reason ?? 'failed waiting for rAF settle'}`);
  cdp.assertNoErrors(query);
}

async function captureBaseline(cdp, outDir) {
  mkdirSync(outDir, { recursive: true });
  let manifestSnapshot = null;

  for (const shot of BASELINE_SHOTS) {
    const url = `${BASE}/game/island/index.html${shot.query}`;
    await navigateFresh(cdp, url);
    await waitForReviewReady(cdp, shot.query);

    if (!manifestSnapshot) {
      const cfg = await cdp.evalValue('window.WORLD.review.exportConfig()');
      manifestSnapshot = cfg.manifest;
    }

    const shotRes = await cdp.send('Page.captureScreenshot', { format: 'png' });
    const png = Buffer.from(shotRes.result.data, 'base64');
    if (!png.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new Error(`Captured screenshot for ${shot.file} is not a valid PNG`);
    }
    writeFileSync(join(outDir, shot.file), png);
    console.log(`captured ${shot.file} (${png.length} bytes)`);
  }

  const sourceCommit = execSync('git rev-parse HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
  const baselineJson = {
    name: basename(outDir),
    sourceCommit,
    capturedAt: new Date().toISOString(),
    pitch: manifestSnapshot.pitch,
    pitchDeg: manifestSnapshot.pitchDeg,
    dirs: manifestSnapshot.dirs,
    frames: manifestSnapshot.frames,
    ppu: manifestSnapshot.ppu,
    accScale: manifestSnapshot.accScale,
    jellyPx: manifestSnapshot.jellyPx,
    body: manifestSnapshot.body,
    acc: manifestSnapshot.acc,
    viewport: VIEWPORT,
    captures: BASELINE_SHOTS.map(({ file, query, description }) => ({ file, query, description })),
  };
  writeFileSync(join(outDir, 'baseline.json'), `${JSON.stringify(baselineJson, null, 2)}\n`);
  console.log(`wrote ${join(outDir, 'baseline.json')} (commit ${sourceCommit.slice(0, 8)}, pitch ${baselineJson.pitch} / ${baselineJson.pitchDeg}°)`);
}

async function runReviewSmoke(cdp) {
  const query = '?review=1&head=sun-hat&prop=drink-green&facing=0&pose=idle&paused=1&jiggle=0&backdrop=island-plaza&scale=scope&panel=1';
  await navigateFresh(cdp, `${BASE}/game/island/index.html${query}`);
  await waitForReviewReady(cdp, query);

  const expectedPitchDeg = CAMERA_PITCH * 180 / Math.PI;
  const cfg = await cdp.evalValue('window.WORLD.review.exportConfig()');
  if (!cfg?.manifest || !Number.isFinite(cfg.manifest.pitch) || Math.abs(cfg.manifest.pitch - CAMERA_PITCH) > 0.002) {
    throw new Error(`exportConfig() manifest.pitch unexpected: ${JSON.stringify(cfg?.manifest)}`);
  }
  if (!Number.isFinite(cfg.manifest.pitchDeg) || Math.abs(cfg.manifest.pitchDeg - expectedPitchDeg) > 0.2) {
    throw new Error(`exportConfig() manifest.pitchDeg unexpected: ${cfg?.manifest?.pitchDeg}`);
  }

  const before = await cdp.evalValue(`(() => ({
    head: window.WORLD.jellies[1]?.head ?? null,
    prop: window.WORLD.jellies[1]?.prop ?? null,
    debrisCount: window.WORLD.review.getStats().debrisCount,
  }))()`);
  if (before.head !== 'sun-hat' || before.prop !== 'drink-green' || before.debrisCount !== 0) {
    throw new Error(`Unexpected initial dressed state before detachTest: ${JSON.stringify(before)}`);
  }

  await cdp.evalValue('window.WORLD.review.detachTest()');
  const detached = await cdp.evalValue(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve({
    head: window.WORLD.jellies[1]?.head ?? null,
    prop: window.WORLD.jellies[1]?.prop ?? null,
    debrisCount: window.WORLD.review.getStats().debrisCount,
  }))))`, true);
  if (detached.debrisCount < 1 || detached.head !== null || detached.prop !== null) {
    throw new Error(`detachTest() did not detach outfit cleanly: ${JSON.stringify(detached)}`);
  }

  await cdp.evalValue('window.WORLD.review.resetOutfit()');
  const restored = await cdp.evalValue(`new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve({
    head: window.WORLD.jellies[1]?.head ?? null,
    prop: window.WORLD.jellies[1]?.prop ?? null,
    debrisCount: window.WORLD.review.getStats().debrisCount,
  }))))`, true);
  if (restored.debrisCount !== 0 || restored.head !== 'sun-hat' || restored.prop !== 'drink-green') {
    throw new Error(`resetOutfit() did not restore outfit cleanly: ${JSON.stringify(restored)}`);
  }
  cdp.assertNoErrors('review smoke');
  console.log(`smoke[review]: OK (pitch=${cfg.manifest.pitch} / ${cfg.manifest.pitchDeg}°, detach=${detached.debrisCount} debris, resetOutfit restored)`);
}

async function runProdSmoke(cdp, prodUrl) {
  await navigateFresh(cdp, `${prodUrl}/index.html`);
  const deadline = Date.now() + 30000;
  let state;
  while (Date.now() < deadline) {
    cdp.assertNoErrors('prod index.html');
    state = await cdp.evalValue(`(() => ({
      failed: Boolean(window.__art14GraphicsFailed || document.body?.hasAttribute('data-graphics-failed')),
      hasPlay: document.body?.hasAttribute('data-play') ?? false,
      hasReviewPanel: document.getElementById('reviewPanel') !== null,
      hasPanel: document.getElementById('panel') !== null,
      hasWorld: Boolean(window.WORLD),
      statusHidden: document.getElementById('island-status')?.hidden ?? false,
    }))()`);
    if (state.failed) throw new Error('Production page triggered island-graphics-failed');
    if (state.hasWorld && state.statusHidden) break;
    await sleep(100);
  }
  await cdp.evalValue('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))))', true);
  cdp.assertNoErrors('prod index.html after rAF');

  if (!state?.hasWorld || !state.hasPlay || state.hasReviewPanel || state.hasPanel) {
    throw new Error(`Production smoke check failed: ${JSON.stringify(state)}`);
  }
  console.log('smoke[prod]: OK (data-play=true, #reviewPanel/#panel absent, 0 console/WebGL errors)');
}

async function main() {
  const { smoke, prodUrl, outDir } = parseCli(process.argv.slice(2));
  const port = 9300 + Math.floor(Math.random() * 500);
  const userDataDir = mkdtempSync(join(tmpdir(), 'baseline-'));
  const chrome = spawn(
    chromePath(),
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      `--user-data-dir=${userDataDir}`,
      `--window-size=${VIEWPORT[0]},${VIEWPORT[1]}`,
      'about:blank',
    ],
    { stdio: 'ignore' }
  );

  let ws;
  try {
    let target;
    for (let i = 0; i < 50 && !target; i++) {
      await sleep(200);
      try {
        const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
        target = list.find(t => t.type === 'page');
      } catch {}
    }
    if (!target) throw new Error('Timed out waiting for headless Chromium CDP target');

    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.onopen = resolve;
      ws.onerror = () => reject(new Error('Failed to open CDP WebSocket'));
    });

    const cdp = createCdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: VIEWPORT[0],
      height: VIEWPORT[1],
      deviceScaleFactor: 1,
      mobile: false,
    });

    if (!smoke && !prodUrl) {
      await captureBaseline(cdp, outDir);
    } else {
      if (smoke) await runReviewSmoke(cdp);
      if (prodUrl) await runProdSmoke(cdp, prodUrl);
    }
  } finally {
    try { ws?.close(); } catch {}
    if (chrome.exitCode === null) {
      const exited = new Promise(resolve => chrome.once('exit', resolve));
      chrome.kill();
      await Promise.race([exited, sleep(2000)]);
      if (chrome.exitCode === null) {
        chrome.kill('SIGKILL');
        await Promise.race([exited, sleep(1000)]);
      }
    }
    try { rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

await main();
