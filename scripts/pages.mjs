// Publish only the canonical island. Keep the deployed /concepts/island/ URL for compatibility; source now lives in game/.
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import vm from 'node:vm';
import { resolve } from 'node:path';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist/concepts', { recursive: true });
const islandDir = 'dist/concepts/island';
// Source images and dev-only review UI are retained in git, not shipped to players.
const DEV_ONLY = new Set([
  'game/island/assets/src',
  'game/island/review.js',
  'game/island/review.css',
  'game/island/review-state.js',
].map(p => resolve(p)));
cpSync('game/island', islandDir, { recursive: true, filter: src => !DEV_ONLY.has(resolve(src)) });
// Copy review UI modules into the island directory only for the separate dist/review.html route;
// dist/index.html and dist/concepts/island/index.html stay in pure data-play mode and never load them.
for (const file of ['review.js', 'review.css', 'review-state.js']) {
  cpSync(`game/island/${file}`, `${islandDir}/${file}`);
}
cpSync('game/jelly-assets.js', 'dist/concepts/jelly-assets.js');
cpSync('game/jelly-cel.js', 'dist/concepts/jelly-cel.js');
cpSync('game/projection.js', 'dist/concepts/projection.js');
cpSync('game/jelly-burst.js', 'dist/concepts/jelly-burst.js');
cpSync('public', 'dist', { recursive: true });
mkdirSync(`${islandDir}/vendor`, { recursive: true });
cpSync('node_modules/three/build/three.module.js', `${islandDir}/vendor/three.module.js`);
cpSync('node_modules/three/LICENSE', `${islandDir}/vendor/THREE-LICENSE`);

// The original pixel sizes still drive sprite geometry and normalized atlas coordinates.
// Downsample encoded shader fields channel by channel, including those with zero alpha.
const sheets = `${islandDir}/assets/jellies`;
const liteSheets = `${sheets}/lite`;
mkdirSync(liteSheets, { recursive: true });
const manifests = { window: {} };
for (const file of ['cel-manifest.js', 'hit-manifest.js']) {
  vm.runInNewContext(readFileSync(`${sheets}/${file}`, 'utf8'), manifests, { filename: file });
}
const sizes = {};
for (const manifest of Object.values(manifests.window)) {
  for (const entry of Object.values(manifest.files)) {
    const [file] = entry.split('?');
    const { width, height, data } = PNG.sync.read(readFileSync(`${sheets}/${file}`));
    sizes[file] = [width, height];
    const image = new PNG({ width: Math.ceil(width / 2), height: Math.ceil(height / 2) });
    for (let y = 0; y < image.height; y++) {
      const sourceY = (y + .5) * height / image.height - .5;
      const y0 = Math.floor(sourceY);
      const dy = sourceY - y0;
      for (let x = 0; x < image.width; x++) {
        const sourceX = (x + .5) * width / image.width - .5;
        const x0 = Math.floor(sourceX);
        const dx = sourceX - x0;
        const a = (y0 * width + x0) * 4;
        const b = (Math.min(y0 + 1, height - 1) * width + x0) * 4;
        const next = x0 < width - 1 ? 4 : 0;
        const out = (y * image.width + x) * 4;
        for (let channel = 0; channel < 4; channel++) {
          const top = data[a + channel] * (1 - dx) + data[a + next + channel] * dx;
          const bottom = data[b + channel] * (1 - dx) + data[b + next + channel] * dx;
          image.data[out + channel] = Math.round(top * (1 - dy) + bottom * dy);
        }
      }
    }
    writeFileSync(`${liteSheets}/${file}`, PNG.sync.write(image));
  }
}
writeFileSync(`${liteSheets}/sizes.json`, JSON.stringify(sizes));

const island = readFileSync('game/island/index.html', 'utf8')
  .replace('<body>', '<body data-play>')
  .replace('id="island-status" role="status" hidden', 'id="island-status" role="status"')
  .replace(/<aside id="panel">[\s\S]*?<\/aside>\n/, '')
  .replace(/^.*<img id="ref".*\n/m, '')
  .replace('"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",\n  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"', '"./vendor/three.module.js"');

writeFileSync(`${islandDir}/index.html`, island);
writeFileSync('dist/index.html', island.replace('<head>', '<head>\n<base href="./concepts/island/">'));
writeFileSync('dist/review.html', island
  .replace('<body data-play>', '<body data-review>')
  .replace('<title>Jellyshot · Palmetto Point</title>', '<title>Jellyshot · Art Review</title>')
  .replace('<head>', '<head>\n<base href="./concepts/island/">'));
console.log('pages: canonical Palmetto Point at index.html and art review at review.html (classic game archived)');
