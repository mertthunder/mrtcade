import { RETRO_BUTTON } from '../types';
import { nativeGetGamepads } from '../cores/ps1-libretro-core';

export type BindingMap = Record<string, number>;
export type PadMap = Record<number, number>;

const KEY_STORAGE = 'mrtcade.keys.v1';
const PAD_STORAGE = 'mrtcade.pad.v1';

/** Her tuş için en fazla iki atama (birincil / ikincil) */
export const DEFAULT_KEY_MAP: BindingMap = {
  ArrowUp: RETRO_BUTTON.UP,
  KeyW: RETRO_BUTTON.UP,
  ArrowDown: RETRO_BUTTON.DOWN,
  KeyS: RETRO_BUTTON.DOWN,
  ArrowLeft: RETRO_BUTTON.LEFT,
  KeyA: RETRO_BUTTON.LEFT,
  ArrowRight: RETRO_BUTTON.RIGHT,
  KeyD: RETRO_BUTTON.RIGHT,
  KeyX: RETRO_BUTTON.A,
  Mouse0: RETRO_BUTTON.A,
  KeyZ: RETRO_BUTTON.B,
  Mouse2: RETRO_BUTTON.B,
  KeyV: RETRO_BUTTON.X,
  Mouse1: RETRO_BUTTON.X,
  KeyC: RETRO_BUTTON.Y,
  KeyQ: RETRO_BUTTON.L1,
  KeyE: RETRO_BUTTON.R1,
  Digit1: RETRO_BUTTON.L2,
  Digit2: RETRO_BUTTON.R2,
  Enter: RETRO_BUTTON.START,
  Space: RETRO_BUTTON.START,
  ShiftRight: RETRO_BUTTON.SELECT,
  Backspace: RETRO_BUTTON.SELECT,
};

/** W3C "standard" kol düzeni: düğme indeksi -> konsol tuşu */
export const DEFAULT_PAD_MAP: PadMap = {
  0: RETRO_BUTTON.B,
  1: RETRO_BUTTON.A,
  2: RETRO_BUTTON.Y,
  3: RETRO_BUTTON.X,
  4: RETRO_BUTTON.L1,
  5: RETRO_BUTTON.R1,
  6: RETRO_BUTTON.L2,
  7: RETRO_BUTTON.R2,
  8: RETRO_BUTTON.SELECT,
  9: RETRO_BUTTON.START,
  10: RETRO_BUTTON.L3,
  11: RETRO_BUTTON.R3,
  12: RETRO_BUTTON.UP,
  13: RETRO_BUTTON.DOWN,
  14: RETRO_BUTTON.LEFT,
  15: RETRO_BUTTON.RIGHT,
};

export const PAD_BUTTON_NAMES = [
  'A / ✕', 'B / ○', 'X / □', 'Y / △', 'LB / L1', 'RB / R1', 'LT / L2', 'RT / R2',
  'Back', 'Start', 'L3', 'R3', 'D-Pad ↑', 'D-Pad ↓', 'D-Pad ←', 'D-Pad →', 'Home',
];

export interface PadInfo {
  index: number;
  id: string;
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {
    // Yoksay
  }
  return fallback;
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Yoksay
  }
}

export function formatCodeLabel(code: string): string {
  const special: Record<string, string> = {
    Mouse0: 'Sol tık',
    Mouse1: 'Orta tık',
    Mouse2: 'Sağ tık',
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Space: 'Boşluk',
    Enter: 'Enter',
    ShiftLeft: 'Sol Shift',
    ShiftRight: 'Sağ Shift',
    ControlLeft: 'Sol Ctrl',
    ControlRight: 'Sağ Ctrl',
    AltLeft: 'Alt',
    Backspace: 'Geri',
    Tab: 'Tab',
  };
  if (special[code]) return special[code];
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return 'Num ' + code.slice(6);
  return code;
}

export class InputManager {
  private keyMap: BindingMap;
  private padMap: PadMap;

  private keyboardMask = 0;
  private heldCodes = new Set<string>();
  private mouseButtonMask = 0;
  private mouseSteerMask = 0;
  private virtualPadMask = 0;
  private wheelPulseMask = 0;
  private wheelTimeout: number | null = null;

