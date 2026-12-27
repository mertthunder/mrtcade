import { detectDefaultLang, tr } from '../i18n';
/**
 * Upgraded Ergonomic Flash / HTML5 Touch Controls for Android (v3.1.0).
 * - True 8-way slide D-Pad (continuous finger-angle tracking for smooth diagonals!)
 * - 5 tailored presets: Platformer (Arrows+ZX), WASD+Shooter, Arena/Fighting, Mouse/Trackpad, Mini Keyboard
 * - Ergonomic thumb-arc action cluster + quick Enter/Esc/Pause pills + LMB/RMB triggers
 * - Live Edit Mode: drag Left/Right clusters, adjust Scale & Opacity, or collapse to a tiny toggle pill
 * - Persists layout preferences per preset in localStorage
 */

export type FlashPresetId = 'arrows-zx' | 'wasd-space' | 'fighting' | 'mouse-only' | 'mini-kb';

export interface FlashTouchButtonDef {
  id: string;
  label: string;
  code: string;
  key: string;
  keyCode: number;
  accent?: boolean;
  wide?: boolean;
}

interface DpadSpec {
  up: { code: string; key: string; keyCode: number; lbl: string };
  down: { code: string; key: string; keyCode: number; lbl: string };
  left: { code: string; key: string; keyCode: number; lbl: string };
  right: { code: string; key: string; keyCode: number; lbl: string };
}

interface PresetConfig {
  label: string;
  dpad: DpadSpec | null;
  actions: FlashTouchButtonDef[];
  quickPills: FlashTouchButtonDef[];
}

const ARROWS_DPAD: DpadSpec = {
  up: { code: 'ArrowUp', key: 'ArrowUp', keyCode: 38, lbl: '▲' },
  down: { code: 'ArrowDown', key: 'ArrowDown', keyCode: 40, lbl: '▼' },
  left: { code: 'ArrowLeft', key: 'ArrowLeft', keyCode: 37, lbl: '◀' },
  right: { code: 'ArrowRight', key: 'ArrowRight', keyCode: 39, lbl: '▶' },
};

const WASD_DPAD: DpadSpec = {
  up: { code: 'KeyW', key: 'w', keyCode: 87, lbl: 'W' },
  down: { code: 'KeyS', key: 's', keyCode: 83, lbl: 'S' },
  left: { code: 'KeyA', key: 'a', keyCode: 65, lbl: 'A' },
  right: { code: 'KeyD', key: 'd', keyCode: 68, lbl: 'D' },
};

