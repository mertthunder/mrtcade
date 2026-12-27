/**
 * Google Drive Cloud Saves (`My Drive/mrtcade Saves/`) — OAuth 2.0 PKCE + Optional AES-256-GCM.
 * Uses minimal `drive.file` scope so mrtcade ONLY sees files it creates itself.
 * Saves remain plain readable files by default inside `mrtcade Saves/`, OR encrypted `.mrtenc`
 * envelopes when the user enables the optional Passphrase Encryption toggle.
 */

export interface SaveMetaEntry {
  key: string; // e.g. `sram/<romHash>.srm` or `states/<romHash>/slot-1.state`
  romHash: string;
  sha256: string;
  updatedAt: number;
  deviceName: string;
  encrypted: boolean;
  size: number;
  driveFileId?: string;
}

export interface SaveManifest {
  version: 1;
  updatedAt: number;
  entries: Record<string, SaveMetaEntry>;
}

const MAGIC = new Uint8Array([0x4d, 0x52, 0x54, 0x43, 0x41, 0x44, 0x45, 0x31]); // "MRTCADE1"
const PBKDF2_ITERS = 150_000;
const TOKEN_STORE_KEY = 'mrtcade.gdrive.token.v1';
const GDRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const ROOT_FOLDER_NAME = 'mrtcade Saves';

function getCrypto(): Crypto {
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.subtle) {
    return globalThis.crypto;
  }
  throw new Error('Web Crypto API unavailable');
}

