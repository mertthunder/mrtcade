/**
 * Console-Aware Play Stage Controls Panel (Option C — Compact Live Input HUD).
 * Replaces bulky static controller wireframes with a crisp, compact 3-zone live input strip
 * (Shoulders · D-Pad · Console-native color-coded Face buttons) that lights up at 60fps
 * on real presses and stays hover-synced with #key-legend rows below.
 * Also relabels / trims #vpad & #touch-gamepad overlays to match the active console.
 */

import { RETRO_BUTTON } from '../types';

export type PlayStageSystem =
  | 'nes'
  | 'snes'
  | 'gba'
  | 'sega'
  | 'ps1'
  | 'ps2'
  | 'xbox'
  | 'n64'
  | 'psp'
  | 'dc'
  | 'flash'
  | 'web';

export interface StageControlsLegendRow {
  rowId?: string;
  label: string;
  keys: string[];
  maskBits?: number;
}

export interface StageControlsRenderOpts {
  system: PlayStageSystem;
  padConnected: boolean;
  padName?: string;
  webKeyLayout?: string;
  webRemapSummary?: string[];
  getKeyForBit: (bit: number) => string;
  mouseLeftLabel: string;
  mouseRightLabel: string;
  t: (key: string, fallback: string) => string;
}

const SYSTEM_SHORT_LABELS: Record<PlayStageSystem, string> = {
  nes: 'NES',
  snes: 'SNES',
  gba: 'GBA',
  sega: 'SEGA',
  ps1: 'PS1',
  ps2: 'PS2 · Pad Only',
  xbox: 'XBOX',
  n64: 'N64',
  psp: 'PSP',
  dc: 'DC',
  flash: 'FLASH',
  web: 'WEB',
};

const DPAD_MASK = RETRO_BUTTON.UP | RETRO_BUTTON.DOWN | RETRO_BUTTON.LEFT | RETRO_BUTTON.RIGHT;

function escHtml(s: string): string {
  return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
}

function mkKey(label: string, bit: number, row: string, extraCls = '', color = ''): string {
  const style = color ? ` style="border-color:${color};color:${color}"` : '';
  return `<span class="chud-key ${extraCls}" data-bit="${bit}" data-row="${row}"${style}>${escHtml(label)}</span>`;
}

