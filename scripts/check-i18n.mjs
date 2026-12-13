/**
 * Automated UI i18n completeness + zero-emoji verification script for mrtcade.
 * Checks all 9 languages (tr, en, de, es, fr, ru, zh, ko, ja) and scans UI files for OS emojis.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const LANGS = ['tr', 'en', 'de', 'es', 'fr', 'ru', 'zh', 'ko', 'ja'];

const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const mainTs = fs.readFileSync(path.join(ROOT, 'src/main.ts'), 'utf8');
const i18nTs = fs.readFileSync(path.join(ROOT, 'src/i18n.ts'), 'utf8');
const i18nExtPath = path.join(ROOT, 'src/i18n-extended.ts');
const i18nExtTs = fs.existsSync(i18nExtPath) ? fs.readFileSync(i18nExtPath, 'utf8') : '';

// Extract all referenced i18n keys from index.html & src/main.ts
const usedKeys = new Set();
for (const m of html.matchAll(/data-i18n(?:|-ph|-title)="([^"]+)"/g)) usedKeys.add(m[1]);
for (const m of mainTs.matchAll(/tr\([^,]+,\s*'([^']+)'\)/g)) usedKeys.add(m[1]);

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
  langMaps[l] = new Set([...s1, ...s2]);
}

let hasErrors = false;
console.log(`Referenced UI keys: ${usedKeys.size}`);
for (const l of LANGS) {
  const missing = [...usedKeys].filter((k) => !langMaps[l].has(k));
  if (missing.length > 0) {
    hasErrors = true;
    console.log(`[${l}] MISSING ${missing.length}: ${missing.join(', ')}`);
  } else {
    console.log(`[${l}] OK (${langMaps[l].size} keys, 0 missing)`);
  }
}

// Emoji check across UI files
const emojiFiles = [
  'index.html',
  'src/main.ts',
  'src/big-picture.ts',
  'src/i18n.ts',
  'src/i18n-extended.ts',
  'src/bp-i18n.ts',
  'src/bp-i18n-extra.ts',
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
  console.log('ALL CHECKS PASSED: 9 languages complete, 0 emojis in client UI.');
} else {
  process.exitCode = 1;
}
