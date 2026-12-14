/**
 * Console-Grade Gamepad Controller Navigator for Settings Menu
 * Works identically inside embedded Big Picture Settings AND Desktop <dialog id="settings">.
 *
 * Zones:
 * - 'rail'  : Left category rail (.ps-rail [data-tab])
 * - 'panel' : Controls inside the active panel (.panel.active)
 */

import { normalizeGamepad } from '../input/gamepad-normalizer';

export interface SettingsGamepadResult {
  handled: boolean;
  shouldCloseSettings?: boolean;
  cycleBpTab?: 1 | -1;
  sfx?: 'move' | 'select' | 'back' | 'tab';
}

export class SettingsGamepadNavigator {
  private zone: 'rail' | 'panel' = 'rail';
  private panelIdx = 0;
  private lastStickMoveMs = 0;
  private lastFocusEl: HTMLElement | null = null;

  public reset(): void {
    this.zone = 'rail';
    this.panelIdx = 0;
    this.clearHighlight();
  }

  public clearHighlight(): void {
    if (this.lastFocusEl) {
      this.lastFocusEl.classList.remove('gp-focus');
      this.lastFocusEl = null;
    }
    document.querySelectorAll('.gp-focus').forEach((el) => el.classList.remove('gp-focus'));
  }

  private getRoot(): HTMLElement | null {
    const embedded = document.querySelector<HTMLElement>('#bp-settings-host:not(.hidden) .ps-dlg');
    if (embedded) return embedded;
    const dlg = document.querySelector<HTMLDialogElement>('dialog#settings[open]');
    return dlg ? dlg.querySelector<HTMLElement>('.ps-dlg') || dlg : null;
  }

  private getRailTabs(root: HTMLElement): HTMLButtonElement[] {
    return Array.from(root.querySelectorAll<HTMLButtonElement>('.ps-rail [data-tab]')).filter(
      (el) => el.offsetParent !== null && !el.disabled
    );
  }

