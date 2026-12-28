import { detectDefaultLang, tr } from '../i18n';
/**
 * Visual Touch Gamepad Layout Editor + Virtual Dual Analog Thumbsticks (v3.4.0).
 * Allows drag/resize/opacity customization per console profile stored in localStorage.
 */

export interface TouchClusterLayout {
  x: number; // % offset from default
  y: number; // % offset from default
  scale: number; // 0.65..1.5
  opacity: number; // 0.25..1.0
}

export interface TouchConsoleProfile {
  dpad: TouchClusterLayout;
  face: TouchClusterLayout;
  shoulders: TouchClusterLayout;
  analogVisible: boolean;
}

const STORE_KEY = 'mrtcade.touchLayout.v1';

const DEFAULT_CLUSTER: TouchClusterLayout = { x: 0, y: 0, scale: 1, opacity: 0.78 };

export function defaultTouchProfile(consoleType: string): TouchConsoleProfile {
  return {
    dpad: { ...DEFAULT_CLUSTER },
    face: { ...DEFAULT_CLUSTER },
    shoulders: { ...DEFAULT_CLUSTER },
    analogVisible: consoleType === 'ps1' || consoleType === 'remote-play' || consoleType === 'n64',
  };
}

export function loadTouchProfile(consoleType: string): TouchConsoleProfile {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const all = JSON.parse(raw);
      if (all && all[consoleType]) {
        return { ...defaultTouchProfile(consoleType), ...all[consoleType] };
      }
    }
  } catch {}
  return defaultTouchProfile(consoleType);
}

export function saveTouchProfile(consoleType: string, profile: TouchConsoleProfile): void {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const all = raw ? JSON.parse(raw) : {};
    all[consoleType] = profile;
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {}
}

const PS_TRIANGLE_SVG = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#4ade80" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><polygon points="12 4.5 20.5 19 3.5 19"/></svg>';
const PS_SQUARE_SVG   = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#f472b6" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="1.5"/></svg>';
const PS_CIRCLE_SVG   = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#f87171" stroke-width="2.4" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/></svg>';
const PS_CROSS_SVG    = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="#60a5fa" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

