/**
 * Interactive 60fps SVG Controller Visualizer (v3.1.0).
 * Supports PS5 DualSense, PS4 DualShock 4, Xbox Series/One, Nintendo Switch Pro, and Retro Arcade.
 * Highlights every button live, fills L2/R2 analog pressure gauges, and animates Left & Right
 * thumbsticks in real time with deadzone visualization.
 */

import type { ControllerVisualType } from '../settings';
import { detectControllerFamily, normalizeGamepad, type DetectedControllerFamily } from '../input/gamepad-normalizer';

const CONTROLLER_NAMES: Record<DetectedControllerFamily, string> = {
  dualsense: 'PlayStation 5 DualSense',
  dualshock4: 'PlayStation 4 DualShock 4',
  xbox: 'Xbox Series / One Controller',
  switch: 'Nintendo Switch Pro Controller',
  arcade: 'Retro Arcade Fightstick',
};

function buildControllerSvg(kind: DetectedControllerFamily): string {
  if (kind === 'arcade') {
    return `
    <svg class="cv-svg" viewBox="0 0 420 210" role="img" aria-label="Arcade Fightstick">
      <rect x="24" y="24" width="372" height="162" rx="18" class="cv-body" />
      <rect x="34" y="34" width="352" height="142" rx="12" class="cv-body-inner" />
      <!-- Top utility buttons -->
      <rect data-cv-b="8" x="155" y="42" width="36" height="12" rx="6" class="cv-btn" />
      <text x="173" y="51" class="cv-lbl-xs">SEL</text>
      <rect data-cv-b="9" x="200" y="42" width="36" height="12" rx="6" class="cv-btn" />
      <text x="218" y="51" class="cv-lbl-xs">STR</text>
      <circle data-cv-b="16" cx="255" cy="48" r="7" class="cv-btn" />
      <!-- Joystick gate & balltop -->
      <circle cx="110" cy="116" r="42" class="cv-well" />
      <circle cx="110" cy="116" r="14" class="cv-deadzone" />
      <g data-cv-stick="left" data-cx="110" data-cy="116" data-max="22">
        <line x1="110" y1="116" x2="110" y2="116" class="cv-shaft" />
        <circle cx="110" cy="116" r="20" class="cv-stick-cap cv-balltop" />
      </g>
      <!-- 6-Button Arcade Layout -->
      <g>
        <circle data-cv-b="2" cx="215" cy="96" r="17" class="cv-btn" /><text x="215" y="100" class="cv-lbl">X</text>
        <circle data-cv-b="3" cx="258" cy="86" r="17" class="cv-btn" /><text x="258" y="90" class="cv-lbl">Y</text>
        <circle data-cv-b="5" cx="302" cy="90" r="17" class="cv-btn" /><text x="302" y="94" class="cv-lbl">RB</text>
        <circle data-cv-b="4" cx="344" cy="98" r="17" class="cv-btn" /><text x="344" y="102" class="cv-lbl">LB</text>
        <circle data-cv-b="0" cx="212" cy="140" r="17" class="cv-btn" /><text x="212" y="144" class="cv-lbl">A</text>
        <circle data-cv-b="1" cx="255" cy="130" r="17" class="cv-btn" /><text x="255" y="134" class="cv-lbl">B</text>
        <circle data-cv-b="7" cx="299" cy="134" r="17" class="cv-btn" /><text x="299" y="138" class="cv-lbl">RT</text>
        <circle data-cv-b="6" cx="341" cy="142" r="17" class="cv-btn" /><text x="341" y="146" class="cv-lbl">LT</text>
      </g>
    </svg>`;
  }

  const isSony = kind === 'dualsense' || kind === 'dualshock4';
  const isDualSense = kind === 'dualsense';
  const isSwitch = kind === 'switch';

  // Face labels & colors
  const lbl0 = isSony ? '×' : isSwitch ? 'B' : 'A';
  const lbl1 = isSony ? '○' : isSwitch ? 'A' : 'B';
  const lbl2 = isSony ? '□' : isSwitch ? 'Y' : 'X';
  const lbl3 = isSony ? '△' : isSwitch ? 'X' : 'Y';
  const bL1 = isSony ? 'L1' : isSwitch ? 'L' : 'LB';
  const bR1 = isSony ? 'R1' : isSwitch ? 'R' : 'RB';
  const bL2 = isSony ? 'L2' : isSwitch ? 'ZL' : 'LT';
  const bR2 = isSony ? 'R2' : isSwitch ? 'ZR' : 'RT';

  // Stick & D-Pad coordinates (Symmetric for PlayStation, Asymmetric for Xbox/Switch)
  const dpadCx = isSony ? 112 : 156;
  const dpadCy = isSony ? 102 : 144;
  const lsCx = isSony ? 156 : 114;
  const lsCy = isSony ? 142 : 102;
  const rsCx = 264;
  const rsCy = 142;

  const bodyPath = isDualSense
    ? 'M 94,54 C 122,42 162,48 210,48 C 258,48 298,42 326,54 C 354,66 376,120 384,174 C 388,200 364,214 342,202 C 322,190 304,162 284,158 L 136,158 C 116,162 98,190 78,202 C 56,214 32,200 36,174 C 44,120 66,66 94,54 Z'
    : 'M 98,54 C 128,44 166,50 210,50 C 254,50 292,44 322,54 C 350,64 374,118 378,168 C 380,196 356,210 336,196 C 316,182 300,156 280,156 L 140,156 C 120,156 104,182 84,196 C 64,210 40,196 42,168 C 46,118 70,64 98,54 Z';

  return `
  <svg class="cv-svg cv-kind-${kind}" viewBox="0 0 420 225" role="img" aria-label="${CONTROLLER_NAMES[kind]}">
    <!-- Analog Triggers (L2 / R2) with live pressure gauge -->
    <g>
      <rect x="86" y="10" width="54" height="16" rx="6" class="cv-trig-bg" />
      <rect data-cv-trig="6" x="86" y="10" width="0" height="16" rx="6" class="cv-trig-fill" />
      <rect data-cv-b="6" x="86" y="10" width="54" height="16" rx="6" class="cv-trig-stroke" />
      <text x="113" y="21" class="cv-lbl-xs">${bL2}</text>

      <rect x="280" y="10" width="54" height="16" rx="6" class="cv-trig-bg" />
      <rect data-cv-trig="7" x="280" y="10" width="0" height="16" rx="6" class="cv-trig-fill" />
      <rect data-cv-b="7" x="280" y="10" width="54" height="16" rx="6" class="cv-trig-stroke" />
      <text x="307" y="21" class="cv-lbl-xs">${bR2}</text>
    </g>

    <!-- Bumpers (L1 / R1) -->
    <rect data-cv-b="4" x="84" y="31" width="58" height="14" rx="7" class="cv-btn" />
    <text x="113" y="41" class="cv-lbl-xs">${bL1}</text>
    <rect data-cv-b="5" x="278" y="31" width="58" height="14" rx="7" class="cv-btn" />
    <text x="307" y="41" class="cv-lbl-xs">${bR1}</text>

    <!-- Main Sculpted Chassis -->
    <path d="${bodyPath}" class="cv-body" />
    ${isDualSense ? '<path d="M 134,158 C 142,126 160,118 210,118 C 260,118 278,126 286,158 Z" class="cv-ds-trim" />' : ''}

    <!-- Touchpad + DualSense Lightbar / Center Guide -->
    ${isSony ? `
      <path d="M 164,53 L 256,53 L 251,98 Q 210,104 169,98 Z" class="cv-touchpad" data-cv-b="17" />
      <line x1="164" y1="56" x2="169" y2="96" class="cv-lightbar" />
      <line x1="256" y1="56" x2="251" y2="96" class="cv-lightbar" />
      <rect data-cv-b="8" x="147" y="64" width="9" height="18" rx="4.5" class="cv-btn" />
      <rect data-cv-b="9" x="264" y="64" width="9" height="18" rx="4.5" class="cv-btn" />
      <circle data-cv-b="16" cx="210" cy="126" r="10" class="cv-btn cv-guide" />
      <text x="210" y="129" class="cv-lbl-xs">PS</text>
    ` : `
      <circle data-cv-b="16" cx="210" cy="78" r="13" class="cv-btn cv-guide" />
      <text x="210" y="82" class="cv-lbl-xs">${isSwitch ? 'H' : 'X'}</text>
      <circle data-cv-b="8" cx="178" cy="100" r="8" class="cv-btn" />
      <circle data-cv-b="9" cx="242" cy="100" r="8" class="cv-btn" />
    `}

    <!-- D-Pad -->
    <g transform="translate(${dpadCx}, ${dpadCy})">
      <rect data-cv-b="12" x="-9" y="-27" width="18" height="20" rx="4" class="cv-btn" />
      <rect data-cv-b="13" x="-9" y="7" width="18" height="20" rx="4" class="cv-btn" />
      <rect data-cv-b="14" x="-27" y="-9" width="20" height="18" rx="4" class="cv-btn" />
      <rect data-cv-b="15" x="7" y="-9" width="20" height="18" rx="4" class="cv-btn" />
      <circle cx="0" cy="0" r="6" class="cv-dp-hub" />
    </g>

    <!-- Face Buttons -->
    <g transform="translate(308, 102)">
      <circle data-cv-b="3" cx="0" cy="-22" r="12.5" class="cv-btn cv-face-3" /><text x="0" y="-18" class="cv-lbl">${lbl3}</text>
      <circle data-cv-b="1" cx="22" cy="0" r="12.5" class="cv-btn cv-face-1" /><text x="22" y="4" class="cv-lbl">${lbl1}</text>
      <circle data-cv-b="0" cx="0" cy="22" r="12.5" class="cv-btn cv-face-0" /><text x="0" y="26" class="cv-lbl">${lbl0}</text>
      <circle data-cv-b="2" cx="-22" cy="0" r="12.5" class="cv-btn cv-face-2" /><text x="-22" y="4" class="cv-lbl">${lbl2}</text>
    </g>

    <!-- Left Stick -->
    <circle cx="${lsCx}" cy="${lsCy}" r="22" class="cv-well" />
    <circle data-cv-dz="left" cx="${lsCx}" cy="${lsCy}" r="7" class="cv-deadzone" />
    <g data-cv-stick="left" data-cx="${lsCx}" data-cy="${lsCy}" data-max="12">
      <circle data-cv-b="10" cx="${lsCx}" cy="${lsCy}" r="14" class="cv-stick-cap" />
      <circle cx="${lsCx}" cy="${lsCy}" r="8" class="cv-stick-inner" />
    </g>

    <!-- Right Stick -->
    <circle cx="${rsCx}" cy="${rsCy}" r="22" class="cv-well" />
    <circle data-cv-dz="right" cx="${rsCx}" cy="${rsCy}" r="7" class="cv-deadzone" />
    <g data-cv-stick="right" data-cx="${rsCx}" data-cy="${rsCy}" data-max="12">
      <circle data-cv-b="11" cx="${rsCx}" cy="${rsCy}" r="14" class="cv-stick-cap" />
      <circle cx="${rsCx}" cy="${rsCy}" r="8" class="cv-stick-inner" />
    </g>
  </svg>`;
}