function buildCompactInputHud(system: PlayStageSystem, t: (k: string, fb: string) => string): string {
  if (system === 'flash' || system === 'web') {
    return `<div class="chud-strip chud-web-strip">
      <div class="chud-web-keys">
        <span class="chud-key chud-pill-wide" data-row="p1">${escHtml(t('chudWebKbd', 'Keyboard · Direct'))}</span>
        <span class="chud-key chud-pill-wide" data-row="mouse">${escHtml(t('chudWebMouse', 'Mouse · LMB / RMB'))}</span>
      </div>
    </div>`;
  }

  let shouldersHtml = '';
  if (system === 'ps1' || system === 'ps2') {
    shouldersHtml = `<div class="chud-shoulders">
      <div class="chud-sh-pair">${mkKey('L2', RETRO_BUTTON.L2, 'sh2', 'chud-sh')}${mkKey('L1', RETRO_BUTTON.L1, 'sh1', 'chud-sh')}</div>
      <div class="chud-sh-pair">${mkKey('R1', RETRO_BUTTON.R1, 'sh1', 'chud-sh')}${mkKey('R2', RETRO_BUTTON.R2, 'sh2', 'chud-sh')}</div>
    </div>`;
  } else if (system === 'xbox') {
    shouldersHtml = `<div class="chud-shoulders">
      <div class="chud-sh-pair">${mkKey('LT', RETRO_BUTTON.L2, 'sh2', 'chud-sh')}${mkKey('LB', RETRO_BUTTON.L1, 'sh1', 'chud-sh')}</div>
      <div class="chud-sh-pair">${mkKey('RB', RETRO_BUTTON.R1, 'sh1', 'chud-sh')}${mkKey('RT', RETRO_BUTTON.R2, 'sh2', 'chud-sh')}</div>
    </div>`;
  } else if (system === 'snes' || system === 'gba' || system === 'n64' || system === 'psp' || system === 'dc') {
    shouldersHtml = `<div class="chud-shoulders">
      <div class="chud-sh-pair">${mkKey('L', RETRO_BUTTON.L1, 'sh1', 'chud-sh')}</div>
      <div class="chud-sh-pair">${mkKey('R', RETRO_BUTTON.R1, 'sh1', 'chud-sh')}</div>
    </div>`;
  }

  const dpadHtml = `<div class="chud-dpad">
    <i></i>${mkKey('↑', RETRO_BUTTON.UP, 'dpad', 'chud-dp')}<i></i>
    ${mkKey('←', RETRO_BUTTON.LEFT, 'dpad', 'chud-dp')}<i class="chud-dp-mid"></i>${mkKey('→', RETRO_BUTTON.RIGHT, 'dpad', 'chud-dp')}
    <i></i>${mkKey('↓', RETRO_BUTTON.DOWN, 'dpad', 'chud-dp')}<i></i>
  </div>`;

  const midHtml = system === 'sega'
    ? `<div class="chud-mid">${mkKey('STR', RETRO_BUTTON.START, 'menu', 'chud-meta')}</div>`
    : `<div class="chud-mid">${mkKey(system === 'xbox' ? 'BACK' : 'SEL', RETRO_BUTTON.SELECT, 'menu', 'chud-meta')}${mkKey('STR', RETRO_BUTTON.START, 'menu', 'chud-meta')}</div>`;

  let faceHtml = '';
  if (system === 'ps1' || system === 'ps2' || system === 'psp') {
    faceHtml = `<div class="chud-face-diamond">
      <i></i>${mkKey('△', RETRO_BUTTON.X, 'face2', 'chud-fb', '#4ade80')}<i></i>
      ${mkKey('□', RETRO_BUTTON.Y, 'face2', 'chud-fb', '#f472b6')}<i></i>${mkKey('○', RETRO_BUTTON.A, 'face1', 'chud-fb', '#fb7185')}
      <i></i>${mkKey('×', RETRO_BUTTON.B, 'face1', 'chud-fb', '#60a5fa')}<i></i>
    </div>`;
  } else if (system === 'xbox') {
    faceHtml = `<div class="chud-face-diamond">
      <i></i>${mkKey('Y', RETRO_BUTTON.X, 'face2', 'chud-fb', '#facc15')}<i></i>
      ${mkKey('X', RETRO_BUTTON.Y, 'face2', 'chud-fb', '#60a5fa')}<i></i>${mkKey('B', RETRO_BUTTON.A, 'face1', 'chud-fb', '#fb7185')}
      <i></i>${mkKey('A', RETRO_BUTTON.B, 'face1', 'chud-fb', '#4ade80')}<i></i>
    </div>`;
  } else if (system === 'nes' || system === 'gba') {
    faceHtml = `<div class="chud-face-2">
      ${mkKey('B', RETRO_BUTTON.B, 'face1', 'chud-fb-lg', '#ef4444')}
      ${mkKey('A', RETRO_BUTTON.A, 'face1', 'chud-fb-lg', '#ef4444')}
    </div>`;
  } else if (system === 'sega') {
    faceHtml = `<div class="chud-face-6">
      ${mkKey('X', RETRO_BUTTON.L1, 'face2', 'chud-fb-sm', '#a8a29e')}
      ${mkKey('Y', RETRO_BUTTON.X, 'face2', 'chud-fb-sm', '#a8a29e')}
      ${mkKey('Z', RETRO_BUTTON.R1, 'face2', 'chud-fb-sm', '#a8a29e')}
      ${mkKey('A', RETRO_BUTTON.Y, 'face1', 'chud-fb-sm', '#fb7185')}
      ${mkKey('B', RETRO_BUTTON.B, 'face1', 'chud-fb-sm', '#fb7185')}
      ${mkKey('C', RETRO_BUTTON.A, 'face1', 'chud-fb-sm', '#fb7185')}
    </div>`;
  } else {
    // SNES / N64 / Dreamcast
    faceHtml = `<div class="chud-face-diamond">
      <i></i>${mkKey('X', RETRO_BUTTON.X, 'face2', 'chud-fb', '#60a5fa')}<i></i>
      ${mkKey('Y', RETRO_BUTTON.Y, 'face2', 'chud-fb', '#4ade80')}<i></i>${mkKey('A', RETRO_BUTTON.A, 'face1', 'chud-fb', '#fb7185')}
      <i></i>${mkKey('B', RETRO_BUTTON.B, 'face1', 'chud-fb', '#facc15')}<i></i>
    </div>`;
  }

  return `<div class="chud-strip">
    ${shouldersHtml}
    <div class="chud-main">
      ${dpadHtml}
      ${midHtml}
      ${faceHtml}
    </div>
  </div>`;
}

