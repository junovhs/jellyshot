// Headless Chromium CDP performance benchmark and verification for Palmetto Point (PERF-01).
// Drives built dist/ (vite preview) across §11 Phase E crowd points (60, 150, 250) in full and ?lite modes.
// Usage:
//   node scripts/perf-bench.mjs [--url=http://localhost:5198] [--verify-review] [--shots-dir=/tmp/perf01-verify]
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawn } from 'node:child_process';

const DEFAULT_URL = 'http://localhost:5198';
const CROWD_POINTS = [60, 150, 250];
const WARMUP_FRAMES = 45;
const SAMPLE_FRAMES = 120;
const BENCH_VIEWPORT = { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false };
const MOBILE_VIEWPORT = { width: 390, height: 844, deviceScaleFactor: 2, mobile: true };
const PNG_MAGIC = Buffer.from('89504e470d0a1a0a', 'hex');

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
  let url = (process.env.PREVIEW_BASE ?? DEFAULT_URL).replace(/\/+$/, '');
  let verifyReview = false;
  let shotsDir = null;
  for (const arg of argv) {
    if (arg.startsWith('--url=')) url = arg.slice('--url='.length).replace(/\/+$/, '');
    else if (arg === '--verify-review') verifyReview = true;
    else if (arg.startsWith('--shots-dir=')) {
      const raw = arg.slice('--shots-dir='.length);
      if (!raw) throw new Error('--shots-dir requires a non-empty path');
      shotsDir = resolve(raw);
    } else throw new Error(`Unknown argument: ${arg}`);
  }
  if (!url) throw new Error('--url requires a non-empty URL');
  return { url, verifyReview, shotsDir };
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
      const { resolve: ok, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(`CDP ${msg.error.message} (${msg.error.code})`));
      else ok(msg);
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
      for (const fn of list) fn(msg.params);
    }
  };

  function send(method, params = {}) {
    const id = ++nextId;
    return new Promise((ok, reject) => {
      pending.set(id, { resolve: ok, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  function onceEvent(method, timeoutMs = 30000) {
    return new Promise((ok, reject) => {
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
        ok(params);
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

async function setViewport(cdp, metrics, hasTouch = false) {
  await cdp.send('Emulation.setDeviceMetricsOverride', metrics);
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: hasTouch });
}

async function navigateFresh(cdp, targetUrl) {
  cdp.clearErrors();
  const blankLoaded = cdp.onceEvent('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await blankLoaded;

  const pageLoaded = cdp.onceEvent('Page.loadEventFired');
  await cdp.send('Page.navigate', { url: targetUrl });
  await pageLoaded;

  await cdp.evalValue(`(() => {
    window.__perfGraphicsFailed = false;
    window.addEventListener('island-graphics-failed', () => { window.__perfGraphicsFailed = true; }, { once: true });
    return true;
  })()`);
}

async function waitFrames(cdp, count, context) {
  const res = await cdp.evalValue(`new Promise(resolve => {
    let n = 0;
    function tick() {
      if (window.__perfGraphicsFailed || document.body?.hasAttribute('data-graphics-failed')) {
        resolve({ ok: false, reason: 'island-graphics-failed during animation frames' });
        return;
      }
      if (++n >= ${count}) {
        resolve({ ok: true, frames: n });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
  })`, true);
  if (!res?.ok) throw new Error(`${context}: ${res?.reason ?? 'frame wait failed'}`);
  cdp.assertNoErrors(context);
}

async function saveShot(cdp, outPath) {
  const shotRes = await cdp.send('Page.captureScreenshot', { format: 'png' });
  const png = Buffer.from(shotRes.result.data, 'base64');
  if (!png.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error(`Captured screenshot ${outPath} is not a valid PNG`);
  }
  writeFileSync(outPath, png);
  return png.length;
}

async function waitForWorldPerf(cdp, expectedAtlas, context) {
  const deadline = Date.now() + 30000;
  while (Date.now() < deadline) {
    cdp.assertNoErrors(context);
    const status = await cdp.evalValue(`(() => {
      const failed = Boolean(window.__perfGraphicsFailed || document.body?.hasAttribute('data-graphics-failed'));
      const failText = document.getElementById('island-status')?.textContent?.trim() ?? '';
      const hasPerf = Boolean(window.WORLD?.perf?.getSnapshot);
      const statusHidden = document.getElementById('island-status')?.hidden ?? false;
      const snap = hasPerf ? window.WORLD.perf.getSnapshot() : null;
      const perfEl = document.getElementById('perfOverlay');
      const perfElVisible = Boolean(perfEl && !perfEl.hidden && getComputedStyle(perfEl).display !== 'none');
      return {
        failed,
        failText,
        hasPerf,
        statusHidden,
        snap,
        perfElVisible,
        hasPlay: document.body?.hasAttribute('data-play') ?? false,
      };
    })()`);

    if (status.failed) {
      throw new Error(`${context}: island-graphics-failed triggered: ${status.failText}`);
    }
    if (status.hasPerf && status.statusHidden && status.snap?.startupMs > 0) {
      if (status.snap.atlasMode !== expectedAtlas) {
        throw new Error(`${context}: expected atlasMode=${expectedAtlas}, got ${status.snap.atlasMode}`);
      }
      if (!status.perfElVisible) {
        throw new Error(`${context}: #perfOverlay is not visible`);
      }
      return status;
    }
    await sleep(100);
  }
  throw new Error(`${context}: timed out waiting for window.WORLD.perf`);
}

async function runModeBenchmark(cdp, baseUrl, modeCfg, shotsDir) {
  const targetUrl = `${baseUrl}${modeCfg.path}`;
  await setViewport(cdp, BENCH_VIEWPORT, false);
  await navigateFresh(cdp, targetUrl);
  const boot = await waitForWorldPerf(cdp, modeCfg.atlas, `${modeCfg.label} boot`);

  if (modeCfg.label === 'full' && shotsDir) {
    await waitFrames(cdp, 15, `${modeCfg.label} play-perf shot`);
    const bytes = await saveShot(cdp, join(shotsDir, 'play-perf.png'));
    console.error(`saved ${join(shotsDir, 'play-perf.png')} (${bytes} bytes, data-play=${boot.hasPlay})`);
  }

  const rows = [];
  for (const crowd of CROWD_POINTS) {
    const label = `${modeCfg.label} crowd=${crowd}`;
    const setRes = await cdp.evalValue(`(() => {
      const actual = window.WORLD.perf.setCrowd(${crowd});
      window.WORLD.perf.reset();
      return actual;
    })()`);
    if (setRes !== crowd) {
      throw new Error(`${label}: setCrowd(${crowd}) returned ${setRes}`);
    }

    await waitFrames(cdp, WARMUP_FRAMES, `${label} warmup`);
    await cdp.evalValue('window.WORLD.perf.reset()');
    await waitFrames(cdp, SAMPLE_FRAMES, `${label} sample`);

    const snap = await cdp.evalValue('window.WORLD.perf.getSnapshot()');
    cdp.assertNoErrors(`${label} snapshot`);
    if (snap.crowdN !== crowd) {
      throw new Error(`${label}: expected crowdN=${crowd}, got ${snap.crowdN}`);
    }
    if (snap.samples < 60) {
      throw new Error(`${label}: expected >= 60 samples, got ${snap.samples}`);
    }

    rows.push({
      mode: modeCfg.label,
      crowd,
      totalJellies: crowd + 1,
      medianMs: snap.medianMs,
      p95Ms: snap.p95Ms,
      worstMs: snap.worstMs,
      fps: snap.fps,
      drawCalls: snap.drawCalls,
      activeWalkers: snap.activeWalkers,
      dpr: snap.dpr,
      quality: snap.quality,
      gpuTexMiB: snap.gpuTexMiB,
      atlasTexMiB: snap.atlasTexMiB,
      baseMiB: snap.baseMiB,
      startupMs: boot.snap.startupMs,
      stutterCount: snap.stutterCount,
      samples: snap.samples,
      canvas: `${snap.canvasW}x${snap.canvasH}`,
    });
  }
  return rows;
}

async function verifyMobileReview(cdp, baseUrl, shotsDir) {
  await setViewport(cdp, MOBILE_VIEWPORT, true);
  const reviewUrl = `${baseUrl}/review.html`;
  await navigateFresh(cdp, reviewUrl);

  const deadline = Date.now() + 30000;
  let state;
  while (Date.now() < deadline) {
    cdp.assertNoErrors('mobile review.html');
    state = await cdp.evalValue(`(() => {
      const failed = Boolean(window.__perfGraphicsFailed || document.body?.hasAttribute('data-graphics-failed'));
      const failText = document.getElementById('island-status')?.textContent?.trim() ?? '';
      const hasReviewAttr = document.body?.hasAttribute('data-review') ?? false;
      const reviewActive = Boolean(window.WORLD?.review?.isActive?.());
      const rp = document.getElementById('reviewPanel');
      const rpRect = rp ? rp.getBoundingClientRect() : null;
      const rpVisible = Boolean(rp && getComputedStyle(rp).display !== 'none' && rpRect.width > 0 && rpRect.height > 0);
      const statusHidden = document.getElementById('island-status')?.hidden ?? false;
      return {
        failed,
        failText,
        hasReviewAttr,
        reviewActive,
        rpVisible,
        statusHidden,
        iw: window.innerWidth,
        ih: window.innerHeight,
      };
    })()`);
    if (state.failed) throw new Error(`mobile review.html failed: ${state.failText}`);
    if (state.hasReviewAttr && state.reviewActive && state.rpVisible && state.statusHidden) break;
    await sleep(100);
  }

  await waitFrames(cdp, 12, 'mobile review settle');
  cdp.assertNoErrors('mobile review settle');

  if (!state?.hasReviewAttr || !state.reviewActive || !state.rpVisible) {
    throw new Error(`mobile review verification failed: ${JSON.stringify(state)}`);
  }

  let shotBytes = null;
  if (shotsDir) {
    shotBytes = await saveShot(cdp, join(shotsDir, 'mobile-review.png'));
  }
  return { ...state, shotBytes };
}

function formatMarkdownTable(rows) {
  const header = '| Mode | Crowd (+Rosa) | FPS | Median (ms) | p95 (ms) | Worst (ms) | Stutters | Draws | Active Walkers | DPR | Quality | Atlas MiB | GPU Tex MiB | Boot (ms) |';
  const sep = '| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |';
  const lines = rows.map(r =>
    `| ${r.mode} | ${r.crowd} (${r.totalJellies}) | ${r.fps} | ${r.medianMs.toFixed(2)} | ${r.p95Ms.toFixed(2)} | ${r.worstMs.toFixed(2)} | ${r.stutterCount} | ${r.drawCalls} | ${r.activeWalkers} | ${r.dpr.toFixed(2)} | ${Math.round(r.quality * 100)}% | ${r.atlasTexMiB.toFixed(2)} | ${r.gpuTexMiB.toFixed(2)} | ${r.startupMs.toFixed(1)} |`
  );
  return [header, sep, ...lines].join('\n');
}

async function main() {
  const { url, verifyReview, shotsDir } = parseCli(process.argv.slice(2));
  if (shotsDir) mkdirSync(shotsDir, { recursive: true });

  const port = 9300 + Math.floor(Math.random() * 500);
  const userDataDir = mkdtempSync(join(tmpdir(), 'perf-bench-'));
  const chrome = spawn(
    chromePath(),
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--ignore-gpu-blocklist',
      `--user-data-dir=${userDataDir}`,
      `--window-size=${BENCH_VIEWPORT.width},${BENCH_VIEWPORT.height}`,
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
    await new Promise((ok, reject) => {
      ws.onopen = ok;
      ws.onerror = () => reject(new Error('Failed to open CDP WebSocket'));
    });

    const cdp = createCdpClient(ws);
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Log.enable');

    const modes = [
      { label: 'full', path: '/index.html?perf', atlas: 'full' },
      { label: 'lite', path: '/index.html?perf&lite', atlas: 'lite' },
    ];

    const results = [];
    for (const modeCfg of modes) {
      results.push(...await runModeBenchmark(cdp, url, modeCfg, shotsDir));
    }

    let reviewVerification = null;
    if (verifyReview) {
      reviewVerification = await verifyMobileReview(cdp, url, shotsDir);
    }

    const summary = {
      url,
      renderer: 'headless-chromium-swiftshader',
      viewport: `${BENCH_VIEWPORT.width}x${BENCH_VIEWPORT.height}`,
      warmupFrames: WARMUP_FRAMES,
      sampleFrames: SAMPLE_FRAMES,
      results,
      reviewVerification,
    };

    console.log('## Headless SwiftShader Benchmark Summary\n');
    console.log(formatMarkdownTable(results));
    console.log('\n## JSON\n');
    console.log(JSON.stringify(summary, null, 2));
  } finally {
    try { ws?.close(); } catch {}
    if (chrome.exitCode === null) {
      const exited = new Promise(ok => chrome.once('exit', ok));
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
