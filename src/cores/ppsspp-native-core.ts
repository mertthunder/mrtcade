// Native PPSSPP Core Manager & Ad-Hoc Co-op Config Wrapper (Phase A)
// MIT-clean: downloads ppsspp_libretro.dll + open-source HLE assets on demand at runtime.

export interface PpssppStatus {
  ok: boolean;
  installed: boolean;
  assetsReady: boolean;
  dllPath?: string;
  iniPath?: string;
  running?: boolean;
  emuFps?: number;
  error?: string;
}

export interface PpssppAdhocConfig {
  ok: boolean;
  protocol?: string;
  roomCode: string;
  seat: number;
  server: string;
  port: number;
  portOffset: number;
  macAddress: string;
  iniSnippet?: string;
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

export class PpssppNativeCore {
  public static async getStatus(): Promise<PpssppStatus | null> {
    const invoke = getTauriInvoke();
    if (!invoke) return null;
    try {
      return await invoke('ppsspp_status');
    } catch {
      return null;
    }
  }

  public static async install(): Promise<{ ok: boolean; installed?: boolean; assetsReady?: boolean; error?: string }> {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: 'Native Rust app required to install ppsspp_libretro.dll.' };
    try {
      return await invoke('ppsspp_install');
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public static async writeNetConfig(opts: {
    server: string;
    port?: number;
    portOffset?: number;
    macAddress?: string;
    enableWlan?: boolean;
  }): Promise<{ ok: boolean; iniPath?: string; error?: string }> {
    const invoke = getTauriInvoke();
    if (!invoke) return { ok: false, error: 'Native Rust app required to patch ppsspp.ini.' };
    try {
      return await invoke('ppsspp_write_net_config', {
        server: opts.server,
        port: opts.port ?? 27312,
        portOffset: opts.portOffset ?? 10000,
        macAddress: opts.macAddress ?? '02:4D:52:54:00:01',
        enableWlan: opts.enableWlan ?? true,
      });
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public static async fetchAdhocConfig(
    baseUrl: string,
    roomCode: string,
    seat = 1,
  ): Promise<PpssppAdhocConfig | null> {
    const cleanBase = String(baseUrl || 'https://mrtcade.online').replace(/\/+$/, '');
    const room = encodeURIComponent(roomCode || 'PUBLIC');
    try {
      const r = await fetch(`${cleanBase}/api/psp/adhoc-config?room=${room}&seat=${seat}`, { cache: 'no-store' });
      const d = await r.json();
      return d?.ok ? (d as PpssppAdhocConfig) : null;
    } catch {
      return null;
    }
  }
}
