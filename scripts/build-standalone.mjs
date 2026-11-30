// Builds dist/pop-demo-standalone.html: concepts/pop-demo.html as one self-contained file. Its scripts, three.js,
// the jelly body mesh, the sprite atlas and the sand are all inlined, so the page runs opened straight from disk with
// no server or network, and can be handed to another tool as a single file.
//   node scripts/build-standalone.mjs
// The source of truth stays concepts/pop-demo.html, concepts/jelly-ragdoll.js and concepts/jelly-rig.js: edit those
// and rebuild; edits to the built file are lost on the next build.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..'), C = path.join(root, 'concepts');
const srcName = process.argv[2] ?? 'pop-demo.html';
const outName = srcName.replace(/\.html$/, '-standalone.html');
let html = fs.readFileSync(path.join(C, srcName), 'utf8');

// files the page and its modules load by path at run time, served from memory by file name instead
const ASSETS = {
  'jelly-body.json': ['assets/jelly-body.json', 'application/json'],
  'jelly-body.bin': ['assets/jelly-body.bin', 'application/octet-stream'],
  'sand-light.webp': ['island/assets/sand-light.webp', 'image/webp'],
};
const table = Object.fromEntries(Object.entries(ASSETS).map(([k, [f, type]]) =>
  [k, `data:${type};base64,${fs.readFileSync(path.join(C, f)).toString('base64')}`]));
const prelude = `<script>
// standalone build: fetch() and <img> loads of the page's own files are answered from this table
window.__ASSETS = ${JSON.stringify(table)};
(() => {
  const pick = u => { const k = String(u).split(/[?#]/)[0].split('/').pop(); return window.__ASSETS[k]; };
  const f = window.fetch.bind(window); window.fetch = (u, o) => f(pick(u) ?? u, o);
  const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(v) { d.set.call(this, pick(v) ?? v); } });
})();
</script>`;

// the page's module script, bundled with jelly-ragdoll.js, jelly-rig.js and three.js
const mod = html.match(/<script type="module">([\s\S]*?)<\/script>/);
const out = await build({
  stdin: { contents: mod[1], resolveDir: C, sourcefile: srcName, loader: 'js' },
  bundle: true, format: 'esm', target: 'es2022', minify: true, write: false, logLevel: 'warning',
});
const js = out.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');

html = html
  .replace(/<script type="importmap">[\s\S]*?<\/script>\n?/, '')
  .replace(/<button id="fixedBtn"[^\n]*<\/button>\n?/, '')
  .replace('<script src="island/assets/jellies/manifest.js"></script>',
    `<script>\n${fs.readFileSync(path.join(C, 'island/assets/jellies/manifest.js'), 'utf8')}\n</script>`)
  .replace(mod[0], () => `<script type="module">\n${js}\n</script>`)
  .replace('<head>', `<head>\n<!-- built by scripts/build-standalone.mjs from concepts/pop-demo.html; do not edit -->\n${prelude}`);

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const dest = path.join(root, 'dist', outName);
fs.writeFileSync(dest, html);
console.log(`${path.relative(root, dest)}  ${(html.length / 1e6).toFixed(1)} MB`);
