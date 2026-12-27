/**
 * mrtcade Android APK v3.3.0 Bridge & Mobile UX Helpers.
 * Works directly with native `MrtcadeAndroidPlugin` (Capacitor 9) and degrades safely on Web/Desktop.
 */

export type WorkspaceViewId =
  | 'hub'
  | 'play'
  | 'devices'
  | 'archives'
  | 'tournaments'
  | 'downloads'
  | 'media'
  | 'remote';

export interface AndroidEmulatorInfo {
  id: string;
  name: string;
  systemIds: string;
  packageName: string;
  installed: boolean;
  versionName: string;
  storeUrl: string;
}

export interface AndroidDeviceInfoV33 {
  apiLevel: number;
  batteryPct: number;
  charging: boolean;
  networkType: 'wifi' | 'cellular' | 'ethernet' | 'unknown';
  versionName: string;
  versionCode: number;
  manufacturer?: string;
  model?: string;
  isTablet?: boolean;
  canInstallPackages?: boolean;
}

export interface AndroidInputDeviceInfo {
  id: number;
  name: string;
  vendorId: number;
  productId: number;
  isExternal: boolean;
  hasVibrator: boolean;
}

export interface AndroidDeepLinkPayload {
  url: string;
  scheme: string;
  host: string;
  path: string;
  joinCode: string;
  view: string;
  oauthCode?: string;
  oauthState?: string;
}

export interface AndroidStationReturn {
  hasPending?: boolean;
  gameId: string;
  elapsedSec: number;
}

export interface AndroidBackContext {
  activeView: WorkspaceViewId;
  setView: (view: WorkspaceViewId) => void;
  isBigPictureActive: () => boolean;
  exitBigPicture: () => void;
  toggleQuickMenu: () => void;
  androidBackOpensQuickMenu: boolean;
  isPlayDrawerOpen: () => boolean;
  closePlayDrawer: () => void;
  closeRemotePlayViewer: () => boolean;
  settingsDialog: HTMLDialogElement | null;
  onShowExitToast?: (msg: string) => void;
  exitToastLabel?: string;
}

function getAndroidPlugin(): any | null {
  const cap = (window as any)?.Capacitor;
  if (!cap?.isNativePlatform?.()) return null;
  return cap.Plugins?.MrtcadeAndroid || null;
}

export function isAndroidApk(): boolean {
  return Boolean(getAndroidPlugin());
}

/**
 * Filters out Android virtual sensor/fingerprint/uinput/gpio phantom gamepads
 * so the on-screen touch gamepad is never hidden unless a real physical controller is attached.
 */
export function isRealPhysicalGamepad(pad: Gamepad | null | undefined): pad is Gamepad {
  if (!pad || !pad.connected) return false;
  const id = String(pad.id || '');
  if (!id) return false;
  if (id.includes('RetroP2P Virtual') || id.includes('Mrtcade Virtual')) return false;
  if (/fingerprint|fpc|goodix|uinput|sensor|gpio|touchscreen|touch_panel|accel|gyro|compass|headset/i.test(id)) {
    return false;
  }
  return pad.buttons.length >= 8 && pad.axes.length >= 2;
}

export async function getAndroidDeviceInfoV33(): Promise<AndroidDeviceInfoV33 | null> {
  const p = getAndroidPlugin();
  if (!p?.getDeviceInfo) return null;
  try {
    return (await p.getDeviceInfo()) as AndroidDeviceInfoV33;
  } catch {
    return null;
  }
}

