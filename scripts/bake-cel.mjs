// Bake the shared cel jelly body and accessory layers (ART-02, ART-13; DEC-17 architecture, DEC-19 look).
// Drives game/jelly-bake-cel.html in headless Chromium over the DevTools protocol (no extra packages),
// then writes game/island/assets/jellies/cel-walking-{a,b,acc}.png and cel-manifest.js.
// Needs the dev server running (npm run dev, port 5177).
// Run: node scripts/bake-cel.mjs [query string, e.g. frames=16&ppu=128]
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

// node scripts/bake-cel.mjs            -> the shared walking body (jelly-bake-cel.html): cel-walking-*.png, cel-manifest.js
// node scripts/bake-cel.mjs acc        -> incremental accessory-only rebake (jelly-bake-cel.html?accOnly=1): cel-walking-acc.png, cel-manifest.js
// node scripts/bake-cel.mjs hit        -> the recorded hit reactions (jelly-bake-hit.html): hit-*.png, hit-manifest.js
const MODE = process.argv[2] === 'hit' ? 'hit' : process.argv[2] === 'acc' ? 'acc' : 'full';
const HIT = MODE === 'hit';
const ACC = MODE === 'acc';
const rawQS = ((MODE === 'full' ? process.argv[2] : process.argv[3]) ?? '').replace(/^\?/, '');
const QS = ACC ? ['accOnly=1', rawQS].filter(Boolean).join('&') : rawQS;
const BASE = process.env.BAKE_BASE ?? 'http://localhost:5177';
const OUT = new URL('../game/island/assets/jellies/', import.meta.url).pathname;

function chromePath() {
  const pw = join(homedir(), '.cache/ms-playwright');
  if (existsSync(pw)) for (const d of readdirSync(pw).filter(d => /^chromium-\d+$/.test(d)).sort().reverse()) {
    const p = join(pw, d, 'chrome-linux64/chrome'); if (existsSync(p)) return p;
  }
  return process.env.CHROME ?? '/usr/bin/google-chrome';
}

const port = 9300 + Math.floor(Math.random() * 500);
const chrome = spawn(chromePath(), ['--headless=new', `--remote-debugging-port=${port}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
  '--ignore-gpu-blocklist', `--user-data-dir=${mkdtempSync(join(tmpdir(), 'bake-'))}`, '--window-size=800,800', 'about:blank'], { stdio: 'ignore' });
const sleep = ms => new Promise(r => setTimeout(r, ms));
try {
  let target;
  for (let i = 0; i < 50 && !target; i++) { await sleep(200); try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(t => t.type === 'page'); } catch {} }
  const ws = new WebSocket(target.webSocketDebuggerUrl); await new Promise(r => ws.onopen = r);
  let id = 0; const wait = new Map();
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id && wait.has(m.id)) { wait.get(m.id)(m); wait.delete(m.id); } else if (m.method === 'Runtime.consoleAPICalled' || m.method === 'Runtime.exceptionThrown') console.log('[page]', JSON.stringify(m.params).slice(0, 400)); };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; wait.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable');
  // hits: the glossy soft-body recorder (canonical); `hit look=cel` keeps the old cel ragdoll recorder
const HIT_PAGE = /(^|&)look=cel(&|$)/.test(QS) ? 'jelly-bake-hit' : 'jelly-bake-hit-glossy';
await send('Page.navigate', { url: `${BASE}/game/${HIT ? HIT_PAGE : 'jelly-bake-cel'}.html${QS ? `?${QS}` : ''}` });
  const t0 = Date.now(); let manifest;
  while (!manifest) {
    await sleep(1000);
    const r = await send('Runtime.evaluate', { expression: 'window.__bake && JSON.stringify(window.__bake.manifest)', returnByValue: true });
    if (r.result?.result?.value) manifest = JSON.parse(r.result.result.value);
    if (Date.now() - t0 > 1800000) throw new Error('bake timed out');
  }
  mkdirSync(OUT, { recursive: true });
  const version = new Date().toISOString().replace(/\D/g, '').slice(0, 14);   // cache-buster for the sheet URLs
  manifest.files = ACC ? { ...(manifest.files ?? {}) } : {};
  const keys = HIT ? Object.keys((await send('Runtime.evaluate', { expression: 'Object.keys(window.__bake.png)', returnByValue: true })).result.result.value.reduce((o, k) => (o[k] = 1, o), {})) : ACC ? ['acc'] : ['a', 'b', 'acc'];
  for (const k of keys) {
    const png = (await send('Runtime.evaluate', { expression: `window.__bake.png.${k}`, returnByValue: true })).result.result.value;
    const file = HIT ? `hit-${k}.png` : `cel-${manifest.beh}-${k}.png`;
    writeFileSync(join(OUT, file), Buffer.from(png.split(',')[1], 'base64'));
    manifest.files[k] = `${file}?v=${version}`;
  }
  if (HIT) writeFileSync(join(OUT, 'hit-manifest.js'), `// Hit reactions recorded by scripts/bake-cel.mjs hit (game/${HIT_PAGE}.html). Do not edit by hand.\nwindow.JELLY_HIT = ${JSON.stringify(manifest)};\n`);
  else writeFileSync(join(OUT, 'cel-manifest.js'), `// The shared cel jelly body, baked by scripts/bake-cel.mjs from game/jelly-bake-cel.html (ART-02, ART-13). Do not edit by hand.\nwindow.JELLY_CEL = ${JSON.stringify(manifest)};\n`);
  console.log(HIT ? `baked hits: ${manifest.clips.length} clips, ${manifest.clips.reduce((a, c) => a + c.frames.length, 0)} frames, sheet ${manifest.sheet.w}x${manifest.sheet.h}, ${((Date.now() - t0) / 1000).toFixed(1)} s`
    : ACC ? `baked cel ${manifest.beh} accessories: ${manifest.unique} facings, acc ${manifest.acc.w}x${manifest.acc.h}, ${((Date.now() - t0) / 1000).toFixed(1)} s`
    : `baked ${manifest.look ?? 'cel'} ${manifest.beh}: ${manifest.bodyDirs ?? manifest.unique} facings x ${manifest.frames} frames, body ${manifest.body.w}x${manifest.body.h}, acc ${manifest.acc.w}x${manifest.acc.h}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  ws.close();
} finally { chrome.kill(); }
