import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { TROPHY_DEFS } from '../server/trophies.mjs';

const bundlePath = new URL('../server/public/achievement-symbols.js', import.meta.url);
const bundleSrc = fs.readFileSync(bundlePath, 'utf8');

const sandbox = { window: {} };
vm.runInNewContext(bundleSrc, sandbox);

const { renderAchievementSymbol, ACHIEVEMENT_SYMBOL_IDS, ACHIEVEMENT_SYMBOL_COUNT } = sandbox.window;
assert.equal(typeof renderAchievementSymbol, 'function', 'window.renderAchievementSymbol must be a function');
assert.equal(TROPHY_DEFS.length, 250, `Expected 250 TROPHY_DEFS, got ${TROPHY_DEFS.length}`);
assert.equal(ACHIEVEMENT_SYMBOL_COUNT, 250, `Expected 250 mapped symbols, got ${ACHIEVEMENT_SYMBOL_COUNT}`);

const mappedSet = new Set(ACHIEVEMENT_SYMBOL_IDS);
const missing = TROPHY_DEFS.filter((t) => !mappedSet.has(t.id)).map((t) => t.id);
assert.deepEqual(missing, [], `Missing symbol mappings: ${missing.join(', ')}`);

const svgToIds = new Map();
const emojiRe = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

for (const t of TROPHY_DEFS) {
  const svg = renderAchievementSymbol(t.id, t.icon, 20);
  assert.ok(svg.startsWith('<svg '), `${t.id}: must start with <svg `);
  assert.ok(svg.endsWith('</svg>'), `${t.id}: must end with </svg>`);
  assert.ok(svg.includes('viewBox="0 0 24 24"'), `${t.id}: must have viewBox="0 0 24 24"`);
  assert.ok(!emojiRe.test(svg), `${t.id}: must not contain OS emojis`);
  assert.ok(!/<script|on\w+=/i.test(svg), `${t.id}: must not contain scripts or event handlers`);
  if (!svgToIds.has(svg)) svgToIds.set(svg, []);
  svgToIds.get(svg).push(t.id);
}

const dups = [...svgToIds.values()].filter((ids) => ids.length > 1);
assert.deepEqual(dups, [], `Duplicate SVG symbols found: ${JSON.stringify(dups)}`);

console.log(`PASS: All ${TROPHY_DEFS.length} achievements have unique, safe, emoji-free SVG symbols!`);