  public mouseSteerEnabled = false;
  /** When true (Flash/HTML5 mode), disables Mouse0/Mouse2/Wheel -> RetroPad hijacking */
  public webGameMode = false;
  private deadzone = 0.35;
  private padIndex = -1;
  private analogAsDpad = true;

  private keyListener: ((code: string | null) => void) | null = null;
  private padListenRaf: number | null = null;

  constructor() {
    this.keyMap = readJson(KEY_STORAGE, { ...DEFAULT_KEY_MAP });
    this.padMap = readJson(PAD_STORAGE, { ...DEFAULT_PAD_MAP });
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
  }

  // ---------- Ayarlar ----------

  public configurePad(opts: { deadzone: number; padIndex: number; analogAsDpad: boolean }): void {
    this.deadzone = Math.max(0.05, Math.min(0.9, opts.deadzone));
    this.padIndex = opts.padIndex;
    this.analogAsDpad = opts.analogAsDpad;
  }

  public isKeyBound(code: string): boolean {
    return this.keyMap[code] !== undefined;
  }

  public getCodesForButton(bit: number): string[] {
    return Object.keys(this.keyMap).filter((code) => this.keyMap[code] === bit);
  }

  public rebindKey(bit: number, oldCode: string | undefined, newCode: string): void {
    if (oldCode && this.keyMap[oldCode] === bit) delete this.keyMap[oldCode];
    this.keyMap[newCode] = bit;
    writeJson(KEY_STORAGE, this.keyMap);
  }

  public resetKeys(): void {
    this.keyMap = { ...DEFAULT_KEY_MAP };
    writeJson(KEY_STORAGE, this.keyMap);
  }

  public getPadButtonForBit(bit: number): number | undefined {
    for (const [idx, mapped] of Object.entries(this.padMap)) {
      if (mapped === bit) return Number(idx);
    }
    return undefined;
  }

  /** Atamayı yapar; aynı tuşa bağlı eski düğmeyle yer değiştirir */
  public bindPadButton(index: number, bit: number): void {
    const previous = this.padMap[index];
    for (const key of Object.keys(this.padMap)) {
      const k = Number(key);
      if (k !== index && this.padMap[k] === bit) {
        if (previous !== undefined) this.padMap[k] = previous;
        else delete this.padMap[k];
      }
    }
    this.padMap[index] = bit;
    writeJson(PAD_STORAGE, this.padMap);
  }

  public resetPad(): void {
    this.padMap = { ...DEFAULT_PAD_MAP };
    writeJson(PAD_STORAGE, this.padMap);
  }

  // ---------- Atama dinleme ----------

  public listenForNextKey(cb: (code: string | null) => void): void {
    this.keyListener = cb;
  }

  public cancelListen(): void {
    this.keyListener = null;
    if (this.padListenRaf !== null) {
      cancelAnimationFrame(this.padListenRaf);
      this.padListenRaf = null;
    }
  }

  public listenForPadButton(cb: (index: number | null) => void, timeoutMs = 8000): void {
    this.cancelListen();
    let held = this.pressedPadButtons();
    const started = performance.now();

    const poll = () => {
      const now = this.pressedPadButtons();
      for (const idx of now) {
        if (!held.has(idx)) {
          this.padListenRaf = null;
          cb(idx);
          return;
        }
      }
      held = new Set([...held].filter((i) => now.has(i)));
      if (performance.now() - started > timeoutMs) {
        this.padListenRaf = null;
        cb(null);
        return;
      }
      this.padListenRaf = requestAnimationFrame(poll);
    };
    this.padListenRaf = requestAnimationFrame(poll);
  }

  private pressedPadButtons(): Set<number> {
    const set = new Set<number>();
    for (const pad of this.activePads()) {
      pad.buttons.forEach((b, i) => {
        if (b.pressed) set.add(i);
      });
    }
    return set;
  }

  // ---------- Fare ----------

