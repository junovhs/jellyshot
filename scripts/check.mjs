// Syntax-check the active JS sources and inline browser modules without running browser code.
import { readdirSync, readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';

const temp = mkdtempSync(join(tmpdir(), 'jellyshot-check-'));
let checked = 0;
function verify(path, source) {
  const file = source === undefined ? path : join(temp, 'inline-' + checked + '.mjs');
  if (source !== undefined) writeFileSync(file, source);
  const result = spawnSync(process.execPath, ['--check', file], { encoding: 'utf8' });
  if (result.status !== 0) throw new Error(path + ': ' + (result.stderr || result.error));
  checked++;
}
function walk(dir) {
  for (const ent of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, ent.name);
    if (ent.isDirectory()) {
      if (ent.name !== 'assets') walk(path);
    } else if (/\.(?:mjs|js)$/.test(ent.name)) verify(path);
    else if (/\.html$/.test(ent.name)) {
      const html = readFileSync(path, 'utf8');
      for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        if (/\bsrc\s*=|type\s*=\s*["']importmap["']/i.test(match[1]) || !match[2].trim()) continue;
        verify(path, match[2]);
      }
    }
  }
}
try {
  for (const dir of ['game', 'scripts', 'tests']) walk(dir);
  console.log('Syntax checked ' + checked + ' JS files and inline scripts.');
} finally { rmSync(temp, { recursive: true, force: true }); }
