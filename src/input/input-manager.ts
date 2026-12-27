import { RETRO_BUTTON } from '../types';
import { getPhysicalGamepads, startNativeGamepadBridge } from './native-gamepad-bridge';
import type { AppLang } from '../i18n';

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

export const KEY_PRESETS: Record<'default' | 'wasd-jk' | 'arrows-zx', BindingMap> = {
  default: { ...DEFAULT_KEY_MAP },
  'wasd-jk': {
    KeyW: RETRO_BUTTON.UP,
    KeyS: RETRO_BUTTON.DOWN,
    KeyA: RETRO_BUTTON.LEFT,
    KeyD: RETRO_BUTTON.RIGHT,
    KeyJ: RETRO_BUTTON.B,
    KeyK: RETRO_BUTTON.A,
    KeyU: RETRO_BUTTON.Y,
    KeyI: RETRO_BUTTON.X,
    KeyQ: RETRO_BUTTON.L1,
    KeyO: RETRO_BUTTON.R1,
    Digit1: RETRO_BUTTON.L2,
    Digit2: RETRO_BUTTON.R2,
    Enter: RETRO_BUTTON.START,
    Space: RETRO_BUTTON.START,
    ShiftRight: RETRO_BUTTON.SELECT,
  },
  'arrows-zx': {
    ArrowUp: RETRO_BUTTON.UP,
    ArrowDown: RETRO_BUTTON.DOWN,
    ArrowLeft: RETRO_BUTTON.LEFT,
    ArrowRight: RETRO_BUTTON.RIGHT,
    KeyZ: RETRO_BUTTON.B,
    KeyX: RETRO_BUTTON.A,
    KeyA: RETRO_BUTTON.Y,
    KeyS: RETRO_BUTTON.X,
    KeyQ: RETRO_BUTTON.L1,
    KeyW: RETRO_BUTTON.R1,
    Digit1: RETRO_BUTTON.L2,
    Digit2: RETRO_BUTTON.R2,
    Enter: RETRO_BUTTON.START,
    ShiftRight: RETRO_BUTTON.SELECT,
  },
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

export interface FullKeyDescriptor {
  key: string;
  code: string;
  keyCode: number;
}

/** Maps ANY standard KeyboardEvent.code (100+ physical keys) to accurate key + keyCode for Ruffle/HTML5 */
export function codeToKeyDescriptor(code: string, fallbackKey?: string, fallbackKeyCode?: number): FullKeyDescriptor {
  const fixed: Record<string, { key: string; keyCode: number }> = {
    ArrowUp: { key: 'ArrowUp', keyCode: 38 },
    ArrowDown: { key: 'ArrowDown', keyCode: 40 },
    ArrowLeft: { key: 'ArrowLeft', keyCode: 37 },
    ArrowRight: { key: 'ArrowRight', keyCode: 39 },
    Space: { key: ' ', keyCode: 32 },
    Enter: { key: 'Enter', keyCode: 13 },
    NumpadEnter: { key: 'Enter', keyCode: 13 },
    Tab: { key: 'Tab', keyCode: 9 },
    Backspace: { key: 'Backspace', keyCode: 8 },
    Escape: { key: 'Escape', keyCode: 27 },
    Delete: { key: 'Delete', keyCode: 46 },
    Insert: { key: 'Insert', keyCode: 45 },
    Home: { key: 'Home', keyCode: 36 },
    End: { key: 'End', keyCode: 35 },
    PageUp: { key: 'PageUp', keyCode: 33 },
    PageDown: { key: 'PageDown', keyCode: 34 },
    ShiftLeft: { key: 'Shift', keyCode: 16 },
    ShiftRight: { key: 'Shift', keyCode: 16 },
    ControlLeft: { key: 'Control', keyCode: 17 },
    ControlRight: { key: 'Control', keyCode: 17 },
    AltLeft: { key: 'Alt', keyCode: 18 },
    AltRight: { key: 'Alt', keyCode: 18 },
    CapsLock: { key: 'CapsLock', keyCode: 20 },
    Backquote: { key: '`', keyCode: 192 },
    Minus: { key: '-', keyCode: 189 },
    Equal: { key: '=', keyCode: 187 },
    BracketLeft: { key: '[', keyCode: 219 },
    BracketRight: { key: ']', keyCode: 221 },
    Backslash: { key: '\\', keyCode: 220 },
    Semicolon: { key: ';', keyCode: 186 },
    Quote: { key: "'", keyCode: 222 },
    Comma: { key: ',', keyCode: 188 },
    Period: { key: '.', keyCode: 190 },
    Slash: { key: '/', keyCode: 191 },
    IntlBackslash: { key: '<', keyCode: 226 },
    NumpadAdd: { key: '+', keyCode: 107 },
    NumpadSubtract: { key: '-', keyCode: 109 },
    NumpadMultiply: { key: '*', keyCode: 106 },
    NumpadDivide: { key: '/', keyCode: 111 },
    NumpadDecimal: { key: '.', keyCode: 110 },
  };
  if (fixed[code]) {
    return { code, key: fallbackKey || fixed[code].key, keyCode: fallbackKeyCode || fixed[code].keyCode };
  }
  if (/^Key[A-Z]$/.test(code)) {
    const ch = code.slice(3);
    return { code, key: fallbackKey || ch.toLowerCase(), keyCode: fallbackKeyCode || ch.charCodeAt(0) };
  }
  if (/^Digit[0-9]$/.test(code)) {
    const d = code.slice(5);
    return { code, key: fallbackKey || d, keyCode: fallbackKeyCode || d.charCodeAt(0) };
  }
  if (/^Numpad[0-9]$/.test(code)) {
    const n = Number(code.slice(6));
    return { code, key: fallbackKey || String(n), keyCode: fallbackKeyCode || (96 + n) };
  }
  if (/^F([1-9]|1[0-2])$/.test(code)) {
    const n = Number(code.slice(1));
    return { code, key: code, keyCode: 111 + n };
  }
  return {
    code,
    key: fallbackKey || code,
    keyCode: fallbackKeyCode || (fallbackKey && fallbackKey.length === 1 ? fallbackKey.toUpperCase().charCodeAt(0) : 0),
  };
}

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw) as T;
  } catch {}
  return fallback;
}