  public attachCanvasMouseControls(surface: HTMLElement): void {
    surface.addEventListener('contextmenu', (e) => e.preventDefault());

    surface.addEventListener('mousedown', (e) => {
      if (this.webGameMode) return;
      const bit = this.keyMap[`Mouse${e.button}`];
      if (bit !== undefined) {
        e.preventDefault();
        this.mouseButtonMask |= bit;
      }
    });

    window.addEventListener('mouseup', (e) => {
      if (this.webGameMode) return;
      const bit = this.keyMap[`Mouse${e.button}`];
      if (bit !== undefined) this.mouseButtonMask &= ~bit;
    });

    surface.addEventListener('mousemove', (e) => {
      if (this.webGameMode || !this.mouseSteerEnabled) {
        this.mouseSteerMask = 0;
        return;
      }
      const rect = surface.getBoundingClientRect();
      const dx = e.clientX - (rect.left + rect.width / 2);
      const dy = e.clientY - (rect.top + rect.height / 2);
      const dead = Math.min(rect.width, rect.height) * 0.08;
      let mask = 0;
      if (dx < -dead) mask |= RETRO_BUTTON.LEFT;
      else if (dx > dead) mask |= RETRO_BUTTON.RIGHT;
      if (dy < -dead) mask |= RETRO_BUTTON.UP;
      else if (dy > dead) mask |= RETRO_BUTTON.DOWN;
      this.mouseSteerMask = mask;
    });

    surface.addEventListener('mouseleave', () => {
      this.mouseSteerMask = 0;
    });

    surface.addEventListener(
      'wheel',
      (e) => {
        if (this.webGameMode) return;
        e.preventDefault();
        this.wheelPulseMask |= e.deltaY < 0 ? RETRO_BUTTON.L1 : RETRO_BUTTON.R1;
        if (this.wheelTimeout !== null) clearTimeout(this.wheelTimeout);
        this.wheelTimeout = window.setTimeout(() => {
          this.wheelPulseMask = 0;
        }, 120);
      },
      { passive: false }
    );
  }

  // ---------- Klavye ----------

