/**
 * Controller-Driven On-Screen Virtual Keyboard (OSK) for Big Picture Mode & Settings.
 * Designed for 100% couch/gamepad operation (Steam Deck / PS5 style), zero OS emojis,
 * supports QWERTY, Uppercase, Symbols (DNS IPs / URLs / Library Keys), and Turkish keys.
 *
 * Gamepad Shortcuts:
 *   D-Pad / Left Stick : Move key highlight
 *   A / Cross          : Press key
 *   X / Square         : Backspace
 *   Y / Triangle       : Space
 *   L1 / R1            : Move text caret left / right
 *   L2                 : Toggle Shift / Uppercase
 *   R2                 : Toggle Symbols (123 / @#$)
 *   Start              : Done / Confirm
 *   B / Circle         : Cancel / Close
 */

import { normalizeGamepad } from '../input/gamepad-normalizer';
import { detectDefaultLang, tr } from '../i18n';

type OskLayer = 'lower' | 'upper' | 'symbols' | 'turkish';

interface OskKeyDef {
  label: string;
  action: 'char' | 'shift' | 'bksp' | 'symbols' | 'turkish' | 'space' | 'clear' | 'done';
  value?: string;
  wide?: boolean;
  accent?: boolean;
}

const ROWS_BY_LAYER: Record<OskLayer, OskKeyDef[][]> = {
  lower: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((c) => ({ label: c, action: 'char', value: c })),
    ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'].map((c) => ({ label: c, action: 'char', value: c })),
    ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', '-'].map((c) => ({ label: c, action: 'char', value: c })),
    [
      { label: 'Shift', action: 'shift', wide: true },
      ...['z', 'x', 'c', 'v', 'b', 'n', 'm', '.'].map((c) => ({ label: c, action: 'char' as const, value: c })),
      { label: 'Bksp', action: 'bksp', wide: true },
    ],
    [
      { label: '123/@', action: 'symbols', wide: true },
      { label: 'TR', action: 'turkish' },
      { label: 'Space', action: 'space', wide: true },
      { label: 'Clear', action: 'clear' },
      { label: 'Done', action: 'done', wide: true, accent: true },
    ],
  ],
  upper: [
    ['!', '@', '#', '$', '%', '^', '&', '*', '(', ')'].map((c) => ({ label: c, action: 'char', value: c })),
    ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'].map((c) => ({ label: c, action: 'char', value: c })),
    ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', '_'].map((c) => ({ label: c, action: 'char', value: c })),
    [
      { label: 'Shift*', action: 'shift', wide: true, accent: true },
      ...['Z', 'X', 'C', 'V', 'B', 'N', 'M', ':'].map((c) => ({ label: c, action: 'char' as const, value: c })),
      { label: 'Bksp', action: 'bksp', wide: true },
    ],
    [
      { label: '123/@', action: 'symbols', wide: true },
      { label: 'TR', action: 'turkish' },
      { label: 'Space', action: 'space', wide: true },
      { label: 'Clear', action: 'clear' },
      { label: 'Done', action: 'done', wide: true, accent: true },
    ],
  ],
  symbols: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((c) => ({ label: c, action: 'char', value: c })),
    ['@', '#', '$', '%', '&', '*', '(', ')', '_', '-'].map((c) => ({ label: c, action: 'char', value: c })),
    ['+', '=', '/', ':', ';', '.', ',', '?', '!', '"'].map((c) => ({ label: c, action: 'char', value: c })),
    [
      { label: 'ABC', action: 'shift', wide: true },
      ...["'", '[', ']', '{', '}', '\\', '|', '~'].map((c) => ({ label: c, action: 'char' as const, value: c })),
      { label: 'Bksp', action: 'bksp', wide: true },
    ],
    [
      { label: 'ABC', action: 'symbols', wide: true, accent: true },
      { label: 'TR', action: 'turkish' },
      { label: 'Space', action: 'space', wide: true },
      { label: 'Clear', action: 'clear' },
      { label: 'Done', action: 'done', wide: true, accent: true },
    ],
  ],
  turkish: [
    ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'].map((c) => ({ label: c, action: 'char', value: c })),
    ['\u011f', '\u00fc', '\u015f', '\u0131', '\u00f6', '\u00e7', 'q', 'w', 'x', '@'].map((c) => ({ label: c, action: 'char', value: c })),
    ['\u011e', '\u00dc', '\u015e', '\u0130', '\u00d6', '\u00c7', 'a', 'e', 'i', 'o'].map((c) => ({ label: c, action: 'char', value: c })),
    [
      { label: 'ABC', action: 'shift', wide: true },
      ...['u', 's', 'g', 'c', 'n', 'r', 't', '.'].map((c) => ({ label: c, action: 'char' as const, value: c })),
      { label: 'Bksp', action: 'bksp', wide: true },
    ],
    [
      { label: '123/@', action: 'symbols', wide: true },
      { label: 'TR*', action: 'turkish', accent: true },
      { label: 'Space', action: 'space', wide: true },
      { label: 'Clear', action: 'clear' },
      { label: 'Done', action: 'done', wide: true, accent: true },
    ],
  ],
};