export function applyTouchConsoleLayout(padRoot: HTMLElement | null, consoleType: string): void {
  if (!padRoot) return;
  const ct = String(consoleType || 'nes').toLowerCase();
  padRoot.dataset.console = ct;

  const btnTop = padRoot.querySelector<HTMLButtonElement>('.tg-face.top');
  const btnLeft = padRoot.querySelector<HTMLButtonElement>('.tg-face.left');
  const btnRight = padRoot.querySelector<HTMLButtonElement>('.tg-face.right');
  const btnBottom = padRoot.querySelector<HTMLButtonElement>('.tg-face.bottom');
  const shL1 = padRoot.querySelector<HTMLButtonElement>('.tg-shoulder[data-bit="1024"]');
  const shL2 = padRoot.querySelector<HTMLButtonElement>('.tg-shoulder[data-bit="4096"]');
  const shR1 = padRoot.querySelector<HTMLButtonElement>('.tg-shoulder[data-bit="2048"]');
  const shR2 = padRoot.querySelector<HTMLButtonElement>('.tg-shoulder[data-bit="8192"]');

  const setBtn = (el: HTMLButtonElement | null, html: string, show: boolean) => {
    if (!el) return;
    el.innerHTML = html;
    el.classList.toggle('tg-hidden-btn', !show);
  };

  if (ct === 'ps1' || ct === 'ps2' || ct === 'psp') {
    setBtn(btnTop, PS_TRIANGLE_SVG, true);
    setBtn(btnLeft, PS_SQUARE_SVG, true);
    setBtn(btnRight, PS_CIRCLE_SVG, true);
    setBtn(btnBottom, PS_CROSS_SVG, true);
    const hasTriggers = ct !== 'psp';
    setBtn(shL1, ct === 'psp' ? 'L' : 'L1', true);
    setBtn(shR1, ct === 'psp' ? 'R' : 'R1', true);
    setBtn(shL2, 'L2', hasTriggers);
    setBtn(shR2, 'R2', hasTriggers);
  } else if (ct === 'nes') {
    setBtn(btnTop, 'X', false);
    setBtn(btnLeft, 'Y', false);
    setBtn(btnRight, 'A', true);
    setBtn(btnBottom, 'B', true);
    setBtn(shL1, 'L1', false);
    setBtn(shR1, 'R1', false);
    setBtn(shL2, 'L2', false);
    setBtn(shR2, 'R2', false);
  } else if (ct === 'gba') {
    setBtn(btnTop, 'X', false);
    setBtn(btnLeft, 'Y', false);
    setBtn(btnRight, 'A', true);
    setBtn(btnBottom, 'B', true);
    setBtn(shL1, 'L', true);
    setBtn(shR1, 'R', true);
    setBtn(shL2, 'L2', false);
    setBtn(shR2, 'R2', false);
  } else if (ct === 'snes') {
    setBtn(btnTop, 'X', true);
    setBtn(btnLeft, 'Y', true);
    setBtn(btnRight, 'A', true);
    setBtn(btnBottom, 'B', true);
    setBtn(shL1, 'L', true);
    setBtn(shR1, 'R', true);
    setBtn(shL2, 'L2', false);
    setBtn(shR2, 'R2', false);
  } else if (ct === 'sega') {
    setBtn(btnTop, 'Y', true);
    setBtn(btnLeft, 'A', true);
    setBtn(btnRight, 'C', true);
    setBtn(btnBottom, 'B', true);
    setBtn(shL1, 'X', true);
    setBtn(shR1, 'Z', true);
    setBtn(shL2, 'L2', false);
    setBtn(shR2, 'R2', false);
  } else {
    setBtn(btnTop, 'X', true);
    setBtn(btnLeft, 'Y', true);
    setBtn(btnRight, 'A', true);
    setBtn(btnBottom, 'B', true);
    setBtn(shL1, 'L1', true);
    setBtn(shR1, 'R1', true);
    setBtn(shL2, 'L2', false);
    setBtn(shR2, 'R2', false);
  }
}

export function applyTouchProfileToDom(padRoot: HTMLElement | null, consoleType: string): void {
  if (!padRoot) return;
  applyTouchConsoleLayout(padRoot, consoleType);
  const p = loadTouchProfile(consoleType);
  const dpad = padRoot.querySelector<HTMLElement>('#tg-dpad, .tg-dpad, .tp-dpad, .touch-dpad');
  const face = padRoot.querySelector<HTMLElement>('.tg-diamond, .tp-face, .touch-face');
  const shoulders = padRoot.querySelectorAll<HTMLElement>('.tg-shoulders, .tp-shoulders, .touch-shoulders');
  const apply = (el: HTMLElement | null, c: TouchClusterLayout) => {
    if (!el) return;
    el.style.transform = `translate(${c.x}px, ${c.y}px) scale(${c.scale})`;
    el.style.opacity = String(c.opacity);
  };
  apply(dpad, p.dpad);
  apply(face, p.face);
  shoulders.forEach((sh) => apply(sh, p.shoulders));
  padRoot.classList.toggle('touch-analog-on', Boolean(p.analogVisible));
}