  private onKeyDown = (e: KeyboardEvent) => {
    if ((e as any).__mrtSynced) return;
    if (this.keyListener) {
      e.preventDefault();
      const cb = this.keyListener;
      this.keyListener = null;
      cb(e.code === 'Escape' ? null : e.code);
      return;
    }

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    this.heldCodes.add(e.code);
    const bit = this.keyMap[e.code];
    if (bit !== undefined) {
      e.preventDefault();
      this.keyboardMask |= bit;
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if ((e as any).__mrtSynced) return;
    this.heldCodes.delete(e.code);
    const bit = this.keyMap[e.code];
    if (bit !== undefined) this.keyboardMask &= ~bit;
  };

  private onBlur = () => {
    // Do NOT clear held keys when focus moves into our own game iframe (Flash/HTML5)!
    if (document.activeElement && document.activeElement.tagName === 'IFRAME') {
      return;
    }
    this.keyboardMask = 0;
    this.heldCodes.clear();
    this.mouseButtonMask = 0;
    this.mouseSteerMask = 0;
    this.virtualPadMask = 0;
  };

  public setVirtualButton(bit: number, pressed: boolean): void {
    if (pressed) this.virtualPadMask |= bit;
    else this.virtualPadMask &= ~bit;
  }

  /**
   * Tarayıcı oyunu iframe'i odaklandığında içerde basılan klavye tuşlarını
   * ana InputManager'a aktarır (böylece P2P senkronizasyon asla kopmaz).
   */
  public handleExternalKey(code: string, pressed: boolean): void {
    if (pressed) {
      this.heldCodes.add(code);
      const bit = this.keyMap[code];
      if (bit !== undefined) this.keyboardMask |= bit;
    } else {
      this.heldCodes.delete(code);
      const bit = this.keyMap[code];
      if (bit !== undefined) this.keyboardMask &= ~bit;
    }
  }

  // ---------- Kol ----------

  public getConnectedPads(): PadInfo[] {
    const list: PadInfo[] = [];
    try {
      for (const pad of nativeGetGamepads()) {
        if (!pad || !pad.connected || pad.id.includes('RetroP2P Virtual')) continue;
        list.push({ index: pad.index, id: pad.id });
      }
    } catch {
      // Yoksay
    }
    return list;
  }

  private activePads(): Gamepad[] {
    const pads: Gamepad[] = [];
    try {
      for (const pad of nativeGetGamepads()) {
        if (!pad || !pad.connected || pad.id.includes('RetroP2P Virtual')) continue;
        if (this.padIndex >= 0 && pad.index !== this.padIndex) continue;
        pads.push(pad);
      }
    } catch {
      // Yoksay
    }
    return pads;
  }

  public samplePhysicalGamepadMask(): number {
    let mask = 0;
    for (const pad of this.activePads()) {
      pad.buttons.forEach((b, i) => {
        if (b.pressed || b.value > 0.5) {
          const bit = this.padMap[i];
          if (bit !== undefined) mask |= bit;
        }
      });
      if (this.analogAsDpad && pad.axes.length >= 2) {
        const [x, y] = pad.axes;
        if (x < -this.deadzone) mask |= RETRO_BUTTON.LEFT;
        if (x > this.deadzone) mask |= RETRO_BUTTON.RIGHT;
        if (y < -this.deadzone) mask |= RETRO_BUTTON.UP;
        if (y > this.deadzone) mask |= RETRO_BUTTON.DOWN;
      }
    }
    return mask;
  }

  /**
   * Tarayıcı oyunlarında tek klavyeden çevrimdışı test veya ayrık klavye modu için
   * sol el (WASD) ve sağ el (Ok tuşları) maskelerini ayrı ayrı döndürür.
   */
  public sampleSplitKeyboardMasks(): { p1: number; p2: number } {
    const has = (c: string) => this.heldCodes.has(c);
    let p1 = 0;
    if (has('KeyW')) p1 |= RETRO_BUTTON.UP;
    if (has('KeyS')) p1 |= RETRO_BUTTON.DOWN;
    if (has('KeyA')) p1 |= RETRO_BUTTON.LEFT;
    if (has('KeyD')) p1 |= RETRO_BUTTON.RIGHT;
    if (has('Space') || has('KeyZ')) p1 |= RETRO_BUTTON.B;
    if (has('KeyF') || has('KeyX')) p1 |= RETRO_BUTTON.A;
    if (has('KeyG') || has('KeyC')) p1 |= RETRO_BUTTON.Y;
    if (has('KeyR') || has('KeyV')) p1 |= RETRO_BUTTON.X;
    if (has('KeyQ')) p1 |= RETRO_BUTTON.L1;
    if (has('KeyE')) p1 |= RETRO_BUTTON.R1;
    if (has('Digit1')) p1 |= RETRO_BUTTON.START;
    if (has('Tab')) p1 |= RETRO_BUTTON.SELECT;

    let p2 = 0;
    if (has('ArrowUp')) p2 |= RETRO_BUTTON.UP;
    if (has('ArrowDown')) p2 |= RETRO_BUTTON.DOWN;
    if (has('ArrowLeft')) p2 |= RETRO_BUTTON.LEFT;
    if (has('ArrowRight')) p2 |= RETRO_BUTTON.RIGHT;
    if (has('Enter') || has('Numpad0')) p2 |= RETRO_BUTTON.B;
    if (has('KeyK') || has('Numpad1') || has('ShiftRight')) p2 |= RETRO_BUTTON.A;
    if (has('KeyL') || has('Numpad2')) p2 |= RETRO_BUTTON.Y;
    if (has('KeyI') || has('Numpad3')) p2 |= RETRO_BUTTON.X;
    if (has('KeyU')) p2 |= RETRO_BUTTON.L1;
    if (has('KeyO')) p2 |= RETRO_BUTTON.R1;
    if (has('Digit2')) p2 |= RETRO_BUTTON.START;
    if (has('Backspace')) p2 |= RETRO_BUTTON.SELECT;

    return { p1, p2 };
  }

  /**
   * Online Flash / HTML5 mode: captures BOTH WASD+Space/F/G and Arrows+Enter/K/L
   * plus user's custom keyMap & virtual/physical pads so every Flash action key works!
   */
  public sampleWebLocalMask(): number {
    const split = this.sampleSplitKeyboardMasks();
    return (
      split.p1 |
      split.p2 |
      this.keyboardMask |
      this.virtualPadMask |
      this.samplePhysicalGamepadMask()
    );
  }

  public sampleLocalInput(): number {
    return (
      this.keyboardMask |
      this.mouseButtonMask |
      this.mouseSteerMask |
      this.wheelPulseMask |
      this.virtualPadMask |
      this.samplePhysicalGamepadMask()
    );
  }

  public destroy(): void {
    this.cancelListen();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