const PRESETS: Record<FlashPresetId, PresetConfig> = {
  'arrows-zx': {
    label: 'Platformer',
    dpad: ARROWS_DPAD,
    actions: [
      { id: 'z', label: 'Z', code: 'KeyZ', key: 'z', keyCode: 90, accent: true },
      { id: 'x', label: 'X', code: 'KeyX', key: 'x', keyCode: 88, accent: true },
      { id: 'c', label: 'C', code: 'KeyC', key: 'c', keyCode: 67 },
      { id: 'sp', label: 'SPACE', code: 'Space', key: ' ', keyCode: 32, wide: true },
    ],
    quickPills: [
      { id: 'ent', label: 'ENTER', code: 'Enter', key: 'Enter', keyCode: 13 },
      { id: 'p', label: 'P', code: 'KeyP', key: 'p', keyCode: 80 },
      { id: 'esc', label: 'ESC', code: 'Escape', key: 'Escape', keyCode: 27 },
    ],
  },
  'wasd-space': {
    label: 'WASD',
    dpad: WASD_DPAD,
    actions: [
      { id: 'sp', label: 'JMP', code: 'Space', key: ' ', keyCode: 32, accent: true },
      { id: 'e', label: 'E', code: 'KeyE', key: 'e', keyCode: 69, accent: true },
      { id: 'r', label: 'R', code: 'KeyR', key: 'r', keyCode: 82 },
      { id: 'q', label: 'Q', code: 'KeyQ', key: 'q', keyCode: 81 },
      { id: 'sh', label: 'SHIFT', code: 'ShiftLeft', key: 'Shift', keyCode: 16, wide: true },
      { id: 'f', label: 'F', code: 'KeyF', key: 'f', keyCode: 70 },
    ],
    quickPills: [
      { id: 'ent', label: 'ENTER', code: 'Enter', key: 'Enter', keyCode: 13 },
      { id: 'tab', label: 'TAB', code: 'Tab', key: 'Tab', keyCode: 9 },
      { id: 'esc', label: 'ESC', code: 'Escape', key: 'Escape', keyCode: 27 },
    ],
  },
  fighting: {
    label: 'Arena',
    dpad: ARROWS_DPAD,
    actions: [
      { id: 'a', label: 'A', code: 'KeyA', key: 'a', keyCode: 65 },
      { id: 's', label: 'S', code: 'KeyS', key: 's', keyCode: 83 },
      { id: 'd', label: 'D', code: 'KeyD', key: 'd', keyCode: 68 },
      { id: 'z', label: 'Z', code: 'KeyZ', key: 'z', keyCode: 90, accent: true },
      { id: 'x', label: 'X', code: 'KeyX', key: 'x', keyCode: 88, accent: true },
      { id: 'c', label: 'C', code: 'KeyC', key: 'c', keyCode: 67, accent: true },
    ],
    quickPills: [
      { id: 'sp', label: 'SPACE', code: 'Space', key: ' ', keyCode: 32 },
      { id: 'ent', label: 'START', code: 'Enter', key: 'Enter', keyCode: 13 },
      { id: 'esc', label: 'ESC', code: 'Escape', key: 'Escape', keyCode: 27 },
    ],
  },
  'mouse-only': {
    label: 'Mouse',
    dpad: null,
    actions: [
      { id: 'sp', label: 'SPACE', code: 'Space', key: ' ', keyCode: 32, wide: true },
      { id: 'ent', label: 'ENTER', code: 'Enter', key: 'Enter', keyCode: 13 },
    ],
    quickPills: [
      { id: 'p', label: 'P', code: 'KeyP', key: 'p', keyCode: 80 },
      { id: 'esc', label: 'ESC', code: 'Escape', key: 'Escape', keyCode: 27 },
    ],
  },
  'mini-kb': {
    label: 'Keys',
    dpad: null,
    actions: [
      { id: 'd1', label: '1', code: 'Digit1', key: '1', keyCode: 49 },
      { id: 'd2', label: '2', code: 'Digit2', key: '2', keyCode: 50 },
      { id: 'd3', label: '3', code: 'Digit3', key: '3', keyCode: 51 },
      { id: 'd4', label: '4', code: 'Digit4', key: '4', keyCode: 52 },
      { id: 'sp', label: 'SPACE', code: 'Space', key: ' ', keyCode: 32, wide: true, accent: true },
      { id: 'ent', label: 'ENTER', code: 'Enter', key: 'Enter', keyCode: 13, accent: true },
    ],
    quickPills: [
      { id: 'tab', label: 'TAB', code: 'Tab', key: 'Tab', keyCode: 9 },
      { id: 'p', label: 'P', code: 'KeyP', key: 'p', keyCode: 80 },
      { id: 'esc', label: 'ESC', code: 'Escape', key: 'Escape', keyCode: 27 },
    ],
  },
};

interface FlashLayoutPrefs {
  scale: number;
  opacity: number;
  leftOffset: { x: number; y: number };
  rightOffset: { x: number; y: number };
}

const PREFS_KEY = 'mrtcade.flashTouchPrefs.v2';

function loadPrefs(preset: FlashPresetId): FlashLayoutPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const all = JSON.parse(raw);
      if (all && all[preset]) {
        return {
          scale: Math.max(70, Math.min(135, Number(all[preset].scale) || 100)),
          opacity: Math.max(25, Math.min(100, Number(all[preset].opacity) || 78)),
          leftOffset: { x: Number(all[preset].leftOffset?.x) || 0, y: Number(all[preset].leftOffset?.y) || 0 },
          rightOffset: { x: Number(all[preset].rightOffset?.x) || 0, y: Number(all[preset].rightOffset?.y) || 0 },
        };
      }
    }
  } catch {}
  return { scale: 100, opacity: 78, leftOffset: { x: 0, y: 0 }, rightOffset: { x: 0, y: 0 } };
}

function savePrefs(preset: FlashPresetId, p: FlashLayoutPrefs): void {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    const all = raw ? JSON.parse(raw) : {};
    all[preset] = p;
    localStorage.setItem(PREFS_KEY, JSON.stringify(all));
  } catch {}
}

export interface FlashTouchCallbacks {
  onKey: (code: string, pressed: boolean, key: string, keyCode: number) => void;
}

