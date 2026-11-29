// Bake workshop jellies into sprite atlases (ART-02 first slice, DEC-15).
// Drives concepts/jelly-bake.html in headless Chromium over the DevTools protocol (no extra packages),
// then writes concepts/island/assets/jellies/<name>-<beh>.webp and manifest.js.
// Needs the dev server running (npm run dev, port 5177).
// Run: node scripts/bake-jellies.mjs [Rosa] [walking]
import { spawn } from 'node:child_process';
import { writeFileSync, readFileSync, mkdirSync, existsSync, readdirSync, mkdtempSync } from 'node:fs';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

const NAME = process.argv[2] ?? 'Rosa', BEH = process.argv[3] ?? 'walking';
const BASE = process.env.BAKE_BASE ?? 'http://localhost:5177';
const OUT = new URL('../concepts/island/assets/jellies/', import.meta.url).pathname;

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
  await send('Page.navigate', { url: `${BASE}/concepts/jelly-bake.html?name=${encodeURIComponent(NAME)}&beh=${BEH}` });
  const t0 = Date.now(); let manifest;
  while (!manifest) {
    await sleep(1000);
    const r = await send('Runtime.evaluate', { expression: 'window.__bake && JSON.stringify(window.__bake.manifest)', returnByValue: true });
    if (r.result?.result?.value) manifest = JSON.parse(r.result.result.value);
    if (Date.now() - t0 > 1800000) throw new Error('bake timed out');
  }
  const png = (await send('Runtime.evaluate', { expression: 'window.__bake.atlas()', returnByValue: true })).result.result.value;
  mkdirSync(OUT, { recursive: true });
  const file = `${NAME.toLowerCase().replace(/\W+/g, '-')}-${BEH}`;
  writeFileSync(join(OUT, `${file}.webp`), Buffer.from(png.split(',')[1], 'base64'));
  manifest.file = `${file}.webp`;
  manifest.version = new Date().toISOString().replace(/\D/g, '').slice(0, 14);   // cache-buster for the atlas URL
  // manifest.js keeps every baked jelly; re-baking one replaces its entry
  const mf = join(OUT, 'manifest.js'); let all = {};
  if (existsSync(mf)) all = JSON.parse(readFileSync(mf, 'utf8').replace(/^[^{]*/, '').replace(/;\s*$/, ''));
  all[file] = manifest;
  writeFileSync(mf, `// Jellies baked from the workshop rig by scripts/bake-jellies.mjs (ART-02, DEC-15). Do not edit by hand.\nwindow.JELLY_SPRITES = ${JSON.stringify(all, null, 1)};\n`);
  console.log(`baked ${file}: ${manifest.dirs}×${manifest.frames}, cell ${manifest.cell.w}×${manifest.cell.h}, ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  ws.close();
} finally { chrome.kill(); }