export class ControllerVisualizer {
  private host: HTMLElement;
  private rafId: number | null = null;
  private pref: ControllerVisualType = 'auto';
  private renderedKind: DetectedControllerFamily | null = null;
  private deadzonePct = 35;
  private padIndex = -1;

  constructor(host: HTMLElement) {
    this.host = host;
    this.render('dualsense', 'No controller connected — press any button on your gamepad');
  }

  public configure(opts: { visual?: ControllerVisualType; deadzone?: number; padIndex?: number }): void {
    if (opts.visual) this.pref = opts.visual;
    if (typeof opts.deadzone === 'number') this.deadzonePct = opts.deadzone;
    if (typeof opts.padIndex === 'number') this.padIndex = opts.padIndex;
    this.renderedKind = null; // force redraw on next tick
  }

  public start(): void {
    if (this.rafId !== null) return;
    const loop = () => {
      this.update();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private getActiveGamepad(): Gamepad | null {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p): p is Gamepad => Boolean(p && p.connected)) : [];
    if (!pads.length) return null;
    const raw = this.padIndex >= 0 ? pads.find((p) => p.index === this.padIndex) || pads[0] : pads[0];
    return normalizeGamepad(raw);
  }

  private render(kind: DetectedControllerFamily, statusText: string): void {
    this.renderedKind = kind;
    this.host.innerHTML = `
      <div class="cv-head">
        <strong class="cv-title">${CONTROLLER_NAMES[kind]}</strong>
        <span class="cv-status" id="cv-status-txt">${statusText}</span>
      </div>
      <div class="cv-stage">${buildControllerSvg(kind)}</div>
      <div class="cv-telemetry">
        <span>L-Stick: <b class="mono" id="cv-ls">0.00, 0.00</b></span>
        <span>R-Stick: <b class="mono" id="cv-rs">0.00, 0.00</b></span>
        <span>L2/R2: <b class="mono" id="cv-tr">0% / 0%</b></span>
      </div>
    `;
  }

