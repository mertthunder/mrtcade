/**
 * Global AudioContext tracker for mrtcade:
 * - Routes live audio output device changes (setSinkId) across JSNES, RetroArch WASM, and Ruffle
 * - Guarantees 100% silent teardown of all game AudioContexts (including Emscripten rwebaudio/AL/SDL2)
 *   when closing a game or returning to the main menu, without affecting tiny UI SFX beeps.
 */

export const trackedAudioContexts = new Set<AudioContext>();
let activeAudioSinkId = '';

export function installAudioContextTracker(): void {
  if (typeof window === 'undefined') return;
  const win = window as any;
  if (win.__mrtAudioTrackerInstalled) return;
  const NativeAudioContext: typeof AudioContext | undefined = win.AudioContext || win.webkitAudioContext;
  if (typeof NativeAudioContext !== 'function') return;
  win.__mrtAudioTrackerInstalled = true;

  class TrackedAudioContext extends NativeAudioContext {
    constructor(options?: AudioContextOptions) {
      super(options);
      trackedAudioContexts.add(this);
      if (activeAudioSinkId && typeof (this as any).setSinkId === 'function') {
        try {
          void (this as any).setSinkId(activeAudioSinkId);
        } catch {}
      }
      const origClose = this.close.bind(this);
      this.close = () => {
        trackedAudioContexts.delete(this);
        return origClose();
      };
    }
  }

  win.AudioContext = TrackedAudioContext;
  if ('webkitAudioContext' in win) {
    win.webkitAudioContext = TrackedAudioContext;
  }
}

export function markUiAudioContext(ctx: AudioContext | null | undefined): void {
  if (ctx) {
    (ctx as any).__mrtUiSfx = true;
  }
}

export function setTrackedAudioSinkId(sinkId: string): void {
  activeAudioSinkId = sinkId;
}

export function getTrackedAudioSinkId(): string {
  return activeAudioSinkId;
}

/**
 * Forcefully suspends and closes every non-UI AudioContext created by any emulator core
 * (JSNES, RetroArch rwebaudio / OpenAL / SDL2, or Ruffle) so zero ghost audio can survive.
 */
export function closeAllGameAudioContexts(): void {
  for (const ctx of Array.from(trackedAudioContexts)) {
    if ((ctx as any).__mrtUiSfx) continue;
    trackedAudioContexts.delete(ctx);
    try {
      if (ctx.state !== 'closed') {
        void ctx.suspend().catch(() => {});
        void ctx.close().catch(() => {});
      }
    } catch {}
  }
}

// Install immediately on module evaluation (before any core or library instantiates AudioContext)
installAudioContextTracker();