  private getPanelControls(root: HTMLElement): HTMLElement[] {
    const panel = root.querySelector<HTMLElement>('.panel.active');
    if (!panel) return [];
    const raw = Array.from(
      panel.querySelectorAll<HTMLElement>(
        'button:not([disabled]):not(.hidden), input:not([type="hidden"]):not([disabled]):not(.hidden), select:not([disabled]):not(.hidden), textarea:not([disabled]):not(.hidden)'
      )
    );
    return raw.filter((el) => {
      if (el.closest('.hidden')) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  private highlight(el: HTMLElement | null): void {
    if (this.lastFocusEl && this.lastFocusEl !== el) {
      this.lastFocusEl.classList.remove('gp-focus');
    }
    this.lastFocusEl = el;
    if (el) {
      el.classList.add('gp-focus');
      try {
        el.focus({ preventScroll: true });
      } catch {}
      try {
        el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
      } catch {}
    }
  }

  public step(
    rawPad: Gamepad,
    prevButtons: Set<number>,
    now: number,
    isEmbeddedInBp: boolean
  ): SettingsGamepadResult {
    const pad = normalizeGamepad(rawPad);
    const root = this.getRoot();
    if (!root) return { handled: false };

    const down = (idx: number) => Boolean(pad.buttons[idx]?.pressed);
    const just = (idx: number) => down(idx) && !prevButtons.has(idx);

    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    let stickDir: 'up' | 'down' | 'left' | 'right' | null = null;
    if (now - this.lastStickMoveMs > 185) {
      if (ay < -0.58) stickDir = 'up';
      else if (ay > 0.58) stickDir = 'down';
      else if (ax < -0.58) stickDir = 'left';
      else if (ax > 0.58) stickDir = 'right';
      if (stickDir) this.lastStickMoveMs = now;
    }

    const goUp = just(12) || stickDir === 'up';
    const goDown = just(13) || stickDir === 'down';
    const goLeft = just(14) || stickDir === 'left';
    const goRight = just(15) || stickDir === 'right';
    const pressA = just(0);
    const pressB = just(1);
    const pressLB = just(4);
    const pressRB = just(5);

    // L1 / R1: switch Big Picture tabs (embedded) OR switch Settings rail tabs (desktop)
    if (pressLB || pressRB) {
      if (isEmbeddedInBp) {
        this.clearHighlight();
        return { handled: true, cycleBpTab: pressRB ? 1 : -1 };
      }
      const tabs = this.getRailTabs(root);
      const cur = tabs.findIndex((t) => t.classList.contains('active'));
      if (tabs.length) {
        const next = (cur + (pressRB ? 1 : -1) + tabs.length) % tabs.length;
        tabs[next]?.click();
        this.zone = 'rail';
        this.panelIdx = 0;
        this.highlight(tabs[next]);
        return { handled: true, sfx: 'tab' };
      }
    }

    const tabs = this.getRailTabs(root);
    const controls = this.getPanelControls(root);

    if (this.zone === 'rail') {
      if (goUp || goDown) {
        const cur = Math.max(0, tabs.findIndex((t) => t.classList.contains('active')));
        if (tabs.length) {
          const next = (cur + (goDown ? 1 : -1) + tabs.length) % tabs.length;
          tabs[next]?.click();
          this.panelIdx = 0;
          this.highlight(tabs[next]);
          return { handled: true, sfx: 'move' };
        }
      }
      if (goRight || pressA) {
        if (controls.length > 0) {
          this.zone = 'panel';
          this.panelIdx = Math.min(this.panelIdx, controls.length - 1);
          this.highlight(controls[this.panelIdx]);
          return { handled: true, sfx: 'select' };
        }
      }
      if (pressB) {
        this.clearHighlight();
        return { handled: true, shouldCloseSettings: true, sfx: 'back' };
      }
      return { handled: true };
    }

    // Panel Zone
    if (controls.length === 0) {
      this.zone = 'rail';
      const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
      this.highlight(activeTab);
      return { handled: true };
    }

    if (this.panelIdx >= controls.length) this.panelIdx = controls.length - 1;
    const curEl = controls[this.panelIdx];

    if (goUp || goDown) {
      this.panelIdx = (this.panelIdx + (goDown ? 1 : -1) + controls.length) % controls.length;
      this.highlight(controls[this.panelIdx]);
      return { handled: true, sfx: 'move' };
    }

    if (pressB) {
      this.zone = 'rail';
      const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
      this.highlight(activeTab);
      return { handled: true, sfx: 'back' };
    }

    if (goLeft || goRight) {
      if (curEl instanceof HTMLInputElement && curEl.type === 'range') {
        const min = Number(curEl.min || 0);
        const max = Number(curEl.max || 100);
        const rawStep = Number(curEl.step || 0);
        const step = rawStep > 0 ? rawStep : Math.max(1, Math.round((max - min) / 20));
        const nextVal = Math.max(min, Math.min(max, Number(curEl.value) + (goRight ? step : -step)));
        curEl.value = String(nextVal);
        curEl.dispatchEvent(new Event('input', { bubbles: true }));
        curEl.dispatchEvent(new Event('change', { bubbles: true }));
        this.highlight(curEl);
        return { handled: true, sfx: 'move' };
      }
      if (curEl instanceof HTMLSelectElement) {
        if (curEl.options.length > 0) {
          curEl.selectedIndex = (curEl.selectedIndex + (goRight ? 1 : -1) + curEl.options.length) % curEl.options.length;
          curEl.dispatchEvent(new Event('change', { bubbles: true }));
          this.highlight(curEl);
          return { handled: true, sfx: 'move' };
        }
      }
      if (curEl instanceof HTMLInputElement && curEl.type === 'checkbox') {
        const target = goRight;
        if (curEl.checked !== target) {
          curEl.checked = target;
          curEl.dispatchEvent(new Event('change', { bubbles: true }));
          this.highlight(curEl);
          return { handled: true, sfx: 'select' };
        }
        if (goLeft) {
          this.zone = 'rail';
          const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
          this.highlight(activeTab);
          return { handled: true, sfx: 'back' };
        }
        return { handled: true };
      }
      // On buttons / inputs, Left returns smoothly to Left Rail
      if (goLeft) {
        this.zone = 'rail';
        const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
        this.highlight(activeTab);
        return { handled: true, sfx: 'back' };
      }
    }

    if (pressA && curEl) {
      if (curEl instanceof HTMLInputElement && curEl.type === 'checkbox') {
        curEl.checked = !curEl.checked;
        curEl.dispatchEvent(new Event('change', { bubbles: true }));
        this.highlight(curEl);
        return { handled: true, sfx: 'select' };
      }
      if (curEl instanceof HTMLSelectElement && curEl.options.length > 0) {
        curEl.selectedIndex = (curEl.selectedIndex + 1) % curEl.options.length;
        curEl.dispatchEvent(new Event('change', { bubbles: true }));
        this.highlight(curEl);
        return { handled: true, sfx: 'select' };
      }
      if (curEl instanceof HTMLButtonElement) {
        curEl.click();
        return { handled: true, sfx: 'select' };
      }
      if (curEl instanceof HTMLInputElement || curEl instanceof HTMLTextAreaElement) {
        curEl.focus();
        return { handled: true, sfx: 'select' };
      }
    }

    return { handled: true };
  }
}
