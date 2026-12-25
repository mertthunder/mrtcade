/**
 * Automated UI i18n completeness + zero-emoji verification script for mrtcade.
 * Checks all 9 languages (tr, en, de, es, fr, ru, zh, ko, ja) across:
 *   1. index.html + src/** (src/i18n.ts, src/i18n-extended.ts, src/i18n-v34.ts)
 *   2. Big Picture dictionaries (src/bp-i18n.ts, src/bp-i18n-extra.ts)
 *   3. Website (server/public/index.html)
 *   4. Zero OS emojis across all client UI & i18n files.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LANGS = ['tr', 'en', 'de', 'es', 'fr', 'ru', 'zh', 'ko', 'ja'];

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const i18nTs = fs.readFileSync(path.join(ROOT, 'src/i18n.ts'), 'utf8');
const i18nExtTs = fs.readFileSync(path.join(ROOT, 'src/i18n-extended.ts'), 'utf8');
const i18nV34Ts = fs.readFileSync(path.join(ROOT, 'src/i18n-v34.ts'), 'utf8');

function walkTs(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkTs(full));
    else if (entry.name.endsWith('.ts') && !/i18n.*\.ts$/.test(entry.name)) out.push(full);
  }
  return out;
}

// Extract all referenced i18n keys from index.html & all src/**/*.ts
const usedKeys = new Set();
for (const m of html.matchAll(/data-i18n(?:|-ph|-title)="([^"]+)"/g)) usedKeys.add(m[1]);
for (const f of walkTs(path.join(ROOT, 'src'))) {
  const src = fs.readFileSync(f, 'utf8');
  for (const m of src.matchAll(/\btr\([^,]+,\s*'([a-zA-Z0-9_]+)'\)/g)) usedKeys.add(m[1]);
}

function extractLangKeys(source, lang) {
  const keys = new Set();
  const re = new RegExp(`(?:^|\\n)\\s*${lang}:\\s*\\{([\\s\\S]*?)(?=\\n\\s*(?:${LANGS.join('|')}):\\s*\\{|\\n\\};)`, 'g');
  for (const m of source.matchAll(re)) {
    const body = m[1];
    for (const km of body.matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)) {
      keys.add(km[1]);
    }
  }
  return keys;
}

const langMaps = {};
for (const l of LANGS) {
  const s1 = extractLangKeys(i18nTs, l);
  const s2 = extractLangKeys(i18nExtTs, l);
  const s3 = extractLangKeys(i18nV34Ts, l);
  langMaps[l] = new Set([...s1, ...s2, ...s3]);
}

let hasErrors = false;
console.log(`=== App i18n (referenced keys: ${usedKeys.size}) ===`);
for (const l of LANGS) {
  const missing = [...usedKeys].filter((k) => !langMaps[l].has(k));
  if (missing.length > 0) {
    hasErrors = true;
    console.log(`  [${l}] MISSING ${missing.length}: ${missing.join(', ')}`);
  } else {
    console.log(`  [${l}] OK (${langMaps[l].size} keys, 0 missing)`);
  }
}

// Check src/bp-i18n.ts parity
const bpI18n = fs.readFileSync(path.join(ROOT, 'src/bp-i18n.ts'), 'utf8');
const bpSets = Object.fromEntries(LANGS.map((l) => [l, extractLangKeys(bpI18n, l)]));
const bpUnion = new Set(LANGS.flatMap((l) => [...bpSets[l]]));
console.log(`=== Big Picture bp-i18n.ts (keys: ${bpUnion.size}) ===`);
for (const l of LANGS) {
  const miss = [...bpUnion].filter((k) => !bpSets[l].has(k));
  if (miss.length > 0) {
    hasErrors = true;
    console.log(`  [${l}] MISSING ${miss.length}: ${miss.join(', ')}`);
  } else {
    console.log(`  [${l}] OK (${bpSets[l].size} keys, 0 missing)`);
  }
}