export function getLegendRowsForSystem(opts: StageControlsRenderOpts): StageControlsLegendRow[] {
  const { system, getKeyForBit, t } = opts;
  const dpadKeys = [
    getKeyForBit(RETRO_BUTTON.UP),
    getKeyForBit(RETRO_BUTTON.LEFT),
    getKeyForBit(RETRO_BUTTON.DOWN),
    getKeyForBit(RETRO_BUTTON.RIGHT),
  ];

  if (system === 'web' || system === 'flash') {
    if (opts.webKeyLayout === 'full-passthrough') {
      return [
        { rowId: 'p1', label: t('legendKeyboard', 'Keyboard'), keys: [t('legendFullKeys', 'All keys')] },
        {
          rowId: 'p1',
          label: t('legendCustomRemaps', 'Remaps'),
          keys: opts.webRemapSummary?.length ? opts.webRemapSummary : [t('legendAllKeys', 'Direct')],
        },
        { rowId: 'mouse', label: t('legendMouseUi', 'Mouse'), keys: [t('legendSingleAuthority', '1P Authority')] },
      ];
    }
    const p1First = opts.webKeyLayout !== 'auto-p1-arrows';
    return [
      { rowId: 'p1', label: t('legendP1Move', 'P1 Move'), keys: p1First ? ['W', 'A', 'S', 'D'] : ['Up', 'Left', 'Down', 'Right'] },
      { rowId: 'p1', label: t('legendP1Action', 'P1 Action'), keys: p1First ? [t('keySpace', 'Space'), 'F', 'G'] : ['Enter', 'K', 'L'] },
      { rowId: 'p2', label: t('legendP2Move', 'P2 Move'), keys: p1First ? ['Up', 'Left', 'Down', 'Right'] : ['W', 'A', 'S', 'D'] },
      { rowId: 'p2', label: t('legendP2Action', 'P2 Action'), keys: p1First ? ['Enter', 'K', 'L'] : [t('keySpace', 'Space'), 'F', 'G'] },
    ];
  }

  if (system === 'ps2') {
    return [
      { rowId: 'dpad', label: 'D-Pad / L-Stick', keys: ['Pad'], maskBits: DPAD_MASK },
      { rowId: 'face1', label: '× / ○ / □ / △', keys: ['Face'], maskBits: RETRO_BUTTON.B | RETRO_BUTTON.A | RETRO_BUTTON.Y | RETRO_BUTTON.X },
      { rowId: 'sh1', label: 'L1 / R1', keys: ['Bumpers'], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.R1 },
      { rowId: 'sh2', label: 'L2 / R2', keys: ['Triggers'], maskBits: RETRO_BUTTON.L2 | RETRO_BUTTON.R2 },
      { rowId: 'menu', label: 'L3 / R3 / R-Stick', keys: ['Analogs'], maskBits: RETRO_BUTTON.L3 | RETRO_BUTTON.R3 },
      { rowId: 'menu', label: 'Select / Start', keys: ['Menu'], maskBits: RETRO_BUTTON.SELECT | RETRO_BUTTON.START },
    ];
  }

  if (system === 'xbox') {
    return [
      { rowId: 'dpad', label: 'L-Stick / D-Pad', keys: opts.padConnected ? ['Pad'] : dpadKeys, maskBits: DPAD_MASK },
      { rowId: 'face1', label: 'A / B / X / Y', keys: opts.padConnected ? ['Face'] : [getKeyForBit(RETRO_BUTTON.B), getKeyForBit(RETRO_BUTTON.A), getKeyForBit(RETRO_BUTTON.Y), getKeyForBit(RETRO_BUTTON.X)], maskBits: RETRO_BUTTON.B | RETRO_BUTTON.A | RETRO_BUTTON.Y | RETRO_BUTTON.X },
      { rowId: 'sh1', label: 'LB / RB', keys: opts.padConnected ? ['Bumpers'] : [getKeyForBit(RETRO_BUTTON.L1), getKeyForBit(RETRO_BUTTON.R1)], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.R1 },
      { rowId: 'sh2', label: 'LT / RT', keys: opts.padConnected ? ['Triggers'] : [getKeyForBit(RETRO_BUTTON.L2), getKeyForBit(RETRO_BUTTON.R2)], maskBits: RETRO_BUTTON.L2 | RETRO_BUTTON.R2 },
      { rowId: 'menu', label: 'Back / Start', keys: opts.padConnected ? ['Menu'] : [getKeyForBit(RETRO_BUTTON.SELECT), getKeyForBit(RETRO_BUTTON.START)], maskBits: RETRO_BUTTON.SELECT | RETRO_BUTTON.START },
    ];
  }

  if (system === 'ps1' || system === 'psp') {
    const rows: StageControlsLegendRow[] = [
      { rowId: 'dpad', label: t('legendDpad', 'D-Pad'), keys: dpadKeys, maskBits: DPAD_MASK },
      { rowId: 'face1', label: '× / ○', keys: [getKeyForBit(RETRO_BUTTON.B), getKeyForBit(RETRO_BUTTON.A)], maskBits: RETRO_BUTTON.B | RETRO_BUTTON.A },
      { rowId: 'face2', label: '□ / △', keys: [getKeyForBit(RETRO_BUTTON.Y), getKeyForBit(RETRO_BUTTON.X)], maskBits: RETRO_BUTTON.Y | RETRO_BUTTON.X },
      { rowId: 'sh1', label: 'L1 / R1', keys: [getKeyForBit(RETRO_BUTTON.L1), getKeyForBit(RETRO_BUTTON.R1)], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.R1 },
    ];
    if (system === 'ps1') {
      rows.push({ rowId: 'sh2', label: 'L2 / R2', keys: [getKeyForBit(RETRO_BUTTON.L2), getKeyForBit(RETRO_BUTTON.R2)], maskBits: RETRO_BUTTON.L2 | RETRO_BUTTON.R2 });
    }
    rows.push({ rowId: 'menu', label: 'Select / Start', keys: [getKeyForBit(RETRO_BUTTON.SELECT), getKeyForBit(RETRO_BUTTON.START)], maskBits: RETRO_BUTTON.SELECT | RETRO_BUTTON.START });
    return rows;
  }

  if (system === 'nes') {
    return [
      { rowId: 'dpad', label: t('legendDpad', 'D-Pad'), keys: dpadKeys, maskBits: DPAD_MASK },
      { rowId: 'face1', label: 'B / A', keys: [getKeyForBit(RETRO_BUTTON.B), getKeyForBit(RETRO_BUTTON.A)], maskBits: RETRO_BUTTON.B | RETRO_BUTTON.A },
      { rowId: 'menu', label: 'Select / Start', keys: [getKeyForBit(RETRO_BUTTON.SELECT), getKeyForBit(RETRO_BUTTON.START)], maskBits: RETRO_BUTTON.SELECT | RETRO_BUTTON.START },
    ];
  }

  if (system === 'gba') {
    return [
      { rowId: 'dpad', label: t('legendDpad', 'D-Pad'), keys: dpadKeys, maskBits: DPAD_MASK },
      { rowId: 'face1', label: 'B / A', keys: [getKeyForBit(RETRO_BUTTON.B), getKeyForBit(RETRO_BUTTON.A)], maskBits: RETRO_BUTTON.B | RETRO_BUTTON.A },
      { rowId: 'sh1', label: 'L / R', keys: [getKeyForBit(RETRO_BUTTON.L1), getKeyForBit(RETRO_BUTTON.R1)], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.R1 },
      { rowId: 'menu', label: 'Select / Start', keys: [getKeyForBit(RETRO_BUTTON.SELECT), getKeyForBit(RETRO_BUTTON.START)], maskBits: RETRO_BUTTON.SELECT | RETRO_BUTTON.START },
    ];
  }

  if (system === 'sega') {
    return [
      { rowId: 'dpad', label: t('legendDpad', 'D-Pad'), keys: dpadKeys, maskBits: DPAD_MASK },
      { rowId: 'face1', label: 'A / B / C', keys: [getKeyForBit(RETRO_BUTTON.Y), getKeyForBit(RETRO_BUTTON.B), getKeyForBit(RETRO_BUTTON.A)], maskBits: RETRO_BUTTON.Y | RETRO_BUTTON.B | RETRO_BUTTON.A },
      { rowId: 'face2', label: 'X / Y / Z', keys: [getKeyForBit(RETRO_BUTTON.L1), getKeyForBit(RETRO_BUTTON.X), getKeyForBit(RETRO_BUTTON.R1)], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.X | RETRO_BUTTON.R1 },
      { rowId: 'menu', label: 'Start', keys: [getKeyForBit(RETRO_BUTTON.START)], maskBits: RETRO_BUTTON.START },
    ];
  }

  // SNES / N64 / Dreamcast default
  return [
    { rowId: 'dpad', label: t('legendDpad', 'D-Pad'), keys: dpadKeys, maskBits: DPAD_MASK },
    { rowId: 'face1', label: 'A / B', keys: [getKeyForBit(RETRO_BUTTON.A), getKeyForBit(RETRO_BUTTON.B)], maskBits: RETRO_BUTTON.A | RETRO_BUTTON.B },
    { rowId: 'face2', label: 'X / Y', keys: [getKeyForBit(RETRO_BUTTON.X), getKeyForBit(RETRO_BUTTON.Y)], maskBits: RETRO_BUTTON.X | RETRO_BUTTON.Y },
    { rowId: 'sh1', label: system === 'snes' ? 'L / R' : 'L1 / R1', keys: [getKeyForBit(RETRO_BUTTON.L1), getKeyForBit(RETRO_BUTTON.R1)], maskBits: RETRO_BUTTON.L1 | RETRO_BUTTON.R1 },
    { rowId: 'menu', label: 'Start / Select', keys: [getKeyForBit(RETRO_BUTTON.START), getKeyForBit(RETRO_BUTTON.SELECT)], maskBits: RETRO_BUTTON.START | RETRO_BUTTON.SELECT },
    { rowId: 'mouse', label: t('legendMouse', 'Mouse'), keys: [opts.mouseLeftLabel, opts.mouseRightLabel] },
  ];
}