export function openTouchGamepadEditor(
  consoleType: string,
  padRoot: HTMLElement | null
): void {
  document.getElementById('touch-editor-modal')?.remove();
  const profile = loadTouchProfile(consoleType);

  const wrap = document.createElement('div');
  wrap.id = 'touch-editor-modal';
  wrap.style.cssText =
    'position:fixed;inset:0;z-index:9400;background:rgba(8,8,10,0.82);backdrop-filter:blur(8px);display:flex;align-items:center;justify-content:center;padding:18px;';

  const card = document.createElement('div');
  card.style.cssText =
    'width:min(480px,94vw);background:#171513;border:1px solid rgba(255,255,255,0.16);border-radius:14px;padding:18px;color:#efe9dc;display:flex;flex-direction:column;gap:12px;';

  const lang = detectDefaultLang();
  const head = document.createElement('div');
  head.style.cssText = 'display:flex;justify-content:space-between;align-items:center;';
  head.innerHTML = `<strong style="font-size:15px;">${tr(lang, 'tgeTitle')} (${consoleType.toUpperCase()})</strong>`;
  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-sm';
  closeBtn.textContent = tr(lang, 'hpdClose');
  closeBtn.onclick = () => wrap.remove();
  head.appendChild(closeBtn);
  card.appendChild(head);

  const mkSlider = (label: string, min: number, max: number, step: number, val: number, onChange: (v: number) => void) => {
    const row = document.createElement('div');
    row.style.cssText = 'display:flex;align-items:center;gap:10px;font-size:12.5px;';
    const sp = document.createElement('span');
    sp.style.cssText = 'width:135px;flex-shrink:0;color:#c9c0b2;';
    sp.textContent = label;
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(val);
    inp.style.flex = '1';
    const out = document.createElement('span');
    out.style.cssText = 'width:44px;text-align:right;font-family:monospace;';
    out.textContent = String(val);
    inp.oninput = () => {
      const v = Number(inp.value);
      out.textContent = String(v);
      onChange(v);
      saveTouchProfile(consoleType, profile);
      applyTouchProfileToDom(padRoot, consoleType);
    };
    row.append(sp, inp, out);
    return row;
  };

  card.append(
    mkSlider(tr(lang, 'tgeDpadScale'), 0.65, 1.45, 0.05, profile.dpad.scale, (v) => { profile.dpad.scale = v; }),
    mkSlider(tr(lang, 'tgeDpadOpacity'), 0.25, 1.0, 0.05, profile.dpad.opacity, (v) => { profile.dpad.opacity = v; }),
    mkSlider(tr(lang, 'tgeButtonsScale'), 0.65, 1.45, 0.05, profile.face.scale, (v) => { profile.face.scale = v; }),
    mkSlider(tr(lang, 'tgeButtonsOpacity'), 0.25, 1.0, 0.05, profile.face.opacity, (v) => { profile.face.opacity = v; }),
    mkSlider(tr(lang, 'tgeShouldersY'), -80, 80, 4, profile.shoulders.y, (v) => { profile.shoulders.y = v; }),
  );

  const analogRow = document.createElement('label');
  analogRow.style.cssText = 'display:flex;align-items:center;gap:8px;font-size:13px;cursor:pointer;';
  const analogChk = document.createElement('input');
  analogChk.type = 'checkbox';
  analogChk.checked = profile.analogVisible;
  analogChk.onchange = () => {
    profile.analogVisible = analogChk.checked;
    saveTouchProfile(consoleType, profile);
    applyTouchProfileToDom(padRoot, consoleType);
  };
  analogRow.append(analogChk, document.createTextNode(tr(lang, 'tgeAnalogToggle')));
  card.appendChild(analogRow);

  const foot = document.createElement('div');
  foot.style.cssText = 'display:flex;justify-content:flex-end;gap:8px;';
  const resetBtn = document.createElement('button');
  resetBtn.type = 'button';
  resetBtn.className = 'btn btn-sm';
  resetBtn.textContent = tr(lang, 'tgeResetDefault');
  resetBtn.onclick = () => {
    const def = defaultTouchProfile(consoleType);
    saveTouchProfile(consoleType, def);
    applyTouchProfileToDom(padRoot, consoleType);
    wrap.remove();
    openTouchGamepadEditor(consoleType, padRoot);
  };
  const doneBtn = document.createElement('button');
  doneBtn.type = 'button';
  doneBtn.className = 'btn btn-sm btn-accent';
  doneBtn.textContent = tr(lang, 'tgeSaveClose');
  doneBtn.onclick = () => wrap.remove();
  foot.append(resetBtn, doneBtn);
  card.appendChild(foot);

  wrap.appendChild(card);
  wrap.addEventListener('click', (e) => {
    if (e.target === wrap) wrap.remove();
  });
  document.body.appendChild(wrap);
}