// Check src/bp-i18n-extra.ts parity
const bpExtra = fs.readFileSync(path.join(ROOT, 'src/bp-i18n-extra.ts'), 'utf8');
const bpExSets = {};
for (const L of LANGS.map((x) => x.toUpperCase())) {
  const re = new RegExp(`const\\s+${L}:\\s*BpExtraStrings\\s*=\\s*\\{([\\s\\S]*?)\\n\\};`);
  const m = bpExtra.match(re);
  const s = new Set();
  if (m) for (const km of m[1].matchAll(/^\s*([a-zA-Z0-9_]+)\s*:/gm)) s.add(km[1]);
  bpExSets[L.toLowerCase()] = s;
}
const bpExUnion = new Set(LANGS.flatMap((l) => [...bpExSets[l]]));
console.log(`=== Big Picture bp-i18n-extra.ts (keys: ${bpExUnion.size}) ===`);
for (const l of LANGS) {
  const miss = [...bpExUnion].filter((k) => !bpExSets[l].has(k));
  if (miss.length > 0) {
    hasErrors = true;
    console.log(`  [${l}] MISSING ${miss.length}: ${miss.join(', ')}`);
  } else {
    console.log(`  [${l}] OK (${bpExSets[l].size} keys, 0 missing)`);
  }
}

// Check server/public/index.html parity
const webPath = path.join(ROOT, 'server/public/index.html');
if (fs.existsSync(webPath)) {
  const web = fs.readFileSync(webPath, 'utf8');
  const webUsed = new Set();
  for (const m of web.matchAll(/data-i18n(?:|-ph)="([^"]+)"/g)) webUsed.add(m[1]);
  const i18nBlock = web.match(/const\s+I18N\s*=\s*\{([\s\S]*?)\n\s*\};\s*\n\s*const\s+state/);
  const webBody = i18nBlock ? i18nBlock[1] : '';
  console.log(`=== Website server/public/index.html (referenced keys: ${webUsed.size}) ===`);
  for (const l of LANGS) {
    const re = new RegExp(`\\n\\s{6}${l}:\\s*\\{([\\s\\S]*?)(?=\\n\\s{6}(?:${LANGS.join('|')}):\\s*\\{|\\n\\s{4}\\};|$)`);
    const m = ('\n' + webBody).match(re);
    const keys = new Set();
    if (m) {
      for (const km of m[1].matchAll(/([a-zA-Z0-9_]+)\s*:\s*'/g)) keys.add(km[1]);
    }
    const miss = [...webUsed].filter((k) => !keys.has(k));
    if (miss.length > 0) {
      hasErrors = true;
      console.log(`  [${l}] MISSING ${miss.length}: ${miss.join(', ')}`);
    } else {
      console.log(`  [${l}] OK (${keys.size} keys, 0 missing)`);
    }
  }
}

// Emoji check across UI files
const emojiFiles = [
  'index.html',
  'src/main.ts',
  'src/big-picture.ts',
  'src/i18n.ts',
  'src/i18n-extended.ts',
  'src/i18n-v34.ts',
  'src/bp-i18n.ts',
  'src/bp-i18n-extra.ts',
  'src/ui/big-picture-osk.ts',
  'src/ui/settings-search.ts',
  'src/ui/settings-gamepad.ts',
  'src/ui/webgl-shaders.ts',
  'src/ui/touch-gamepad-editor.ts',
  'src/ui/workshop.ts',
  'src/ui/ui-sfx.ts',
  'src/ui/flash-touch-controls.ts',
  'src/ui/media-cropper.ts',
  'src/network/virtual-lan.ts',
  'src/network/multi-peer-transport.ts',
  'src/storage/gdrive-cloud-saves.ts',
  'src/speedrun/replay-recorder.ts',
];
const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu;
for (const f of emojiFiles) {
  const full = path.join(ROOT, f);
  if (!fs.existsSync(full)) continue;
  const txt = fs.readFileSync(full, 'utf8');
  const matches = txt.match(emojiRe) || [];
  if (matches.length > 0) {
    hasErrors = true;
    console.log(`[EMOJI] ${f}: ${matches.length} found (${[...new Set(matches)].join(' ')})`);
  }
}

if (!hasErrors) {
  console.log('ALL CHECKS PASSED: 9 languages complete (App + Big Picture + Website), 0 emojis in client UI.');
} else {
  process.exitCode = 1;
}