let lastRenderedMask = -1;
let cachedHudKeys: Array<{ el: HTMLElement; bit: number }> = [];
let cachedLegendPairs: Array<{ dt: HTMLElement; dd: HTMLElement; bits: number }> = [];

function wireHoverSync(diag: HTMLElement | null, legend: HTMLElement | null): void {
  if (!diag || !legend) return;
  const setRowLit = (row: string | null) => {
    diag.querySelectorAll('.chud-key.hl').forEach((e) => e.classList.remove('hl'));
    legend.querySelectorAll('.hl').forEach((e) => e.classList.remove('hl'));
    if (!row) return;
    diag.querySelectorAll(`[data-row="${row}"]`).forEach((e) => e.classList.add('hl'));
    legend.querySelectorAll(`[data-row="${row}"]`).forEach((e) => e.classList.add('hl'));
  };
  diag.querySelectorAll<HTMLElement>('.chud-key[data-row]').forEach((k) => {
    k.addEventListener('mouseenter', () => setRowLit(k.dataset.row || null));
    k.addEventListener('mouseleave', () => setRowLit(null));
  });
  legend.querySelectorAll<HTMLElement>('[data-row]').forEach((el) => {
    el.addEventListener('mouseenter', () => setRowLit(el.dataset.row || null));
    el.addEventListener('mouseleave', () => setRowLit(null));
  });
}