async function deriveKey(passphrase: string, salt: Uint8Array): Promise<CryptoKey> {
  const c = getCrypto();
  const enc = new TextEncoder().encode(passphrase);
  const baseKey = await c.subtle.importKey('raw', enc, 'PBKDF2', false, ['deriveKey']);
  return c.subtle.deriveKey(
    { name: 'PBKDF2', salt: salt as BufferSource, iterations: PBKDF2_ITERS, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/** Encrypts a save blob with AES-256-GCM + PBKDF2-SHA256 (`MRTCADE1` + 16B salt + 12B IV + ciphertext). */
export async function encryptSaveBlob(plain: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (!passphrase || passphrase.length < 4) {
    throw new Error('Passphrase must be at least 4 characters.');
  }
  const c = getCrypto();
  const salt = c.getRandomValues(new Uint8Array(16));
  const iv = c.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt);
  const ct = new Uint8Array(
    await c.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, key, plain as BufferSource)
  );
  const out = new Uint8Array(MAGIC.byteLength + salt.byteLength + iv.byteLength + ct.byteLength);
  out.set(MAGIC, 0);
  out.set(salt, MAGIC.byteLength);
  out.set(iv, MAGIC.byteLength + salt.byteLength);
  out.set(ct, MAGIC.byteLength + salt.byteLength + iv.byteLength);
  return out;
}

/** Decrypts a `MRTCADE1` AES-256-GCM envelope. Throws if passphrase is wrong or data was tampered. */
export async function decryptSaveBlob(enc: Uint8Array, passphrase: string): Promise<Uint8Array> {
  if (enc.byteLength < MAGIC.byteLength + 16 + 12 + 16) {
    throw new Error('Invalid encrypted save envelope.');
  }
  for (let i = 0; i < MAGIC.byteLength; i++) {
    if (enc[i] !== MAGIC[i]) throw new Error('Not a mrtcade encrypted save file.');
  }
  const salt = enc.slice(MAGIC.byteLength, MAGIC.byteLength + 16);
  const iv = enc.slice(MAGIC.byteLength + 16, MAGIC.byteLength + 28);
  const ct = enc.slice(MAGIC.byteLength + 28);
  const key = await deriveKey(passphrase, salt);
  const plain = await getCrypto().subtle.decrypt(
    { name: 'AES-GCM', iv: iv as BufferSource },
    key,
    ct as BufferSource
  );
  return new Uint8Array(plain);
}

/**
 * Pure conflict resolver comparing local vs remote save metadata.
 * Returns 'synced' | 'upload' | 'download' | 'conflict'.
 */
export function resolveSaveConflict(
  local: Pick<SaveMetaEntry, 'sha256' | 'updatedAt'> | null | undefined,
  remote: Pick<SaveMetaEntry, 'sha256' | 'updatedAt'> | null | undefined,
  lastSyncedSha256?: string | null
): 'upload' | 'download' | 'conflict' | 'synced' {
  if (!local && !remote) return 'synced';
  if (local && !remote) return 'upload';
  if (!local && remote) return 'download';
  if (local!.sha256 === remote!.sha256) return 'synced';

  if (lastSyncedSha256) {
    if (local!.sha256 === lastSyncedSha256 && remote!.sha256 !== lastSyncedSha256) return 'download';
    if (remote!.sha256 === lastSyncedSha256 && local!.sha256 !== lastSyncedSha256) return 'upload';
    if (local!.sha256 !== lastSyncedSha256 && remote!.sha256 !== lastSyncedSha256) return 'conflict';
  }
  // No common ancestor: if timestamps are within 10s or diverged without baseline, surface conflict
  if (Math.abs(local!.updatedAt - remote!.updatedAt) <= 10_000) return 'conflict';
  return local!.updatedAt > remote!.updatedAt ? 'conflict' : 'download';
}

function base64Url(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function createPkcePair(): Promise<{ verifier: string; challenge: string }> {
  const c = getCrypto();
  const raw = c.getRandomValues(new Uint8Array(32));
  const verifier = base64Url(raw);
  const digest = new Uint8Array(await c.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  return { verifier, challenge: base64Url(digest) };
}

interface StoredToken {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  email?: string;
}

export class GoogleDriveCloudSaves {
  private token: StoredToken | null = null;
  private rootFolderId = '';
  private subFolders = new Map<string, string>();

  constructor() {
    this.loadStoredToken();
  }

  private loadStoredToken(): void {
    try {
      const raw = localStorage.getItem(TOKEN_STORE_KEY);
      if (raw) this.token = JSON.parse(raw);
    } catch {}
  }

  private saveStoredToken(tok: StoredToken | null): void {
    this.token = tok;
    try {
      if (tok) localStorage.setItem(TOKEN_STORE_KEY, JSON.stringify(tok));
      else localStorage.removeItem(TOKEN_STORE_KEY);
    } catch {}
  }

  public isConnected(): boolean {
    return Boolean(this.token?.accessToken && this.token.expiresAt > Date.now() + 10_000);
  }

  public getAccountEmail(): string {
    return this.token?.email || '';
  }

  public disconnect(): void {
    this.saveStoredToken(null);
    this.rootFolderId = '';
    this.subFolders.clear();
  }

  public async connectWithPkce(clientId: string): Promise<{ ok: boolean; email?: string; error?: string }> {
    const cid = clientId.trim();
    if (!cid) return { ok: false, error: 'Google OAuth Client ID is required.' };
    const { verifier, challenge } = await createPkcePair();
    const state = base64Url(getCrypto().getRandomValues(new Uint8Array(12)));
    const isTauri = typeof (window as any).__TAURI_INTERNALS__?.invoke === 'function';
    const isApk = Boolean((window as any)?.Capacitor?.isNativePlatform?.());
    const isExe = typeof window !== 'undefined' && /mode=(exe|web)/i.test(window.location.search);
    const redirectUri = isApk
      ? 'mrtcade://oauth/gdrive'
      : isTauri
        ? 'http://127.0.0.1:42813/oauth/gdrive'
        : isExe
          ? `${window.location.origin}/api/oauth/gdrive/callback`
          : `${window.location.origin}/oauth-gdrive.html`;

    const authUrl =
      'https://accounts.google.com/o/oauth2/v2/auth?' +
      new URLSearchParams({
        client_id: cid,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: `${GDRIVE_SCOPE} email`,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        access_type: 'offline',
        prompt: 'consent',
        state,
      }).toString();

    let code = '';
    if (isApk) {
      code = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => {
          window.removeEventListener('mrtcade-deep-link', onLink);
          resolve('');
        }, 180_000);
        const onLink = (ev: Event) => {
          const detail = (ev as CustomEvent<any>).detail;
          if (detail?.host === 'oauth' && detail?.oauthCode && (!detail.oauthState || detail.oauthState === state)) {
            clearTimeout(timer);
            window.removeEventListener('mrtcade-deep-link', onLink);
            resolve(String(detail.oauthCode));
          }
        };
        window.addEventListener('mrtcade-deep-link', onLink);
        window.open(authUrl, '_system');
      });
    } else if (isTauri) {
      const waitPromise = (window as any).__TAURI_INTERNALS__.invoke('gdrive_oauth_wait', { port: 42813 });
      window.open(authUrl, '_blank');
      const res = await waitPromise;
      code = String(res?.code || '');
    } else if (isExe) {
      window.open(authUrl, '_blank');
      const res = await fetch('/api/oauth/gdrive/wait', { cache: 'no-store' }).then((r) => r.json());
      code = String(res?.code || '');
    } else {
      const popup = window.open(authUrl, 'mrtcade-gdrive-oauth', 'width=520,height=640');
      code = await new Promise<string>((resolve) => {
        const timer = setTimeout(() => resolve(''), 120_000);
        const onMsg = (ev: MessageEvent) => {
          if (ev.data?.type === 'mrtcade-gdrive-code' && ev.data?.code) {
            clearTimeout(timer);
            window.removeEventListener('message', onMsg);
            try { popup?.close(); } catch {}
            resolve(String(ev.data.code));
          }
        };
        window.addEventListener('message', onMsg);
      });
    }

    if (!code) return { ok: false, error: 'Google sign-in was cancelled or timed out.' };
    const tokResp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: cid,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri,
      }),
    });
    const tokData = await tokResp.json().catch(() => ({}));
    if (!tokResp.ok || !tokData.access_token) {
      return { ok: false, error: tokData.error_description || 'Token exchange failed.' };
    }
    let email = '';
    try {
      const info = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
        headers: { Authorization: `Bearer ${tokData.access_token}` },
      }).then((r) => r.json());
      email = String(info?.user?.emailAddress || '');
    } catch {}
    this.saveStoredToken({
      accessToken: tokData.access_token,
      refreshToken: tokData.refresh_token,
      expiresAt: Date.now() + Number(tokData.expires_in || 3600) * 1000,
      email,
    });
    return { ok: true, email };
  }

  private authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    if (!this.token?.accessToken) throw new Error('Not signed in to Google Drive.');
    return { Authorization: `Bearer ${this.token.accessToken}`, ...extra };
  }

  private async ensureFolder(name: string, parentId?: string): Promise<string> {
    const qParts = [`name = '${name.replace(/'/g, "\\'")}'`, "mimeType = 'application/vnd.google-apps.folder'", 'trashed = false'];
    if (parentId) qParts.push(`'${parentId}' in parents`);
    const searchUrl = `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=1`;
    const found = await fetch(searchUrl, { headers: this.authHeaders() }).then((r) => r.json());
    if (found?.files?.[0]?.id) return String(found.files[0].id);

    const created = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      headers: this.authHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({
        name,
        mimeType: 'application/vnd.google-apps.folder',
        ...(parentId ? { parents: [parentId] } : {}),
      }),
    }).then((r) => r.json());
    return String(created.id || '');
  }

  public async ensureRootFolders(): Promise<void> {
    if (!this.rootFolderId) {
      this.rootFolderId = await this.ensureFolder(ROOT_FOLDER_NAME);
    }
    for (const sub of ['sram', 'memcards', 'states']) {
      if (!this.subFolders.has(sub)) {
        this.subFolders.set(sub, await this.ensureFolder(sub, this.rootFolderId));
      }
    }
  }

  public async uploadFile(
    folder: 'root' | 'sram' | 'memcards' | 'states',
    fileName: string,
    bytes: Uint8Array,
    passphrase?: string
  ): Promise<{ id: string; encrypted: boolean }> {
    await this.ensureRootFolders();
    const parentId = folder === 'root' ? this.rootFolderId : this.subFolders.get(folder) || this.rootFolderId;
    const shouldEnc = Boolean(passphrase && passphrase.length >= 4);
    const finalBytes = shouldEnc ? await encryptSaveBlob(bytes, passphrase!) : bytes;
    const finalName = shouldEnc && !fileName.endsWith('.mrtenc') ? `${fileName}.mrtenc` : fileName;

    const q = `name = '${finalName.replace(/'/g, "\\'")}' and '${parentId}' in parents and trashed = false`;
    const search = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
      { headers: this.authHeaders() }
    ).then((r) => r.json());
    const existingId = search?.files?.[0]?.id ? String(search.files[0].id) : '';

    const boundary = `mrtcade_${Date.now()}`;
    const meta = existingId ? { name: finalName } : { name: finalName, parents: [parentId] };
    const head = new TextEncoder().encode(
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\nContent-Type: application/octet-stream\r\n\r\n`
    );
    const tail = new TextEncoder().encode(`\r\n--${boundary}--`);
    const body = new Uint8Array(head.byteLength + finalBytes.byteLength + tail.byteLength);
    body.set(head, 0);
    body.set(finalBytes, head.byteLength);
    body.set(tail, head.byteLength + finalBytes.byteLength);

    const url = existingId
      ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existingId)}?uploadType=multipart&fields=id`
      : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
    const resp = await fetch(url, {
      method: existingId ? 'PATCH' : 'POST',
      headers: this.authHeaders({ 'Content-Type': `multipart/related; boundary=${boundary}` }),
      body: body as BufferSource,
    });
    const out = await resp.json();
    if (!resp.ok || !out?.id) throw new Error(out?.error?.message || 'Google Drive upload failed.');
    return { id: String(out.id), encrypted: shouldEnc };
  }

  public async downloadFile(fileId: string, passphrase?: string): Promise<Uint8Array> {
    const resp = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media`, {
      headers: this.authHeaders(),
    });
    if (!resp.ok) throw new Error(`Google Drive download failed (${resp.status}).`);
    const raw = new Uint8Array(await resp.arrayBuffer());
    const isEncrypted = raw.byteLength >= 8 && raw[0] === 0x4d && raw[1] === 0x52 && raw[2] === 0x54 && raw[3] === 0x43;
    if (isEncrypted) {
      if (!passphrase) throw new Error('This cloud save is encrypted. Enter your passphrase first.');
      return decryptSaveBlob(raw, passphrase);
    }
    return raw;
  }

  public async readManifest(): Promise<SaveManifest> {
    await this.ensureRootFolders();
    const q = `name = 'manifest.json' and '${this.rootFolderId}' in parents and trashed = false`;
    const found = await fetch(
      `https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(q)}&fields=files(id)&pageSize=1`,
      { headers: this.authHeaders() }
    ).then((r) => r.json());
    const id = found?.files?.[0]?.id;
    if (!id) return { version: 1, updatedAt: 0, entries: {} };
    const raw = await this.downloadFile(String(id));
    try {
      const parsed = JSON.parse(new TextDecoder().decode(raw));
      return parsed && typeof parsed.entries === 'object'
        ? parsed
        : { version: 1, updatedAt: 0, entries: {} };
    } catch {
      return { version: 1, updatedAt: 0, entries: {} };
    }
  }

  public async writeManifest(manifest: SaveManifest): Promise<void> {
    manifest.updatedAt = Date.now();
    await this.uploadFile('root', 'manifest.json', new TextEncoder().encode(JSON.stringify(manifest, null, 2)));
  }
}

export const gdriveCloudSaves = new GoogleDriveCloudSaves();
