/**
 * Zero-Config mrtcade Account Cloud Saves Client (v3.4.0).
 * Syncs compact `.srm` / quick-save slots across Windows EXE, Rust EXE, Linux, Web & Android APK
 * using the user's existing mrtcade session token (zero OAuth setup required).
 */

export interface AccountCloudSaveMeta {
  key: string;
  romHash: string;
  gameName: string;
  consoleType: string;
  slotKind: string;
  size: number;
  sha256: string;
  updatedAt: number;
  deviceName: string;
}

export const ACCOUNT_CLOUD_MAX_SAVE_BYTES = 512 * 1024;

function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function sanitizeKey(raw: string): string {
  return String(raw || '')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .slice(0, 90);
}

export function detectDeviceLabel(): string {
  if (typeof navigator === 'undefined') return 'mrtcade';
  if ((window as any).__TAURI_INTERNALS__?.invoke) return 'mrtcade-rust';
  if (/Android/i.test(navigator.userAgent)) return 'mrtcade-android';
  if (/Linux/i.test(navigator.userAgent)) return 'mrtcade-linux';
  return 'mrtcade-desktop';
}

export class AccountCloudSavesClient {
  private lastUploadedKeyHash = new Map<string, string>();

  public async listSaves(
    baseUrl: string,
    token: string
  ): Promise<{ ok: boolean; items: AccountCloudSaveMeta[]; totalBytes: number; maxUserBytes: number; error?: string }> {
    const base = baseUrl.replace(/\/+$/, '');
    try {
      const r = await fetch(`${base}/api/cloud-saves`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const d = await r.json();
      if (!r.ok || !d?.ok) return { ok: false, items: [], totalBytes: 0, maxUserBytes: 20 * 1024 * 1024, error: d?.error };
      return {
        ok: true,
        items: Array.isArray(d.items) ? d.items : [],
        totalBytes: Number(d.totalBytes || 0),
        maxUserBytes: Number(d.maxUserBytes || 20 * 1024 * 1024),
      };
    } catch (e: any) {
      return { ok: false, items: [], totalBytes: 0, maxUserBytes: 20 * 1024 * 1024, error: String(e?.message || e) };
    }
  }

  public async uploadSlot(
    baseUrl: string,
    token: string,
    opts: {
      romHash: string;
      gameName: string;
      consoleType: string;
      slotKind?: string;
      bytes: Uint8Array;
      deviceName?: string;
    }
  ): Promise<{ ok: boolean; entry?: AccountCloudSaveMeta; skippedReason?: string; error?: string }> {
    if (!opts.romHash || !opts.bytes || opts.bytes.byteLength === 0) {
      return { ok: false, skippedReason: 'empty' };
    }
    if (opts.bytes.byteLength > ACCOUNT_CLOUD_MAX_SAVE_BYTES) {
      return { ok: false, skippedReason: 'too-large' };
    }
    const slotKind = opts.slotKind || 'slot1';
    const key = sanitizeKey(`${opts.romHash.slice(0, 32)}_${slotKind}`);
    const base = baseUrl.replace(/\/+$/, '');
    try {
      const r = await fetch(`${base}/api/cloud-saves/${encodeURIComponent(key)}`, {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          romHash: opts.romHash,
          gameName: opts.gameName,
          consoleType: opts.consoleType,
          slotKind,
          deviceName: opts.deviceName || detectDeviceLabel(),
          b64: bytesToBase64(opts.bytes),
        }),
      });
      const d = await r.json();
      if (!r.ok || !d?.ok) return { ok: false, error: d?.error || `HTTP ${r.status}` };
      if (d.entry?.sha256) this.lastUploadedKeyHash.set(key, d.entry.sha256);
      return { ok: true, entry: d.entry };
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async downloadSlot(
    baseUrl: string,
    token: string,
    saveKey: string
  ): Promise<{ ok: boolean; entry?: AccountCloudSaveMeta; bytes?: Uint8Array; error?: string }> {
    const base = baseUrl.replace(/\/+$/, '');
    try {
      const r = await fetch(`${base}/api/cloud-saves/${encodeURIComponent(saveKey)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      const d = await r.json();
      if (!r.ok || !d?.ok || !d.b64) return { ok: false, error: d?.error || 'Not found' };
      return { ok: true, entry: d.entry, bytes: base64ToBytes(d.b64) };
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async deleteSlot(baseUrl: string, token: string, saveKey: string): Promise<boolean> {
    const base = baseUrl.replace(/\/+$/, '');
    try {
      const r = await fetch(`${base}/api/cloud-saves/${encodeURIComponent(saveKey)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      const d = await r.json();
      return Boolean(r.ok && d?.ok);
    } catch {
      return false;
    }
  }

  public async checkNewerCloudSaveOnBoot(
    baseUrl: string,
    token: string,
    romHash: string,
    localUpdatedAtMs: number
  ): Promise<{ bytes: Uint8Array; updatedAt: number; deviceName: string; slotKind: string } | null> {
    const key = sanitizeKey(`${romHash.slice(0, 32)}_slot1`);
    const list = await this.listSaves(baseUrl, token);
    if (!list.ok) return null;
    const hit = list.items.find((it) => it.key === key || (it.romHash === romHash && it.slotKind === 'slot1'));
    if (!hit || hit.updatedAt <= localUpdatedAtMs + 5000) return null;
    const dl = await this.downloadSlot(baseUrl, token, hit.key);
    if (!dl.ok || !dl.bytes) return null;
    return {
      bytes: dl.bytes,
      updatedAt: hit.updatedAt,
      deviceName: hit.deviceName,
      slotKind: hit.slotKind,
    };
  }
}