function writeJson(key: string, value: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

export function formatCodeLabel(code: string, lang: AppLang = 'tr'): string {
  if (!code) return '—';
  const trSpecial: Record<string, string> = {
    Mouse0: 'Sol tık',
    Mouse1: 'Orta tık',
    Mouse2: 'Sağ tık',
    Mouse3: 'Fare Yan 1',
    Mouse4: 'Fare Yan 2',
    Space: 'Boşluk',
    ShiftLeft: 'Sol Shift',
    ShiftRight: 'Sağ Shift',
    ControlLeft: 'Sol Ctrl',
    ControlRight: 'Sağ Ctrl',
    AltLeft: 'Sol Alt',
    AltRight: 'AltGr',
    Backspace: 'Geri Sil',
    Delete: 'Sil (Del)',
    BracketLeft: '[ / Ğ',
    BracketRight: '] / Ü',
    Semicolon: '; / Ş',
    Quote: "' / İ",
    Comma: ', / Ö',
    Period: '. / Ç',
  };
  const enSpecial: Record<string, string> = {
    Mouse0: 'Left Click',
    Mouse1: 'Mid Click',
    Mouse2: 'Right Click',
    Mouse3: 'Mouse Back',
    Mouse4: 'Mouse Fwd',
    Space: 'Space',
    ShiftLeft: 'L-Shift',
    ShiftRight: 'R-Shift',
    ControlLeft: 'L-Ctrl',
    ControlRight: 'R-Ctrl',
    AltLeft: 'L-Alt',
    AltRight: 'R-Alt',
    Backspace: 'Backspace',
    Delete: 'Delete',
    BracketLeft: '[',
    BracketRight: ']',
    Semicolon: ';',
    Quote: "'",
    Comma: ',',
    Period: '.',
  };
  const common: Record<string, string> = {
    ArrowUp: '↑',
    ArrowDown: '↓',
    ArrowLeft: '←',
    ArrowRight: '→',
    Enter: 'Enter',
    NumpadEnter: 'Num Enter',
    Tab: 'Tab',
    CapsLock: 'Caps',
    Backquote: '`',
    Minus: '-',
    Equal: '=',
    Backslash: '\\',
    Slash: '/',
    NumpadAdd: 'Num +',
    NumpadSubtract: 'Num -',
    NumpadMultiply: 'Num *',
    NumpadDivide: 'Num /',
    NumpadDecimal: 'Num .',
  };

  if (common[code]) return common[code];
  const map = lang === 'en' ? enSpecial : trSpecial;
  if (map[code]) return map[code];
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
  /** When true (Shift+Tab overlay / modal open) every game input source is muted */
  public inputBlocked = false;

  /** Fired for every physical key press/release when not inside an input or binding listener */
  public onRawKeyEvent: ((code: string, key: string, keyCode: number, pressed: boolean) => void) | null = null;
  /** Fired whenever keyMap or padMap changes so settings can persist to disk */
  public onBindingsChanged: (() => void) | null = null;

  private deadzone = 0.35;
  private padIndex = -1;
  private analogAsDpad = true;
  private lastGameplayInputAt = 0;
  private gameplayInputCount = 0;

  private static readonly GAMEPLAY_BUTTON_MASK = ~(RETRO_BUTTON.START | RETRO_BUTTON.SELECT);

  private markGameplayInput(mask: number): void {
    if ((mask & InputManager.GAMEPLAY_BUTTON_MASK) !== 0) {
      this.lastGameplayInputAt = Date.now();
      this.gameplayInputCount++;
    }
  }

  public resetGameplayInputTracking(): void {
    this.lastGameplayInputAt = 0;
    this.gameplayInputCount = 0;
  }

  public getLastGameplayInputAt(): number {
    return this.lastGameplayInputAt;
  }

  public hasGameplayStarted(): boolean {
    return this.gameplayInputCount >= 2;
  }

  public hasRecentGameplayInput(windowMs = 4500): boolean {
    return this.lastGameplayInputAt > 0 && Date.now() - this.lastGameplayInputAt <= windowMs;
  }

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

  public getKeyMap(): BindingMap {
    return { ...this.keyMap };
  }

  public loadKeyMap(map: BindingMap): void {
    if (!map || typeof map !== 'object' || Object.keys(map).length === 0) return;
    this.keyMap = { ...map };
    writeJson(KEY_STORAGE, this.keyMap);
  }

  public getPadMap(): PadMap {
    return { ...this.padMap };
  }

  public loadPadMap(map: PadMap): void {
    if (!map || typeof map !== 'object' || Object.keys(map).length === 0) return;
    this.padMap = { ...map };
    writeJson(PAD_STORAGE, this.padMap);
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
    this.onBindingsChanged?.();
  }

  public unbindKey(code: string): void {
    if (this.keyMap[code] !== undefined) {
      delete this.keyMap[code];
      writeJson(KEY_STORAGE, this.keyMap);
      this.onBindingsChanged?.();
    }
  }

  public applyKeyPreset(preset: 'default' | 'wasd-jk' | 'arrows-zx'): void {
    this.keyMap = { ...KEY_PRESETS[preset] };
    writeJson(KEY_STORAGE, this.keyMap);
    this.onBindingsChanged?.();
  }

  public resetKeys(): void {
    this.applyKeyPreset('default');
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
    this.onBindingsChanged?.();
  }

  public resetPad(): void {
    this.padMap = { ...DEFAULT_PAD_MAP };
    writeJson(PAD_STORAGE, this.padMap);
    this.onBindingsChanged?.();
  }

  // ---------- Atama dinleme ----------

  public listenForNextKey(cb: (code: string | null) => void): void {
    this.keyListener = cb;
  }

  public isListening(): boolean {
    return this.keyListener !== null;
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
    if (this.inputBlocked && !this.keyListener) return;
    if (this.keyListener) {
      e.preventDefault();
      e.stopPropagation();
      const cb = this.keyListener;
      this.keyListener = null;
      if (e.code === 'Escape') cb(null);
      else cb(e.code);
      return;
    }

    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

    const wasHeld = this.heldCodes.has(e.code);
    this.heldCodes.add(e.code);

    if (this.webGameMode) {
      if (
        e.code === 'Space' ||
        e.code === 'Tab' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      if (!wasHeld) {
        this.onRawKeyEvent?.(e.code, e.key, e.keyCode || e.which || 0, true);
      }
    }

    const bit = this.keyMap[e.code];
    if (bit !== undefined) {
      if (!this.webGameMode) e.preventDefault();
      this.keyboardMask |= bit;
      this.markGameplayInput(bit);
    }
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if ((e as any).__mrtSynced) return;
    const wasHeld = this.heldCodes.has(e.code);
    this.heldCodes.delete(e.code);

    if (this.webGameMode && wasHeld) {
      this.onRawKeyEvent?.(e.code, e.key, e.keyCode || e.which || 0, false);
    }

    const bit = this.keyMap[e.code];
    if (bit !== undefined) this.keyboardMask &= ~bit;
  };

  private onBlur = () => {
    // Do NOT clear held keys when focus moves into our own game iframe (Flash/HTML5)!
    if (document.activeElement && document.activeElement.tagName === 'IFRAME') {
      return;
    }
    if (this.webGameMode && this.heldCodes.size > 0) {
      for (const code of Array.from(this.heldCodes)) {
        const d = codeToKeyDescriptor(code);
        this.onRawKeyEvent?.(code, d.key, d.keyCode, false);
      }
    }
    this.keyboardMask = 0;
    this.heldCodes.clear();
    this.mouseButtonMask = 0;
    this.mouseSteerMask = 0;
    this.virtualPadMask = 0;
  };

  public setVirtualButton(bit: number, pressed: boolean): void {
    if (this.inputBlocked && pressed) return;
    if (pressed) {
      this.virtualPadMask |= bit;
      this.markGameplayInput(bit);
    } else {
      this.virtualPadMask &= ~bit;
    }
  }

  /** Mutes/unmutes all game input; on block it releases every held key so nothing stays stuck. */
  public setInputBlocked(blocked: boolean): void {
    if (this.inputBlocked === blocked) return;
    this.inputBlocked = blocked;
    if (!blocked) return;
    if (this.webGameMode && this.heldCodes.size > 0) {
      for (const code of Array.from(this.heldCodes)) {
        const d = codeToKeyDescriptor(code);
        this.onRawKeyEvent?.(code, d.key, d.keyCode, false);
      }
    }
    this.keyboardMask = 0;
    this.heldCodes.clear();
    this.mouseButtonMask = 0;
    this.mouseSteerMask = 0;
    this.virtualPadMask = 0;
    this.wheelPulseMask = 0;
  }

  /**
   * Tarayıcı oyunu iframe'i odaklandığında içerde basılan klavye tuşlarını
   * ana InputManager'a aktarır (böylece P2P senkronizasyon asla kopmaz).
   */
  public handleExternalKey(code: string, pressed: boolean, key?: string, keyCode?: number): void {
    if (this.inputBlocked && pressed) return;
    const wasHeld = this.heldCodes.has(code);
    if (pressed) {
      this.heldCodes.add(code);
      const bit = this.keyMap[code];
      if (bit !== undefined) {
        this.keyboardMask |= bit;
        this.markGameplayInput(bit);
      }
      if (this.webGameMode && !wasHeld) {
        const d = codeToKeyDescriptor(code, key, keyCode);
        this.onRawKeyEvent?.(code, d.key, d.keyCode, true);
      }
    } else {
      this.heldCodes.delete(code);
      const bit = this.keyMap[code];
      if (bit !== undefined) this.keyboardMask &= ~bit;
      if (this.webGameMode && wasHeld) {
        const d = codeToKeyDescriptor(code, key, keyCode);
        this.onRawKeyEvent?.(code, d.key, d.keyCode, false);
      }
    }
  }

  // ---------- Kol ----------

  public getConnectedPads(): PadInfo[] {
    startNativeGamepadBridge();
    const list: PadInfo[] = [];
    try {
      for (const pad of getPhysicalGamepads()) {
        list.push({ index: pad.index, id: pad.id });
      }
    } catch {}
    return list;
  }

  private activePads(): Gamepad[] {
    startNativeGamepadBridge();
    const pads: Gamepad[] = [];
    try {
      for (const pad of getPhysicalGamepads()) {
        if (this.padIndex >= 0 && pad.index !== this.padIndex) continue;
        pads.push(pad);
      }
    } catch {}
    return pads;
  }

  public samplePhysicalGamepadMask(): number {
    if (this.inputBlocked) return 0;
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

  public sampleSplitKeyboardMasks(): { p1: number; p2: number } {
    if (this.inputBlocked) return { p1: 0, p2: 0 };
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

  public sampleWebLocalMask(): number {
    if (this.inputBlocked) return 0;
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
    if (this.inputBlocked) return 0;
    const mask =
      this.keyboardMask |
      this.mouseButtonMask |
      this.mouseSteerMask |
      this.wheelPulseMask |
      this.virtualPadMask |
      this.samplePhysicalGamepadMask();
    if (mask !== 0) this.markGameplayInput(mask);
    return mask;
  }

  public triggerRumble(durationMs = 120, strongMagnitude = 0.45, weakMagnitude = 0.65): boolean {
    let pulsed = false;
    try {
      for (const pad of getPhysicalGamepads()) {
        if (this.padIndex >= 0 && pad.index !== this.padIndex) continue;
        const act = (pad as any).vibrationActuator;
        if (act && typeof act.playEffect === 'function') {
          void act.playEffect('dual-rumble', {
            startDelay: 0,
            duration: durationMs,
            weakMagnitude,
            strongMagnitude,
          });
          pulsed = true;
        }
      }
    } catch {}
    return pulsed;
  }

  public destroy(): void {
    this.cancelListen();
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
  }
}
