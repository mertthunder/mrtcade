import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const ROOT = process.cwd();
const OUT_FILE = path.join(ROOT, 'server', 'public', 'achievement-symbols.js');

const banner = `/* Generated from src/ui/achievement-symbols.ts via scripts/sync-achievement-symbols.mjs */`;
const res = esbuild.buildSync({
  entryPoints: [path.join(ROOT, 'src', 'ui', 'achievement-symbols.ts')],
  bundle: true,
  minify: true,
  format: 'iife',
  globalName: 'MrtAchSymbols',
  platform: 'browser',
  target: ['es2019'],
  write: false,
});

const code =
  `${banner}\n` +
  res.outputFiles[0].text +
  `\nwindow.renderAchievementSymbol=MrtAchSymbols.renderAchievementSymbol;` +
  `window.ACHIEVEMENT_SYMBOL_IDS=MrtAchSymbols.ACHIEVEMENT_SYMBOL_IDS;` +
  `window.ACHIEVEMENT_SYMBOL_COUNT=MrtAchSymbols.ACHIEVEMENT_SYMBOL_IDS.length;\n`;

fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
fs.writeFileSync(OUT_FILE, code, 'utf8');
console.log(`Synced ${OUT_FILE} (${(code.length / 1024).toFixed(1)} KB)`);
