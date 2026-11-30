// After Vite builds the classic game, publish Palmetto Point as the Pages landing page.
import { cpSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';

cpSync('concepts', 'dist/concepts', { recursive: true });
rmSync('dist/concepts/beach-gesture.test.js', { force: true });
const islandDir = 'dist/concepts/island';
mkdirSync(`${islandDir}/vendor`, { recursive: true });
cpSync('node_modules/three/build/three.module.js', `${islandDir}/vendor/three.module.js`);
cpSync('node_modules/three/LICENSE', `${islandDir}/vendor/THREE-LICENSE`);

const island = readFileSync('concepts/island/index.html', 'utf8')
  .replace('<body>', '<body data-play>')
  .replace('id="island-status" role="status" hidden', 'id="island-status" role="status"')
  .replace(/<aside id="panel">[\s\S]*?<\/aside>\n/, '')
  .replace(/^.*<img id="ref".*\n/m, '')
  .replace('"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",\n  "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"', '"./vendor/three.module.js"');

renameSync('dist/index.html', 'dist/classic.html');
writeFileSync(`${islandDir}/index.html`, island);
writeFileSync('dist/index.html', island.replace('<head>', '<head>\n<base href="./concepts/island/">'));
console.log('pages: Palmetto Point at index.html, original game at classic.html');