export class FlashTouchControls {
  private root: HTMLElement | null = null;
  private hostEl: HTMLElement | null = null;
  private preset: FlashPresetId = 'arrows-zx';
  private cb: FlashTouchCallbacks;
  private hiddenInput: HTMLInputElement | null = null;
  private collapsed = false;
  private editMode = false;
  private heldKeys = new Map<string, { key: string; keyCode: number }>();

  constructor(cb: FlashTouchCallbacks) {
    this.cb = cb;
  }

  private setKey(code: string, pressed: boolean, key: string, keyCode: number): void {
    if (pressed) {
      if (this.heldKeys.has(code)) return;
      this.heldKeys.set(code, { key, keyCode });
      this.cb.onKey(code, true, key, keyCode);
      if (navigator.vibrate) try { navigator.vibrate(10); } catch {}
    } else {
      if (!this.heldKeys.has(code)) return;
      this.heldKeys.delete(code);
      this.cb.onKey(code, false, key, keyCode);
    }
  }

  private releaseAll(): void {
    for (const [code, meta] of this.heldKeys.entries()) {
      this.cb.onKey(code, false, meta.key, meta.keyCode);
    }
    this.heldKeys.clear();
  }

  public mount(container: HTMLElement, preset: FlashPresetId = 'arrows-zx'): void {
    this.unmount();
    this.hostEl = container;
    this.preset = PRESETS[preset] ? preset : 'arrows-zx';
    const cfg = PRESETS[this.preset];
    const prefs = loadPrefs(this.preset);

    const el = document.createElement('div');
    el.className = 'flash-touch-overlay' + (this.collapsed ? ' collapsed' : '') + (this.editMode ? ' editing' : '');
    el.style.setProperty('--ft-opacity', String(prefs.opacity / 100));
    el.style.setProperty('--ft-scale', String(prefs.scale / 100));

    const presetButtons = (Object.keys(PRESETS) as FlashPresetId[])
      .map((id) => `<button type="button" data-ft-preset="${id}" class="${id === this.preset ? 'on' : ''}">${PRESETS[id].label}</button>`)
      .join('');

    el.innerHTML = `
      <div class="ft-top-bar">
        ${presetButtons}
        <button type="button" data-ft-kbd="1">KB</button>
        <button type="button" data-ft-edit="1" class="${this.editMode ? 'on' : ''}">${tr(detectDefaultLang(), 'ftEdit')}</button>
        <button type="button" data-ft-hide="1">${tr(detectDefaultLang(), this.collapsed ? 'ftShowPad' : 'ftHide')}</button>
      </div>
      <div class="ft-edit-bar ${this.editMode ? '' : 'hidden'}">
        <label>${tr(detectDefaultLang(), 'ftScale')} <input type="range" min="70" max="135" value="${prefs.scale}" data-ft-scale="1" /></label>
        <label>${tr(detectDefaultLang(), 'ftOpacity')} <input type="range" min="25" max="100" value="${prefs.opacity}" data-ft-opacity="1" /></label>
        <button type="button" data-ft-reset="1">${tr(detectDefaultLang(), 'ftReset')}</button>
        <span>${tr(detectDefaultLang(), 'ftDragHint')}</span>
      </div>
      <div class="ft-quick-pills"></div>
      <div class="ft-cluster ft-left"></div>
      <div class="ft-cluster ft-right"></div>
    `;

    const kbInput = document.createElement('input');
    kbInput.type = 'text';
    kbInput.className = 'ft-hidden-input';
    kbInput.autocapitalize = 'none';
    kbInput.autocomplete = 'off';
    kbInput.addEventListener('keydown', (e) => {
      this.cb.onKey(e.code || e.key, true, e.key, e.keyCode || 0);
    });
    kbInput.addEventListener('keyup', (e) => {
      this.cb.onKey(e.code || e.key, false, e.key, e.keyCode || 0);
    });
    el.appendChild(kbInput);
    this.hiddenInput = kbInput;

    el.querySelectorAll<HTMLButtonElement>('[data-ft-preset]').forEach((b) => {
      b.addEventListener('click', (e) => {
        e.stopPropagation();
        this.collapsed = false;
        this.mount(container, (b.dataset.ftPreset as FlashPresetId) || 'arrows-zx');
      });
    });
    el.querySelector('[data-ft-kbd]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.hiddenInput?.focus();
    });
    el.querySelector('[data-ft-hide]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.collapsed = !this.collapsed;
      if (this.collapsed) this.releaseAll();
      this.mount(container, this.preset);
    });
    el.querySelector('[data-ft-edit]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      this.editMode = !this.editMode;
      this.collapsed = false;
      this.mount(container, this.preset);
    });
    el.querySelector<HTMLInputElement>('[data-ft-scale]')?.addEventListener('input', (e) => {
      prefs.scale = Number((e.target as HTMLInputElement).value) || 100;
      el.style.setProperty('--ft-scale', String(prefs.scale / 100));
      savePrefs(this.preset, prefs);
    });
    el.querySelector<HTMLInputElement>('[data-ft-opacity]')?.addEventListener('input', (e) => {
      prefs.opacity = Number((e.target as HTMLInputElement).value) || 78;
      el.style.setProperty('--ft-opacity', String(prefs.opacity / 100));
      savePrefs(this.preset, prefs);
    });
    el.querySelector('[data-ft-reset]')?.addEventListener('click', (e) => {
      e.stopPropagation();
      savePrefs(this.preset, { scale: 100, opacity: 78, leftOffset: { x: 0, y: 0 }, rightOffset: { x: 0, y: 0 } });
      this.mount(container, this.preset);
    });

    const leftBox = el.querySelector('.ft-left') as HTMLElement;
    const rightBox = el.querySelector('.ft-right') as HTMLElement;
    const pillsBox = el.querySelector('.ft-quick-pills') as HTMLElement;

    const applyOffsets = () => {
      leftBox.style.transform = `translate(${prefs.leftOffset.x}px, ${prefs.leftOffset.y}px) scale(var(--ft-scale, 1))`;
      rightBox.style.transform = `translate(${prefs.rightOffset.x}px, ${prefs.rightOffset.y}px) scale(var(--ft-scale, 1))`;
    };
    applyOffsets();

    const makeDraggable = (box: HTMLElement, which: 'leftOffset' | 'rightOffset') => {
      if (!this.editMode) return;
      let startX = 0, startY = 0, origX = 0, origY = 0, dragging = false;
      box.addEventListener('pointerdown', (ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        dragging = true;
        startX = ev.clientX;
        startY = ev.clientY;
        origX = prefs[which].x;
        origY = prefs[which].y;
        box.setPointerCapture?.(ev.pointerId);
      });
      box.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        prefs[which].x = Math.round(Math.max(-120, Math.min(180, origX + (ev.clientX - startX))));
        prefs[which].y = Math.round(Math.max(-180, Math.min(80, origY + (ev.clientY - startY))));
        applyOffsets();
      });
      const done = () => {
        if (!dragging) return;
        dragging = false;
        savePrefs(this.preset, prefs);
      };
      box.addEventListener('pointerup', done);
      box.addEventListener('pointercancel', done);
    };
    makeDraggable(leftBox, 'leftOffset');
    makeDraggable(rightBox, 'rightOffset');

    // Quick utility pills (Enter / Pause / Esc)
    for (const def of cfg.quickPills) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ft-pill-btn';
      btn.textContent = def.label;
      const down = (ev: Event) => {
        if (this.editMode) return;
        ev.preventDefault();
        ev.stopPropagation();
        btn.classList.add('active');
        this.setKey(def.code, true, def.key, def.keyCode);
      };
      const up = (ev: Event) => {
        ev.preventDefault();
        ev.stopPropagation();
        btn.classList.remove('active');
        this.setKey(def.code, false, def.key, def.keyCode);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('pointerleave', up);
      pillsBox.appendChild(btn);
    }

    // Left: True 8-way slide D-Pad (supports continuous thumb sliding & diagonals!)
    if (cfg.dpad) {
      const dp = cfg.dpad;
      const pad = document.createElement('div');
      pad.className = 'ft-dpad-cross';
      pad.innerHTML = `
        <span class="ft-dp-arm ft-dp-u">${dp.up.lbl}</span>
        <span class="ft-dp-arm ft-dp-r">${dp.right.lbl}</span>
        <span class="ft-dp-arm ft-dp-d">${dp.down.lbl}</span>
        <span class="ft-dp-arm ft-dp-l">${dp.left.lbl}</span>
        <span class="ft-dp-hub"></span>
      `;
      const armU = pad.querySelector('.ft-dp-u') as HTMLElement;
      const armR = pad.querySelector('.ft-dp-r') as HTMLElement;
      const armD = pad.querySelector('.ft-dp-d') as HTMLElement;
      const armL = pad.querySelector('.ft-dp-l') as HTMLElement;
      let activePid: number | null = null;

      const updateDir = (clientX: number, clientY: number) => {
        const rect = pad.getBoundingClientRect();
        const dx = clientX - (rect.left + rect.width / 2);
        const dy = clientY - (rect.top + rect.height / 2);
        const dist = Math.hypot(dx, dy);
        const dead = rect.width * 0.12;
        let u = false, d = false, l = false, r = false;
        if (dist > dead) {
          const deg = (Math.atan2(dy, dx) * 180) / Math.PI; // -180..180
          r = deg > -67.5 && deg < 67.5;
          d = deg > 22.5 && deg < 157.5;
          l = deg > 112.5 || deg < -112.5;
          u = deg < -22.5 && deg > -157.5;
        }
        armU.classList.toggle('active', u);
        armD.classList.toggle('active', d);
        armL.classList.toggle('active', l);
        armR.classList.toggle('active', r);
        this.setKey(dp.up.code, u, dp.up.key, dp.up.keyCode);
        this.setKey(dp.down.code, d, dp.down.key, dp.down.keyCode);
        this.setKey(dp.left.code, l, dp.left.key, dp.left.keyCode);
        this.setKey(dp.right.code, r, dp.right.key, dp.right.keyCode);
      };

      const clearDir = () => {
        activePid = null;
        armU.classList.remove('active');
        armD.classList.remove('active');
        armL.classList.remove('active');
        armR.classList.remove('active');
        this.setKey(dp.up.code, false, dp.up.key, dp.up.keyCode);
        this.setKey(dp.down.code, false, dp.down.key, dp.down.keyCode);
        this.setKey(dp.left.code, false, dp.left.key, dp.left.keyCode);
        this.setKey(dp.right.code, false, dp.right.key, dp.right.keyCode);
      };

      pad.addEventListener('pointerdown', (ev) => {
        if (this.editMode) return;
        ev.preventDefault();
        ev.stopPropagation();
        activePid = ev.pointerId;
        pad.setPointerCapture?.(ev.pointerId);
        updateDir(ev.clientX, ev.clientY);
      });
      pad.addEventListener('pointermove', (ev) => {
        if (activePid !== ev.pointerId) return;
        ev.preventDefault();
        updateDir(ev.clientX, ev.clientY);
      });
      pad.addEventListener('pointerup', (ev) => {
        if (activePid === ev.pointerId) clearDir();
      });
      pad.addEventListener('pointercancel', (ev) => {
        if (activePid === ev.pointerId) clearDir();
      });
      leftBox.appendChild(pad);
    }

    // Right: Ergonomic thumb-arc action buttons
    for (const def of cfg.actions) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ft-btn' + (def.accent ? ' accent' : '') + (def.wide ? ' wide' : '');
      btn.textContent = def.label;
      const down = (ev: PointerEvent) => {
        if (this.editMode) return;
        ev.preventDefault();
        ev.stopPropagation();
        btn.setPointerCapture?.(ev.pointerId);
        btn.classList.add('active');
        this.setKey(def.code, true, def.key, def.keyCode);
      };
      const up = (ev: PointerEvent) => {
        ev.preventDefault();
        ev.stopPropagation();
        btn.classList.remove('active');
        this.setKey(def.code, false, def.key, def.keyCode);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      rightBox.appendChild(btn);
    }

    container.appendChild(el);
    this.root = el;
  }

  public isCollapsed(): boolean {
    return this.collapsed;
  }

  public setCollapsed(collapsed: boolean): void {
    this.collapsed = Boolean(collapsed);
    if (this.collapsed) this.releaseAll();
    if (this.hostEl) {
      this.mount(this.hostEl, this.preset);
    }
  }

  public toggleCollapsed(): boolean {
    this.setCollapsed(!this.collapsed);
    return this.collapsed;
  }

  public getPreset(): FlashPresetId {
    return this.preset;
  }

  public unmount(): void {
    this.releaseAll();
    if (this.root) {
      this.root.remove();
      this.root = null;
      this.hiddenInput = null;
    }
    this.hostEl = null;
  }
}