export function renderStageControlsPanel(opts: StageControlsRenderOpts): void {
  if (typeof document === 'undefined') return;
  lastRenderedMask = -1;
  const diag = document.getElementById('stage-pad-diagram');
  if (diag) {
    const sysTag = opts.system === 'ps2'
      ? opts.t('chudPs2PadOnly', 'PS2 · Pad Only')
      : (SYSTEM_SHORT_LABELS[opts.system] || opts.system.toUpperCase());
    const isPadOnly = opts.system === 'ps2';
    const shortPadName = opts.padName ? opts.padName.split('(')[0].trim().slice(0, 18) : '';
    const statusText = opts.padConnected
      ? (shortPadName || opts.t('padConnectedLbl', 'Connected'))
      : isPadOnly
        ? opts.t('chudGamepadReq', 'Gamepad Req.')
        : opts.t('chudPadKeys', 'Pad / Keys');
    const statusCls = opts.padConnected ? 'ok' : isPadOnly ? 'warn' : 'idle';
    diag.innerHTML =
      `<div class="chud-head">` +
        `<span class="chud-sys">${escHtml(sysTag)}</span>` +
        `<span class="chud-stat"><i class="chud-dot ${statusCls}"></i>${escHtml(statusText)}</span>` +
      `</div>` +
      buildCompactInputHud(opts.system, opts.t);
  }

  const legend = document.getElementById('key-legend');
  if (legend) {
    const rows = getLegendRowsForSystem(opts);
    legend.innerHTML = rows
      .map((r) => {
        const ra = r.rowId ? ` data-row="${escHtml(r.rowId)}"` : '';
        const ba = r.maskBits ? ` data-bits="${r.maskBits}"` : '';
        return `<dt${ra}${ba}>${escHtml(r.label)}</dt><dd${ra}${ba}>${r.keys.map((k) => `<kbd>${escHtml(k)}</kbd>`).join('')}</dd>`;
      })
      .join('');
  }

  // Cache live-input nodes so 60fps mask updates never query the DOM
  cachedHudKeys = [];
  diag?.querySelectorAll<HTMLElement>('.chud-key[data-bit]').forEach((el) => {
    const bit = Number(el.dataset.bit || 0);
    if (bit > 0) cachedHudKeys.push({ el, bit });
  });
  cachedLegendPairs = [];
  legend?.querySelectorAll<HTMLElement>('dt[data-bits]').forEach((dt) => {
    const dd = dt.nextElementSibling as HTMLElement | null;
    const bits = Number(dt.dataset.bits || 0);
    if (dd && bits > 0) cachedLegendPairs.push({ dt, dd, bits });
  });
  wireHoverSync(diag, legend);
}