  private update(): void {
    const pad = this.getActiveGamepad();
    const targetKind: DetectedControllerFamily =
      this.pref === 'auto' ? (pad ? detectControllerFamily(pad.id) : 'dualsense') : this.pref;

    const statusLine = pad
      ? `Connected: ${pad.id.slice(0, 48)}`
      : 'Press any button on your wired or Bluetooth controller';

    if (this.renderedKind !== targetKind) {
      this.render(targetKind, statusLine);
    } else {
      const st = this.host.querySelector('#cv-status-txt');
      if (st && st.textContent !== statusLine) st.textContent = statusLine;
    }

    // Update deadzone circles
    const dzRadius = Math.max(3, Math.min(20, (this.deadzonePct / 100) * 20));
    this.host.querySelectorAll<SVGCircleElement>('[data-cv-dz]').forEach((c) => {
      c.setAttribute('r', dzRadius.toFixed(1));
    });

    // Buttons
    this.host.querySelectorAll<SVGElement>('[data-cv-b]').forEach((el) => {
      const idx = Number(el.dataset.cvB);
      const b = pad?.buttons?.[idx];
      const active = Boolean(b && (b.pressed || b.value > 0.35));
      el.classList.toggle('active', active);
    });

    // Analog triggers
    const l2 = pad?.buttons?.[6]?.value ?? 0;
    const r2 = pad?.buttons?.[7]?.value ?? 0;
    const t6 = this.host.querySelector<SVGRectElement>('[data-cv-trig="6"]');
    const t7 = this.host.querySelector<SVGRectElement>('[data-cv-trig="7"]');
    if (t6) t6.setAttribute('width', (Math.max(0, Math.min(1, l2)) * 54).toFixed(1));
    if (t7) t7.setAttribute('width', (Math.max(0, Math.min(1, r2)) * 54).toFixed(1));

    // Analog sticks
    const lx = pad?.axes?.[0] ?? 0;
    const ly = pad?.axes?.[1] ?? 0;
    const rx = pad?.axes?.[2] ?? 0;
    const ry = pad?.axes?.[3] ?? 0;

    const moveStick = (name: 'left' | 'right', ax: number, ay: number) => {
      const g = this.host.querySelector<SVGGElement>(`[data-cv-stick="${name}"]`);
      if (!g) return;
      const max = Number(g.dataset.max || 12);
      const tx = Math.max(-1, Math.min(1, ax)) * max;
      const ty = Math.max(-1, Math.min(1, ay)) * max;
      g.setAttribute('transform', `translate(${tx.toFixed(1)}, ${ty.toFixed(1)})`);
    };
    moveStick('left', lx, ly);
    moveStick('right', rx, ry);

    const lsTxt = this.host.querySelector('#cv-ls');
    const rsTxt = this.host.querySelector('#cv-rs');
    const trTxt = this.host.querySelector('#cv-tr');
    if (lsTxt) lsTxt.textContent = `${lx.toFixed(2)}, ${ly.toFixed(2)}`;
    if (rsTxt) rsTxt.textContent = `${rx.toFixed(2)}, ${ry.toFixed(2)}`;
    if (trTxt) trTxt.textContent = `${Math.round(l2 * 100)}% / ${Math.round(r2 * 100)}%`;
  }
}