export interface OskOpenOptions {
  title?: string;
  onSubmit?: (value: string) => void;
}

export class BigPictureOsk {
  private root: HTMLElement | null = null;
  private titleEl: HTMLElement | null = null;
  private previewEl: HTMLElement | null = null;
  private gridEl: HTMLElement | null = null;

  private target: HTMLInputElement | HTMLTextAreaElement | null = null;
  private onSubmit: ((val: string) => void) | null = null;
  private initialValue = '';
  private caret = 0;
  private layer: OskLayer = 'lower';
  private row = 1;
  private col = 0;
  private lastStickMoveMs = 0;
  private openFlag = false;

  public isOpen(): boolean {
    return this.openFlag;
  }

  private ensureMounted(): void {
    if (this.root) return;
    const lang = detectDefaultLang();
    const backdrop = document.createElement('div');
    backdrop.className = 'bp-osk-backdrop hidden';
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-label', tr(lang, 'oskTitle'));
    backdrop.innerHTML = `
      <div class="bp-osk">
        <div class="bp-osk-head">
          <span class="bp-osk-title">${tr(lang, 'oskTitle')}</span>
          <button type="button" class="bp-osk-close" data-osk-close="1" aria-label="${tr(lang, 'hpdClose')}">Esc</button>
        </div>
        <div class="bp-osk-preview" aria-live="polite"></div>
        <div class="bp-osk-grid"></div>
        <div class="bp-osk-legend">
          <span><b>D-Pad</b> ${tr(lang, 'oskLegendMove')}</span>
          <span><b>A</b> ${tr(lang, 'oskLegendType')}</span>
          <span><b>X</b> ${tr(lang, 'oskLegendBksp')}</span>
          <span><b>Y</b> ${tr(lang, 'oskLegendSpace')}</span>
          <span><b>L1/R1</b> ${tr(lang, 'oskLegendCursor')}</span>
          <span><b>L2</b> ${tr(lang, 'oskLegendShift')}</span>
          <span><b>R2</b> ${tr(lang, 'oskLegendSym')}</span>
          <span><b>Start</b> ${tr(lang, 'oskLegendDone')}</span>
          <span><b>B</b> ${tr(lang, 'oskLegendCancel')}</span>
        </div>
      </div>
    `;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) this.close(false);
    });
    backdrop.querySelector('[data-osk-close]')?.addEventListener('click', () => this.close(false));
    document.body.appendChild(backdrop);

    this.root = backdrop;
    this.titleEl = backdrop.querySelector('.bp-osk-title');
    this.previewEl = backdrop.querySelector('.bp-osk-preview');
    this.gridEl = backdrop.querySelector('.bp-osk-grid');
  }

  private onWindowKey = (e: KeyboardEvent): void => {
    if (!this.openFlag) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      this.close(false);
    } else if (e.key === 'Enter' && !(this.target instanceof HTMLTextAreaElement)) {
      e.preventDefault();
      e.stopPropagation();
      this.close(true);
    }
  };

  public open(target: HTMLInputElement | HTMLTextAreaElement, opts?: OskOpenOptions): void {
    this.ensureMounted();
    const lang = detectDefaultLang();
    if (this.root) {
      this.root.setAttribute('aria-label', tr(lang, 'oskTitle'));
      const leg = this.root.querySelector('.bp-osk-legend');
      if (leg) {
        leg.innerHTML = `
          <span><b>D-Pad</b> ${tr(lang, 'oskLegendMove')}</span>
          <span><b>A</b> ${tr(lang, 'oskLegendType')}</span>
          <span><b>X</b> ${tr(lang, 'oskLegendBksp')}</span>
          <span><b>Y</b> ${tr(lang, 'oskLegendSpace')}</span>
          <span><b>L1/R1</b> ${tr(lang, 'oskLegendCursor')}</span>
          <span><b>L2</b> ${tr(lang, 'oskLegendShift')}</span>
          <span><b>R2</b> ${tr(lang, 'oskLegendSym')}</span>
          <span><b>Start</b> ${tr(lang, 'oskLegendDone')}</span>
          <span><b>B</b> ${tr(lang, 'oskLegendCancel')}</span>
        `;
      }
    }
    this.target = target;
    this.onSubmit = opts?.onSubmit || null;
    this.initialValue = target.value || '';
    this.caret = this.initialValue.length;
    this.layer = 'lower';
    this.row = 1;
    this.col = 0;
    this.openFlag = true;
    this.lastStickMoveMs = performance.now();

    const lbl =
      opts?.title ||
      target.getAttribute('placeholder') ||
      target.getAttribute('aria-label') ||
      target.closest('.field')?.querySelector('label')?.textContent?.trim() ||
      'Enter text';
    if (this.titleEl) this.titleEl.textContent = lbl;

    this.root?.classList.remove('hidden');
    this.render();
    window.addEventListener('keydown', this.onWindowKey, true);
  }

  public close(confirm: boolean): void {
    if (!this.openFlag) return;
    const tgt = this.target;
    const cb = this.onSubmit;
    if (tgt) {
      if (!confirm) {
        tgt.value = this.initialValue;
        tgt.dispatchEvent(new Event('input', { bubbles: true }));
      } else {
        tgt.dispatchEvent(new Event('change', { bubbles: true }));
        cb?.(tgt.value);
      }
      try {
        tgt.focus({ preventScroll: true });
      } catch {}
    }
    this.openFlag = false;
    this.target = null;
    this.onSubmit = null;
    this.root?.classList.add('hidden');
    window.removeEventListener('keydown', this.onWindowKey, true);
  }

  private getRows(): OskKeyDef[][] {
    return ROWS_BY_LAYER[this.layer];
  }

  private updateTargetValue(next: string, nextCaret: number): void {
    if (!this.target) return;
    this.target.value = next;
    this.caret = Math.max(0, Math.min(next.length, nextCaret));
    try {
      if (this.target.type !== 'search' && this.target.type !== 'email' && this.target.type !== 'number') {
        this.target.setSelectionRange(this.caret, this.caret);
      }
    } catch {}
    this.target.dispatchEvent(new Event('input', { bubbles: true }));
    this.renderPreview();
  }

  private insertText(text: string): void {
    if (!this.target) return;
    const v = this.target.value || '';
    const next = v.slice(0, this.caret) + text + v.slice(this.caret);
    this.updateTargetValue(next, this.caret + text.length);
  }

  private backspace(): void {
    if (!this.target || this.caret <= 0) return;
    const v = this.target.value || '';
    const next = v.slice(0, this.caret - 1) + v.slice(this.caret);
    this.updateTargetValue(next, this.caret - 1);
  }

  private executeKey(key: OskKeyDef): 'select' | 'tab' {
    switch (key.action) {
      case 'char':
        if (key.value) this.insertText(key.value);
        return 'select';
      case 'space':
        this.insertText(' ');
        return 'select';
      case 'bksp':
        this.backspace();
        return 'select';
      case 'clear':
        this.updateTargetValue('', 0);
        return 'select';
      case 'shift':
        this.layer = this.layer === 'upper' ? 'lower' : 'upper';
        this.clampCursor();
        this.render();
        return 'tab';
      case 'symbols':
        this.layer = this.layer === 'symbols' ? 'lower' : 'symbols';
        this.clampCursor();
        this.render();
        return 'tab';
      case 'turkish':
        this.layer = this.layer === 'turkish' ? 'lower' : 'turkish';
        this.clampCursor();
        this.render();
        return 'tab';
      case 'done':
        this.close(true);
        return 'select';
    }
  }

  private clampCursor(): void {
    const rows = this.getRows();
    this.row = Math.max(0, Math.min(rows.length - 1, this.row));
    this.col = Math.max(0, Math.min(rows[this.row].length - 1, this.col));
  }

  private renderPreview(): void {
    if (!this.previewEl || !this.target) return;
    const raw = this.target.value || '';
    const masked = this.target.type === 'password';
    const disp = masked ? '\u2022'.repeat(raw.length) : raw;
    const left = disp.slice(0, this.caret);
    const right = disp.slice(this.caret);

    this.previewEl.innerHTML = '';
    const lSpan = document.createElement('span');
    lSpan.textContent = left;
    const caretEl = document.createElement('span');
    caretEl.className = 'bp-osk-caret';
    const rSpan = document.createElement('span');
    rSpan.textContent = right;
    if (!raw.length) {
      const ph = document.createElement('span');
      ph.className = 'bp-osk-ph';
      ph.textContent = this.target.placeholder || '';
      this.previewEl.append(caretEl, ph);
    } else {
      this.previewEl.append(lSpan, caretEl, rSpan);
    }
  }

  private render(): void {
    this.renderPreview();
    if (!this.gridEl) return;
    this.gridEl.innerHTML = '';
    const rows = this.getRows();
    rows.forEach((r, ri) => {
      const rowEl = document.createElement('div');
      rowEl.className = 'bp-osk-row';
      r.forEach((k, ci) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'bp-osk-key';
        if (k.wide) btn.classList.add('wide');
        if (k.accent) btn.classList.add('accent');
        if (ri === this.row && ci === this.col) btn.classList.add('focused');
        btn.textContent = k.label;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.row = ri;
          this.col = ci;
          this.executeKey(k);
          if (this.openFlag) this.render();
        });
        rowEl.appendChild(btn);
      });
      this.gridEl!.appendChild(rowEl);
    });
  }

  public stepGamepad(
    rawPad: Gamepad,
    prevButtons: Set<number>,
    now: number
  ): { handled: boolean; sfx?: 'move' | 'select' | 'back' | 'tab' } {
    if (!this.openFlag) return { handled: false };
    const pad = normalizeGamepad(rawPad);
    const down = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
    const just = (idx: number) => down(idx) && !prevButtons.has(idx);

    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    let stickDir: 'up' | 'down' | 'left' | 'right' | null = null;
    if (now - this.lastStickMoveMs > 165) {
      if (ay < -0.58) stickDir = 'up';
      else if (ay > 0.58) stickDir = 'down';
      else if (ax < -0.58) stickDir = 'left';
      else if (ax > 0.58) stickDir = 'right';
      if (stickDir) this.lastStickMoveMs = now;
    }

    const rows = this.getRows();
    if (just(12) || stickDir === 'up') {
      this.row = (this.row - 1 + rows.length) % rows.length;
      this.clampCursor();
      this.render();
      return { handled: true, sfx: 'move' };
    }
    if (just(13) || stickDir === 'down') {
      this.row = (this.row + 1) % rows.length;
      this.clampCursor();
      this.render();
      return { handled: true, sfx: 'move' };
    }
    if (just(14) || stickDir === 'left') {
      const len = rows[this.row].length;
      this.col = (this.col - 1 + len) % len;
      this.render();
      return { handled: true, sfx: 'move' };
    }
    if (just(15) || stickDir === 'right') {
      const len = rows[this.row].length;
      this.col = (this.col + 1) % len;
      this.render();
      return { handled: true, sfx: 'move' };
    }
    // A / Cross -> activate key
    if (just(0)) {
      const key = rows[this.row]?.[this.col];
      if (key) {
        const sfx = this.executeKey(key);
        if (this.openFlag) this.render();
        return { handled: true, sfx };
      }
    }
    // B / Circle -> Cancel
    if (just(1)) {
      this.close(false);
      return { handled: true, sfx: 'back' };
    }
    // X / Square -> Backspace
    if (just(2)) {
      this.backspace();
      return { handled: true, sfx: 'select' };
    }
    // Y / Triangle -> Space
    if (just(3)) {
      this.insertText(' ');
      return { handled: true, sfx: 'select' };
    }
    // L1 / R1 -> Move caret left/right
    if (just(4)) {
      this.caret = Math.max(0, this.caret - 1);
      this.renderPreview();
      return { handled: true, sfx: 'move' };
    }
    if (just(5)) {
      const maxLen = this.target?.value.length || 0;
      this.caret = Math.min(maxLen, this.caret + 1);
      this.renderPreview();
      return { handled: true, sfx: 'move' };
    }
    // L2 -> Shift
    if (just(6)) {
      this.layer = this.layer === 'upper' ? 'lower' : 'upper';
      this.clampCursor();
      this.render();
      return { handled: true, sfx: 'tab' };
    }
    // R2 -> Symbols
    if (just(7)) {
      this.layer = this.layer === 'symbols' ? 'lower' : 'symbols';
      this.clampCursor();
      this.render();
      return { handled: true, sfx: 'tab' };
    }
    // Start -> Confirm / Done
    if (just(9)) {
      this.close(true);
      return { handled: true, sfx: 'select' };
    }

    return { handled: true };
  }
}

export const bigPictureOsk = new BigPictureOsk();