/**
 * Updates live button glow on the Option C compact input HUD & matching legend rows.
 * Exits immediately if the input mask hasn't changed (zero overhead at idle).
 */
export function updateStageControlsLiveMask(mask: number): void {
  const m = mask & 0xffff;
  if (m === lastRenderedMask) return;
  lastRenderedMask = m;
  for (let i = 0; i < cachedHudKeys.length; i++) {
    const it = cachedHudKeys[i];
    it.el.classList.toggle('lit', (m & it.bit) !== 0);
  }
  for (let i = 0; i < cachedLegendPairs.length; i++) {
    const p = cachedLegendPairs[i];
    const on = (m & p.bits) !== 0;
    p.dt.classList.toggle('lit', on);
    p.dd.classList.toggle('lit', on);
  }
}

interface PadLayoutLabels {
  t: string;  // top face (bit 512)
  l: string;  // left face (bit 2)
  r: string;  // right face (bit 256)
  b: string;  // bottom face (bit 1)
  l1: string;
  r1: string;
  l2?: string;
  r2?: string;
  sel: string;
  str: string;
  hideBits: number[];
}

export function getOnScreenPadLayout(system: PlayStageSystem): PadLayoutLabels {
  switch (system) {
    case 'ps1':
    case 'ps2':
      return { t: '△', l: '□', r: '○', b: '×', l1: 'L1', r1: 'R1', l2: 'L2', r2: 'R2', sel: 'SELECT', str: 'START', hideBits: [] };
    case 'xbox':
      return { t: 'Y', l: 'X', r: 'B', b: 'A', l1: 'LB', r1: 'RB', l2: 'LT', r2: 'RT', sel: 'BACK', str: 'START', hideBits: [] };
    case 'nes':
      return { t: 'X', l: 'Y', r: 'A', b: 'B', l1: 'L', r1: 'R', sel: 'SELECT', str: 'START', hideBits: [512, 2, 1024, 2048, 4096, 8192] };
    case 'gba':
      return { t: 'X', l: 'Y', r: 'A', b: 'B', l1: 'L', r1: 'R', sel: 'SELECT', str: 'START', hideBits: [512, 2, 4096, 8192] };
    case 'sega':
      return { t: 'Z', l: 'Y', r: 'A', b: 'B', l1: 'X', r1: 'C', sel: 'MODE', str: 'START', hideBits: [4096, 8192] };
    case 'n64':
      return { t: 'C▲', l: 'B', r: 'A', b: 'Z', l1: 'L', r1: 'R', sel: 'C▼', str: 'START', hideBits: [4096, 8192] };
    case 'psp':
      return { t: '△', l: '□', r: '○', b: '×', l1: 'L', r1: 'R', sel: 'SELECT', str: 'START', hideBits: [4096, 8192] };
    case 'snes':
    default:
      return { t: 'X', l: 'Y', r: 'A', b: 'B', l1: 'L', r1: 'R', sel: 'SELECT', str: 'START', hideBits: [4096, 8192] };
  }
}

