/**
 * Console-Grade Gamepad Controller Navigator for Settings Menu
 * Works identically inside embedded Big Picture Settings AND Desktop <dialog id="settings">.
 *
 * Zones:
 * - 'search' : Universal Settings Search input at top (#settings-search-input)
 * - 'rail'   : Left category rail (.ps-rail [data-tab])
 * - 'panel'  : Controls inside the active panel (.panel.active) or search hits
 *
 * Scrolling & Speed:
 * - Hold D-Pad Up/Down or Left Stick Up/Down for smooth repeat (260ms delay, 80ms cadence)
 * - Right Stick Up/Down continuously scrolls the detail pane smoothly
 * - L2 / R2 jump -5 / +5 controls inside the panel
 */

import { normalizeGamepad } from '../input/gamepad-normalizer';

export interface SettingsGamepadResult {
  handled: boolean;
  shouldCloseSettings?: boolean;
  cycleBpTab?: 1 | -1;
  sfx?: 'move' | 'select' | 'back' | 'tab';
}

export class SettingsGamepadNavigator {
  private zone: 'search' | 'rail' | 'panel' = 'rail';
  private panelIdx = 0;
  private holdDir: 'up' | 'down' | null = null;
  private holdStartedMs = 0;
  private lastRepeatMs = 0;
  private lastFocusEl: HTMLElement | null = null;
  public onOpenTextInput?: (el: HTMLInputElement | HTMLTextAreaElement) => void;

  public reset(): void {
    this.zone = 'rail';
    this.panelIdx = 0;
    this.holdDir = null;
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
    const panels = root.classList.contains('settings-search-active')
      ? Array.from(root.querySelectorAll<HTMLElement>('.panel.search-hit'))
      : Array.from(root.querySelectorAll<HTMLElement>('.panel.active'));
    if (!panels.length) return [];
    const raw: HTMLElement[] = [];
    for (const panel of panels) {
      raw.push(
        ...Array.from(
          panel.querySelectorAll<HTMLElement>(
            'button:not([disabled]):not(.hidden), input:not([type="hidden"]):not([disabled]):not(.hidden), select:not([disabled]):not(.hidden), textarea:not([disabled]):not(.hidden)'
          )
        )
      );
    }
    return raw.filter((el) => {
      if (el.closest('.hidden') || el.closest('.search-hide')) return false;
      const style = window.getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden') return false;
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    });
  }

  private resetDetailScroll(root: HTMLElement): void {
    const body = root.querySelector<HTMLElement>('.dlg-body.ps-content');
    if (body) body.scrollTop = 0;
  }

  private highlight(el: HTMLElement | null): void {
    if (this.lastFocusEl && this.lastFocusEl !== el) {
      this.lastFocusEl.classList.remove('gp-focus');
    }
    document.querySelectorAll('.ps-search-box.gp-focus').forEach((n) => n.classList.remove('gp-focus'));
    this.lastFocusEl = el;
    if (el) {
      el.classList.add('gp-focus');
      const searchBox = el.closest('.ps-search-box');
      if (searchBox) searchBox.classList.add('gp-focus');
      try {
        el.focus({ preventScroll: true });
      } catch {}
      try {
        const scrollTarget =
          (el.closest('.field') as HTMLElement | null) ||
          (el.closest('.pc-core-box') as HTMLElement | null) ||
          el;
        scrollTarget.scrollIntoView({ block: 'center', behavior: 'auto' });
      } catch {}
    }
  }