export async function vibrateAndroidGamepad(
  strong = 0.7,
  weak = 0.4,
  durationMs = 120
): Promise<boolean> {
  const p = getAndroidPlugin();
  if (!p?.vibrateGamepad) return false;
  try {
    const res = await p.vibrateGamepad({ strong, weak, durationMs });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function setAndroidTransferService(
  active: boolean,
  title = 'mrtcade Active',
  text = 'Transfer / Remote Play running in background.'
): Promise<boolean> {
  const p = getAndroidPlugin();
  if (!p?.setTransferService) return false;
  try {
    const res = await p.setTransferService({ active, title, text });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function isAndroidTvOrHandheld(): Promise<{ isTv: boolean; hasGamepad: boolean }> {
  const p = getAndroidPlugin();
  if (!p?.isAndroidTvOrHandheld) return { isTv: false, hasGamepad: false };
  try {
    const res = await p.isAndroidTvOrHandheld();
    return { isTv: Boolean(res?.isTv), hasGamepad: Boolean(res?.hasGamepad) };
  } catch {
    return { isTv: false, hasGamepad: false };
  }
}

export async function detectAndroidEmulators(): Promise<AndroidEmulatorInfo[]> {
  const p = getAndroidPlugin();
  if (!p?.detectEmulators) return [];
  try {
    const res = await p.detectEmulators();
    return Array.isArray(res?.emulators) ? res.emulators : [];
  } catch {
    return [];
  }
}

export async function pickAndroidRomFolder(
  systemId: string
): Promise<{ ok: boolean; cancelled?: boolean; treeUri?: string; displayName?: string }> {
  const p = getAndroidPlugin();
  if (!p?.pickRomFolder) return { ok: false };
  try {
    return await p.pickRomFolder({ systemId });
  } catch {
    return { ok: false };
  }
}

export async function scanAndroidRomFolder(
  treeUri: string,
  systemId: string,
  extensions: string
): Promise<Array<{ id: string; title: string; system: string; path: string; size: number; coverPath: string }>> {
  const p = getAndroidPlugin();
  if (!p?.scanRomFolder) return [];
  try {
    const res = await p.scanRomFolder({ treeUri, systemId, extensions });
    return Array.isArray(res?.games) ? res.games : [];
  } catch {
    return [];
  }
}

export async function launchAndroidEmulator(opts: {
  packageName: string;
  romUri: string;
  systemId: string;
  corePath?: string;
  gameId?: string;
}): Promise<{ ok: boolean; packageName?: string; error?: string }> {
  const p = getAndroidPlugin();
  if (!p?.launchEmulator) return { ok: false, error: 'Android plugin unavailable' };
  try {
    return await p.launchEmulator(opts);
  } catch (e: any) {
    return { ok: false, error: e?.message || 'Emulator launch failed' };
  }
}

/**
 * Picks the best installed Android emulator package for a given Station system ID.
 * Automatically checks both NetherSX2/AetherSX2 package variants for PS2.
 */
export function resolveBestAndroidEmulatorForSystem(
  emulators: AndroidEmulatorInfo[],
  systemId: string,
  preferredPackage?: string
): AndroidEmulatorInfo | null {
  const sys = systemId.toLowerCase();
  const installed = emulators.filter((e) => e.installed);
  if (preferredPackage) {
    const exact = installed.find((e) => e.packageName === preferredPackage);
    if (exact) return exact;
  }
  const matches = installed.filter((e) =>
    e.systemIds
      .toLowerCase()
      .split(',')
      .map((s) => s.trim())
      .includes(sys)
  );
  if (!matches.length) return null;

  // Prefer dedicated native emulators over multi-system frontends (RetroArch/Lemuroid)
  const priorityOrder: Record<string, string[]> = {
    ps2: ['xyz.nethersx2.android', 'xyz.aethersx2.android'],
    ps1_ext: ['com.github.stenzek.duckstation'],
    psp: ['org.ppsspp.ppssppgold', 'org.ppsspp.ppsspp'],
    gc: ['org.dolphinemu.dolphinemu', 'org.dolphinemu.dolphinemu.handheld'],
    wii: ['org.dolphinemu.dolphinemu', 'org.dolphinemu.dolphinemu.handheld'],
    '3ds': ['org.azahar_emu.azahar', 'io.github.lime3ds.android', 'org.citra.citra_emu'],
    nds: ['me.magnum.melonds', 'com.dsemu.drastic'],
    wiiu: ['info.cemu.cemu'],
    switch: ['dev.eden.eden_emulator', 'org.sudachi.sudachi_emu', 'org.citron.citron_emu', 'org.yuzu.yuzu_emu'],
  };
  const prefs = priorityOrder[sys] || [];
  for (const pkg of prefs) {
    const hit = matches.find((m) => m.packageName === pkg);
    if (hit) return hit;
  }
  return matches[0];
}

export async function applyAndroidScreenPrefsV33(opts: {
  orientationMode: 'auto-landscape' | 'landscape' | 'portrait' | 'sensor';
  keepScreenOn: boolean;
  immersiveBars: boolean;
}): Promise<void> {
  const p = getAndroidPlugin();
  if (!p?.setScreenPreferences) return;
  try {
    await p.setScreenPreferences(opts);
  } catch {}
}

export async function setAndroidAudioFocus(active: boolean): Promise<boolean> {
  const p = getAndroidPlugin();
  if (!p?.setAudioFocus) return false;
  try {
    const res = await p.setAudioFocus({ active });
    return Boolean(res?.ok);
  } catch {
    return false;
  }
}

export async function getAndroidConnectedInputDevices(): Promise<AndroidInputDeviceInfo[]> {
  const p = getAndroidPlugin();
  if (!p?.getConnectedInputDevices) return [];
  try {
    const res = await p.getConnectedInputDevices();
    return Array.isArray(res?.devices) ? res.devices : [];
  } catch {
    return [];
  }
}

export async function requestAndroidWebViewFocus(): Promise<void> {
  const p = getAndroidPlugin();
  if (!p?.requestWebViewFocus) return;
  try {
    await p.requestWebViewFocus();
  } catch {}
}

export async function moveAndroidAppToBackground(): Promise<void> {
  const p = getAndroidPlugin();
  if (!p?.moveTaskToBack) return;
  try {
    await p.moveTaskToBack();
  } catch {}
}

export async function consumePendingAndroidStationReturn(): Promise<AndroidStationReturn | null> {
  const p = getAndroidPlugin();
  if (!p?.consumePendingStationReturn) return null;
  try {
    const res = await p.consumePendingStationReturn();
    if (res?.hasPending && res.gameId && Number(res.elapsedSec) > 0) {
      return { hasPending: true, gameId: String(res.gameId), elapsedSec: Number(res.elapsedSec) };
    }
    return null;
  } catch {
    return null;
  }
}

export function onAndroidStationReturnV33(cb: (ev: AndroidStationReturn) => void): () => void {
  const p = getAndroidPlugin();
  if (!p?.addListener) return () => {};
  const handle = p.addListener('stationReturn', (ev: any) => {
    if (ev?.gameId && Number(ev.elapsedSec) > 0) {
      cb({ gameId: String(ev.gameId), elapsedSec: Number(ev.elapsedSec) });
    }
  });
  return () => {
    try {
      handle?.remove?.();
    } catch {}
  };
}

export async function getPendingAndroidDeepLink(clear = true): Promise<AndroidDeepLinkPayload | null> {
  const p = getAndroidPlugin();
  if (p?.getPendingDeepLink) {
    try {
      const res = await p.getPendingDeepLink({ clear });
      if (res?.hasLink && res.link) return res.link as AndroidDeepLinkPayload;
    } catch {}
  }
  const winPending = (window as any).__MRTCADE_PENDING_DEEPLINK__ as AndroidDeepLinkPayload | undefined;
  if (winPending) {
    if (clear) delete (window as any).__MRTCADE_PENDING_DEEPLINK__;
    return winPending;
  }
  return null;
}

export function parseMrtcadeDeepLink(rawUrl: string): AndroidDeepLinkPayload | null {
  if (!rawUrl) return null;
  try {
    const u = new URL(rawUrl);
    const scheme = u.protocol.replace(/:$/, '').toLowerCase();
    const host = u.hostname.toLowerCase();
    const path = u.pathname || '';
    let joinCode = u.searchParams.get('join') || '';
    let view = u.searchParams.get('view') || '';
    let oauthCode = '';
    let oauthState = '';

    if (scheme === 'mrtcade') {
      if (host === 'join' && !joinCode && path.length > 1) {
        joinCode = path.slice(1);
      } else if (host === 'device-sync') {
        view = 'devices';
      } else if (host === 'remote-play') {
        view = 'remote';
      } else if (host === 'tournaments') {
        view = 'tournaments';
      } else if (host === 'oauth') {
        oauthCode = u.searchParams.get('code') || '';
        oauthState = u.searchParams.get('state') || '';
      }
    }
    joinCode = joinCode.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
    view = view.replace(/[^a-z-]/g, '');
    if (!joinCode && !view && !oauthCode) return null;
    return { url: rawUrl, scheme, host, path, joinCode, view, oauthCode, oauthState };
  } catch {
    return null;
  }
}

export function onAndroidDeepLink(cb: (link: AndroidDeepLinkPayload) => void): () => void {
  const winHandler = (ev: Event) => {
    const ce = ev as CustomEvent<AndroidDeepLinkPayload>;
    if (ce.detail && (ce.detail.joinCode || ce.detail.view)) {
      ev.preventDefault();
      cb(ce.detail);
    }
  };
  window.addEventListener('mrtcade-deep-link', winHandler);
  void getPendingAndroidDeepLink(true).then((pending) => {
    if (pending && (pending.joinCode || pending.view)) cb(pending);
  });
  return () => {
    window.removeEventListener('mrtcade-deep-link', winHandler);
  };
}

export async function downloadAndInstallApkV33(
  url: string
): Promise<{ ok: boolean; needsInstallPermission?: boolean; error?: string }> {
  const p = getAndroidPlugin();
  if (!p?.downloadAndInstallApk) return { ok: false, error: 'Not running in Android APK' };
  try {
    return await p.downloadAndInstallApk({ url });
  } catch (e: any) {
    return { ok: false, error: e?.message || 'APK download failed' };
  }
}

export function onApkDownloadProgress(cb: (percent: number) => void): () => void {
  const p = getAndroidPlugin();
  if (!p?.addListener) return () => {};
  const handle = p.addListener('apkDownloadProgress', (ev: any) => {
    if (typeof ev?.percent === 'number') cb(ev.percent);
  });
  return () => {
    try {
      handle?.remove?.();
    } catch {}
  };
}

let lastRootBackPressAt = 0;

/**
 * Exhaustive v3.3.0 Android hardware/gesture Back router.
 * Closes modals/sheets/overlays/workspace pages cleanly and uses double-back-to-minimize on Hub root.
 */
export function handleAndroidHardwareBack(ctx: AndroidBackContext): void {
  // 1. Remote Play fullscreen viewer
  if (ctx.closeRemotePlayViewer()) return;

  // 2. Mobile 2-tap game action sheet & More workspace sheet
  const moreSheet = document.getElementById('mobile-more-sheet');
  if (moreSheet && !moreSheet.classList.contains('hidden')) {
    moreSheet.classList.add('hidden');
    return;
  }
  const sheet = document.getElementById('mobile-game-sheet');
  if (sheet && !sheet.classList.contains('hidden')) {
    sheet.classList.add('hidden');
    return;
  }

  // 3. Settings mobile drill-down returns to category rail before closing dialog
  if (ctx.settingsDialog?.open) {
    if (ctx.settingsDialog.classList.contains('mobile-detail')) {
      ctx.settingsDialog.classList.remove('mobile-detail');
      return;
    }
    ctx.settingsDialog.close();
    return;
  }

  // 4. Any other open native <dialog> (command palette, save slots, profile, etc.)
  const openDialogs = Array.from(document.querySelectorAll<HTMLDialogElement>('dialog[open]'));
  if (openDialogs.length > 0) {
    openDialogs[openDialogs.length - 1].close();
    return;
  }

  // 5. Any visible custom .modal overlay (tournaments modal, etc.)
  const openModal = document.querySelector<HTMLElement>('.modal:not(.hidden)');
  if (openModal) {
    openModal.classList.add('hidden');
    return;
  }

  // 6. Big Picture mode
  if (ctx.isBigPictureActive()) {
    ctx.exitBigPicture();
    return;
  }

  // 7. Play Stage: close slide-over drawer first, then Quick Menu or exit to Hub
  if (ctx.activeView === 'play') {
    if (ctx.isPlayDrawerOpen()) {
      ctx.closePlayDrawer();
      return;
    }
    if (ctx.androidBackOpensQuickMenu) {
      ctx.toggleQuickMenu();
      return;
    }
    ctx.setView('hub');
    return;
  }

  // 8. All v3.3.0 full-page workspace views return to Hub
  if (
    ctx.activeView === 'devices' ||
    ctx.activeView === 'archives' ||
    ctx.activeView === 'tournaments' ||
    ctx.activeView === 'remote' ||
    ctx.activeView === 'downloads' ||
    ctx.activeView === 'media'
  ) {
    ctx.setView('hub');
    return;
  }

  // 9. Mobile Lobby sub-tab returns to Hub tab
  if (document.body.classList.contains('mob-tab-lobby')) {
    document.body.classList.remove('mob-tab-lobby');
    document.body.classList.add('mob-tab-hub');
    document.getElementById('mb-tab-lobby')?.classList.remove('active');
    document.getElementById('mb-tab-hub')?.classList.add('active');
    return;
  }

  // 10. Root Hub: double-back within 2 seconds backgrounds app cleanly
  const now = Date.now();
  if (now - lastRootBackPressAt < 2000) {
    lastRootBackPressAt = 0;
    void moveAndroidAppToBackground();
    return;
  }
  lastRootBackPressAt = now;
  ctx.onShowExitToast?.(ctx.exitToastLabel || 'Press back again to minimize mrtcade');
}

/**
 * Pure state machine that auto-hides the on-screen touch gamepad when a verified
 * physical Bluetooth/USB gamepad sends input, and immediately restores it on touch.
 * Ignores phantom Android fingerprint/sensor/uinput devices via `isRealPhysicalGamepad`.
 */
export class TouchAutoHideController {
  public mode: 'auto' | 'always' | 'hidden' = 'auto';
  public hiddenByPhysicalPad = false;
  public lastPhysicalInputAt = 0;

  public setMode(mode: 'auto' | 'always' | 'hidden'): void {
    this.mode = mode;
    if (mode !== 'auto') this.hiddenByPhysicalPad = false;
  }

  public onGamepadsPolled(pads: ReadonlyArray<Gamepad | null | undefined>, nowMs = Date.now()): boolean {
    if (this.mode !== 'auto') return false;
    let activeInput = false;
    for (const p of pads) {
      if (!isRealPhysicalGamepad(p)) continue;
      if (p.buttons.some((b) => Boolean(b && (b.pressed || b.value > 0.5)))) {
        activeInput = true;
        break;
      }
      if (p.axes.some((a) => typeof a === 'number' && Math.abs(a) > 0.35)) {
        activeInput = true;
        break;
      }
    }
    if (!activeInput) return false;
    this.lastPhysicalInputAt = nowMs;
    if (!this.hiddenByPhysicalPad) {
      this.hiddenByPhysicalPad = true;
      return true;
    }
    return false;
  }

  public onScreenTouch(): boolean {
    if (!this.hiddenByPhysicalPad) return false;
    this.hiddenByPhysicalPad = false;
    return true;
  }

  public shouldShowTouchPad(): boolean {
    if (this.mode === 'always') return true;
    if (this.mode === 'hidden') return false;
    return !this.hiddenByPhysicalPad;
  }
}

export function formatLanQuickJoin(lanIp: string, port: number, roomCode: string): string {
  const ip = String(lanIp || '').trim();
  const safePort = Math.max(1, Math.min(65535, Math.floor(Number(port) || 8787)));
  const code = String(roomCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  return `lan://${ip}:${safePort}/${code}`;
}

export function parseLanRoomCode(input: string): { ip: string; port: number; roomCode: string } | null {
  const s = String(input || '').trim().replace(/^lan:\/\//i, '');
  const m = s.match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?\/([A-Za-z0-9_-]{2,24})$/);
  if (!m) return null;
  const octets = m[1].split('.').map(Number);
  if (octets.some((o) => !Number.isFinite(o) || o < 0 || o > 255)) return null;
  const port = m[2] ? Number(m[2]) : 8787;
  if (!Number.isFinite(port) || port < 1 || port > 65535) return null;
  return { ip: m[1], port, roomCode: m[3].toUpperCase() };
}