export function syncOnScreenPadLayout(system: PlayStageSystem): void {
  if (typeof document === 'undefined') return;
  const spec = getOnScreenPadLayout(system);
  const labelByBit: Record<number, string> = {
    [RETRO_BUTTON.X]: spec.t,
    [RETRO_BUTTON.Y]: spec.l,
    [RETRO_BUTTON.A]: spec.r,
    [RETRO_BUTTON.B]: spec.b,
    [RETRO_BUTTON.L1]: spec.l1,
    [RETRO_BUTTON.R1]: spec.r1,
    [RETRO_BUTTON.SELECT]: spec.sel,
    [RETRO_BUTTON.START]: spec.str,
  };
  if (spec.l2) labelByBit[RETRO_BUTTON.L2] = spec.l2;
  if (spec.r2) labelByBit[RETRO_BUTTON.R2] = spec.r2;

  const hidden = new Set(spec.hideBits);
  for (const rootId of ['vpad', 'touch-gamepad']) {
    const root = document.getElementById(rootId);
    if (!root) continue;
    root.dataset.padSystem = system;
    root.classList.toggle('touch-analog-on', system === 'ps1' || system === 'n64' || system === 'psp' || system === 'ps2');
    root.querySelectorAll<HTMLButtonElement>('button[data-bit]').forEach((btn) => {
      const bit = Number(btn.dataset.bit || 0);
      if (bit in labelByBit) btn.textContent = labelByBit[bit];
      btn.classList.toggle('pad-bit-hidden', hidden.has(bit));
    });
  }
}