  private stepVerticalHold(
    dirNow: 'up' | 'down' | null,
    freshUp: boolean,
    freshDown: boolean,
    now: number
  ): { dir: 'up' | 'down' | null; isRepeat: boolean } {
    if (freshUp) {
      this.holdDir = 'up';
      this.holdStartedMs = now;
      this.lastRepeatMs = now;
      return { dir: 'up', isRepeat: false };
    }
    if (freshDown) {
      this.holdDir = 'down';
      this.holdStartedMs = now;
      this.lastRepeatMs = now;
      return { dir: 'down', isRepeat: false };
    }
    if (!dirNow) {
      this.holdDir = null;
      return { dir: null, isRepeat: false };
    }
    if (this.holdDir !== dirNow) {
      this.holdDir = dirNow;
      this.holdStartedMs = now;
      this.lastRepeatMs = now;
      return { dir: dirNow, isRepeat: false };
    }
    if (now - this.holdStartedMs >= 260 && now - this.lastRepeatMs >= 80) {
      this.lastRepeatMs = now;
      return { dir: dirNow, isRepeat: true };
    }
    return { dir: null, isRepeat: false };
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

    // Right analog stick continuous smooth scroll for detail pane
    const ry = pad.axes[3] || 0;
    if (Math.abs(ry) > 0.22) {
      const body = root.querySelector<HTMLElement>('.dlg-body.ps-content');
      if (body) body.scrollTop += Math.round(ry * 18);
    }

    const ax = pad.axes[0] || 0;
    const ay = pad.axes[1] || 0;
    const dpadVert: 'up' | 'down' | null = down(12) ? 'up' : down(13) ? 'down' : null;
    const stickVert: 'up' | 'down' | null = ay < -0.58 ? 'up' : ay > 0.58 ? 'down' : null;
    const vertHeld = dpadVert || stickVert;
    const vert = this.stepVerticalHold(vertHeld, just(12), just(13), now);

    const goUp = vert.dir === 'up';
    const goDown = vert.dir === 'down';
    const goLeft = just(14) || (!vertHeld && ax < -0.58 && now - this.lastRepeatMs > 190);
    const goRight = just(15) || (!vertHeld && ax > 0.58 && now - this.lastRepeatMs > 190);
    if ((goLeft || goRight) && !just(14) && !just(15)) {
      this.lastRepeatMs = now;
    }

    const pressA = just(0);
    const pressB = just(1);
    const pressY = just(3);
    const pressLB = just(4);
    const pressRB = just(5);
    const pressLT = just(6);
    const pressRT = just(7);

    const searchEl = root.querySelector<HTMLInputElement>('#settings-search-input');

    // Y / Triangle: jump straight into Universal Settings Search (+ OSK in Big Picture)
    if (pressY && searchEl) {
      this.zone = 'search';
      this.highlight(searchEl);
      if (isEmbeddedInBp && this.onOpenTextInput) {
        this.onOpenTextInput(searchEl);
      }
      return { handled: true, sfx: 'select' };
    }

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
        this.resetDetailScroll(root);
        this.highlight(tabs[next]);
        return { handled: true, sfx: 'tab' };
      }
    }

    const tabs = this.getRailTabs(root);
    const controls = this.getPanelControls(root);

    // Search Zone
    if (this.zone === 'search') {
      if (!searchEl) {
        this.zone = 'rail';
      } else {
        if (pressA) {
          if (isEmbeddedInBp && this.onOpenTextInput) {
            this.onOpenTextInput(searchEl);
          } else {
            searchEl.focus();
          }
          return { handled: true, sfx: 'select' };
        }
        if (goDown) {
          if (root.classList.contains('settings-search-active') && controls.length > 0) {
            this.zone = 'panel';
            this.panelIdx = 0;
            this.highlight(controls[0]);
            return { handled: true, sfx: 'move' };
          }
          this.zone = 'rail';
          const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
          this.highlight(activeTab);
          return { handled: true, sfx: 'move' };
        }
        if (pressB) {
          if (searchEl.value.trim().length > 0) {
            searchEl.value = '';
            searchEl.dispatchEvent(new Event('input', { bubbles: true }));
            return { handled: true, sfx: 'back' };
          }
          this.zone = 'rail';
          const activeTab = tabs.find((t) => t.classList.contains('active')) || tabs[0] || null;
          this.highlight(activeTab);
          return { handled: true, sfx: 'back' };
        }
        return { handled: true };
      }
    }

    // Left Rail Zone
    if (this.zone === 'rail') {
      if (goUp || goDown) {
        const cur = Math.max(0, tabs.findIndex((t) => t.classList.contains('active')));
        if (tabs.length) {
          if (goUp && cur === 0 && !vert.isRepeat && searchEl) {
            this.zone = 'search';
            this.highlight(searchEl);
            return { handled: true, sfx: 'move' };
          }
          let next: number;
          if (vert.isRepeat) {
            next = Math.max(0, Math.min(tabs.length - 1, cur + (goDown ? 1 : -1)));
          } else {
            next = (cur + (goDown ? 1 : -1) + tabs.length) % tabs.length;
          }
          if (next !== cur) {
            tabs[next]?.click();
            this.panelIdx = 0;
            this.resetDetailScroll(root);
            this.highlight(tabs[next]);
            return { handled: true, sfx: 'move' };
          }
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

    if (pressLT || pressRT) {
      const next = Math.max(0, Math.min(controls.length - 1, this.panelIdx + (pressRT ? 5 : -5)));
      if (next !== this.panelIdx) {
        this.panelIdx = next;
        this.highlight(controls[this.panelIdx]);
        return { handled: true, sfx: 'tab' };
      }
      return { handled: true };
    }

    if (goUp || goDown) {
      if (goUp && this.panelIdx === 0 && !vert.isRepeat && searchEl) {
        this.zone = 'search';
        this.highlight(searchEl);
        return { handled: true, sfx: 'move' };
      }
      let next: number;
      if (vert.isRepeat) {
        next = Math.max(0, Math.min(controls.length - 1, this.panelIdx + (goDown ? 1 : -1)));
      } else {
        next = (this.panelIdx + (goDown ? 1 : -1) + controls.length) % controls.length;
      }
      if (next !== this.panelIdx) {
        this.panelIdx = next;
        this.highlight(controls[this.panelIdx]);
        return { handled: true, sfx: 'move' };
      }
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
        if (
          isEmbeddedInBp &&
          this.onOpenTextInput &&
          (curEl instanceof HTMLTextAreaElement ||
            ['text', 'search', 'password', 'url', 'email'].includes(curEl.type || 'text'))
        ) {
          this.onOpenTextInput(curEl);
        } else {
          curEl.focus();
        }
        return { handled: true, sfx: 'select' };
      }
    }

    return { handled: true };
  }
}
