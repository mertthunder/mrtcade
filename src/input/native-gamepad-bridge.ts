import { nativeGetGamepads } from '../cores/libretro-wasm-core';
import { normalizeGamepad } from './gamepad-normalizer';

interface NativePadBatteryDto {
  level?: number | null;
  charging?: boolean;
  wireless?: boolean;
}

interface NativePadDto {
  index: number;
  id: string;
  buttons: number[];
  axes: number[];
  battery?: NativePadBatteryDto | null;
}

let cachedNativePads: Gamepad[] = [];
let bridgeStarted = false;
let lastNativeCount = 0;

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

function isExeMode(): boolean {
  try {
    return new URLSearchParams(window.location.search).get('mode') === 'exe';
  } catch {
    return false;
  }
}

function toGamepad(dto: NativePadDto, idxOffset: number): Gamepad {
  const btns: GamepadButton[] = (dto.buttons || []).map((v) => {
    const val = Math.max(0, Math.min(1, Number(v) || 0));
    return { pressed: val > 0.5, touched: val > 0.05, value: val };
  });
  while (btns.length < 17) btns.push({ pressed: false, touched: false, value: 0 });
  const axes = [
    Number(dto.axes?.[0] ?? 0) || 0,
    Number(dto.axes?.[1] ?? 0) || 0,
    Number(dto.axes?.[2] ?? 0) || 0,
    Number(dto.axes?.[3] ?? 0) || 0,
  ];
  const pad: any = {
    id: dto.id || 'Bluetooth HID Controller',
    index: idxOffset + (dto.index || 0),
    connected: true,
    timestamp: performance.now(),
    mapping: 'standard',
    axes,
    buttons: btns,
    hapticActuators: [],
    vibrationActuator: null as unknown as GamepadHapticActuator,
  };
  if (dto.battery) {
    pad.battery = {
      level: typeof dto.battery.level === 'number' ? dto.battery.level : undefined,
      charging: Boolean(dto.battery.charging),
      wireless: Boolean(dto.battery.wireless),
    };
  }
  return pad as Gamepad;
}

function mergeNativeAndBrowserPad(nativePad: Gamepad, browserPad: Gamepad): Gamepad {
  const len = Math.max(nativePad.buttons.length, browserPad.buttons.length, 17);
  const buttons: GamepadButton[] = [];
  for (let i = 0; i < len; i++) {
    const nb = nativePad.buttons[i];
    const bb = browserPad.buttons[i];
    const nv = nb ? nb.value : 0;
    const bv = bb ? bb.value : 0;
    const val = Math.max(nv, bv);
    const pressed = Boolean(nb?.pressed || bb?.pressed || val > 0.5);
    buttons.push({ pressed, touched: pressed || val > 0.05, value: val });
  }
  const axes: number[] = [];
  for (let i = 0; i < 4; i++) {
    const na = Number(nativePad.axes[i] ?? 0) || 0;
    const ba = Number(browserPad.axes[i] ?? 0) || 0;
    axes.push(Math.abs(na) >= Math.abs(ba) ? na : ba);
  }
  const merged: any = {
    id: nativePad.id,
    index: nativePad.index,
    connected: true,
    timestamp: performance.now(),
    mapping: 'standard',
    axes,
    buttons,
    hapticActuators: (browserPad as any).hapticActuators ?? [],
    vibrationActuator: (browserPad as any).vibrationActuator ?? null,
    battery: (nativePad as any).battery ?? (browserPad as any).battery,
  };
  return merged as Gamepad;
}

export function startNativeGamepadBridge(): void {
  if (bridgeStarted) return;
  const tauri = getTauriInvoke();
  const exe = isExeMode();
  if (!tauri && !exe) return;
  bridgeStarted = true;

  let busy = false;
  const pollOnce = async () => {
    if (busy || document.hidden) return;
    busy = true;
    try {
      let data: { ok?: boolean; pads?: NativePadDto[] } | null = null;
      if (tauri) {
        data = await tauri('poll_native_gamepads');
      } else if (exe) {
        const res = await fetch('/api/native-gamepads', { cache: 'no-store' });
        if (res.ok) data = await res.json();
      }
      const list = Array.isArray(data?.pads) ? data!.pads : [];
      cachedNativePads = list.map((p) => toGamepad(p, 10));
      if (cachedNativePads.length !== lastNativeCount) {
        const prev = lastNativeCount;
        lastNativeCount = cachedNativePads.length;
        try {
          window.dispatchEvent(new Event(lastNativeCount > prev ? 'gamepadconnected' : 'gamepaddisconnected'));
        } catch {}
      }
    } catch {
      cachedNativePads = [];
    } finally {
      busy = false;
    }
  };

  // Adaptive poll cadence: 16ms (~60Hz) when at least one native pad is present, 450ms when scanning for newly paired BT controllers
  const schedule = () => {
    void pollOnce().finally(() => {
      const delay = cachedNativePads.length > 0 ? 16 : 450;
      window.setTimeout(schedule, delay);
    });
  };
  schedule();
}

/**
 * Unified physical gamepads list across Browser Gamepad API + Windows Native HID/XInput Bluetooth bridge.
 * Never lets a frozen Chromium/WebView2 Bluetooth DualSense object shadow live native Windows HID input!
 */
export function getPhysicalGamepads(): Gamepad[] {
  const browserPads: Gamepad[] = [];
  try {
    for (const p of nativeGetGamepads()) {
      if (!p || !p.connected) continue;
      if (p.id.includes('RetroP2P Virtual') || p.id.includes('Mrtcade Virtual')) continue;
      browserPads.push(normalizeGamepad(p));
    }
  } catch {}

  if (cachedNativePads.length > 0) {
    if (browserPads.length === 0) return cachedNativePads;
    // Prefer live native Windows HID/XInput as primary and OR-combine browser input on top
    return cachedNativePads.map((np, i) => (browserPads[i] ? mergeNativeAndBrowserPad(np, browserPads[i]) : np));
  }
  return browserPads;
}
