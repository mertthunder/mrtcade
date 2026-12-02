/**
 * Homebrew Hub (hh3.gbdev.io) NES Archive API client for mrtcade.
 * - Searches curated open-source & homebrew NES (.nes) ROMs
 * - Uses local mrtcade.exe proxy (/api/hh-search) or mrtcade.online CORS proxy first
 *   because hh3.gbdev.io does not send ACAO headers for 127.0.0.1 origins.
 * - Zero server disk usage: ROMs & screenshots stream directly from hh3.gbdev.io (ACAO: *)
 */

export interface NesArchiveItem {
  id: string;
  title: string;
  developer: string;
  year: string;
  tags: string[];
  fileName: string;
  downloadUrl: string;
  thumbUrl: string;
  license: string;
  /** Optional local IndexedDB hash if item comes from local cache */
  cachedHash?: string;
  cachedSize?: number;
}

export interface NesCategory {
  id: string;
  label: string;
  tag: string;
}

export const NES_CATEGORIES: NesCategory[] = [
  { id: 'all', label: 'Tümü', tag: '' },
  { id: 'action', label: 'Aksiyon', tag: 'action' },
  { id: 'platform', label: 'Platform', tag: 'platform' },
  { id: 'puzzle', label: 'Bulmaca', tag: 'puzzle' },
  { id: 'arcade', label: 'Arcade', tag: 'arcade' },
  { id: 'adventure', label: 'Macera', tag: 'adventure' },
  { id: 'shooter', label: 'Nişan', tag: 'shooter' },
  { id: 'cached', label: 'Önbellek', tag: '__CACHED__' },
];

const HH_BASE = 'https://hh3.gbdev.io';

function encodePathSegments(path: string): string {
  return path
    .split('/')
    .map((s) => encodeURIComponent(s))
    .join('/');
}

function isRunningUnderExeLoopback(): boolean {
  try {
    const params = new URLSearchParams(window.location.search);
    return (
      window.location.hostname === '127.0.0.1' &&
      (params.get('mode') === 'exe' || params.get('mode') === 'web')
    );
  } catch {
    return false;
  }
}

function extractDeveloper(raw: unknown): string {
  if (typeof raw === 'string') return raw.trim();
  if (Array.isArray(raw)) {
    const names = raw
      .map((item) => {
        if (typeof item === 'string') return item.trim();
        if (item && typeof item === 'object' && typeof (item as any).name === 'string') {
          return (item as any).name.trim();
        }
        return '';
      })
      .filter(Boolean);
    return names.slice(0, 2).join(', ');
  }
  return '';
}

function pickPlayableNesFile(files: unknown): string {
  if (!Array.isArray(files)) return '';
  const list = files.filter((f) => f && typeof (f as any).filename === 'string') as Array<{
    filename: string;
    playable?: boolean;
    default?: boolean;
  }>;

  const isNes = (name: string) => name.toLowerCase().endsWith('.nes');
  const preferred =
    list.find((f) => f.default && f.playable && isNes(f.filename)) ||
    list.find((f) => f.playable && isNes(f.filename)) ||
    list.find((f) => isNes(f.filename));

  return preferred ? preferred.filename : '';
}

export async function searchNesArchive(options: {
  query?: string;
  tag?: string;
  page?: number;
  results?: number;
  serverBaseUrl?: string;
}): Promise<{ items: NesArchiveItem[]; pageCurrent: number; pageTotal: number; totalCount: number }> {
  const page = Math.max(1, options.page ?? 1);
  const results = Math.max(6, Math.min(30, options.results ?? 24));

  const params = new URLSearchParams({
    platform: 'NES',
    results: String(results),
    page: String(page),
  });

  const q = (options.query ?? '').trim();
  const tag = (options.tag ?? '').trim();
  if (q) params.set('q', q);
  if (tag && tag !== '__CACHED__') params.set('tags', tag);

  const qs = params.toString();
  const endpoints: string[] = [];
  if (isRunningUnderExeLoopback()) {
    endpoints.push(`/api/hh-search?${qs}`);
  }
  const serverBase = (options.serverBaseUrl || 'https://mrtcade.online').trim().replace(/\/+$/, '');
  if (serverBase) {
    endpoints.push(`${serverBase}/api/nes-archive/search?${qs}`);
  }
  endpoints.push(`${HH_BASE}/api/search?${qs}`);

  let data: any = null;
  let lastErr: unknown = null;
  for (const url of endpoints) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      data = await res.json();
      break;
    } catch (err) {
      lastErr = err;
    }
  }

  if (!data) {
    throw new Error(`NES arşivi alınamadı: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
  }

  const entries: any[] = Array.isArray(data?.entries) ? data.entries : [];
  const pageCurrent = Math.max(1, Number(data?.page_current ?? page));
  const pageTotal = Math.max(1, Number(data?.page_total ?? 1));
  const totalCount = Math.max(entries.length, Number(data?.results ?? entries.length));

  const items: NesArchiveItem[] = [];
  for (const e of entries) {
    if (!e || typeof e.slug !== 'string') continue;
    const fileName = pickPlayableNesFile(e.files);
    if (!fileName) continue;

    const basepath = typeof e.basepath === 'string' && e.basepath ? e.basepath : 'database-nes';
    const slugEnc = encodeURIComponent(e.slug);
    const downloadUrl = `${HH_BASE}/static/${encodePathSegments(basepath)}/entries/${slugEnc}/${encodePathSegments(fileName)}`;

    const shot = Array.isArray(e.screenshots) && typeof e.screenshots[0] === 'string' ? e.screenshots[0] : '';
    const thumbUrl = shot
      ? `${HH_BASE}/static/${encodePathSegments(basepath)}/entries/${slugEnc}/${encodePathSegments(shot)}`
      : '';

    const tags: string[] = Array.isArray(e.tags)
      ? e.tags.filter((t: unknown): t is string => typeof t === 'string').slice(0, 3)
      : [];

    items.push({
      id: e.slug,
      title: String(e.title || e.slug).trim(),
      developer: extractDeveloper(e.developer),
      year: String(e.date ?? '').slice(0, 4),
      tags,
      fileName,
      downloadUrl,
      thumbUrl,
      license: typeof e.gameLicense === 'string' ? e.gameLicense : '',
    });
  }

  return { items, pageCurrent, pageTotal, totalCount };
}

export function isAllowedNesArchiveUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'hh3.gbdev.io' && u.pathname.startsWith('/static/');
  } catch {
    return false;
  }
}

async function readStreamWithProgress(res: Response, onProgress?: (pct: number) => void): Promise<Uint8Array> {
  const total = Number(res.headers.get('content-length') || 0);
  if (!res.body || typeof res.body.getReader !== 'function') {
    const buf = new Uint8Array(await res.arrayBuffer());
    onProgress?.(100);
    return buf;
  }

  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let received = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) {
        onProgress?.(Math.min(99, Math.floor((received / total) * 100)));
      }
    }
  }

  const full = new Uint8Array(received);
  let offset = 0;
  for (const c of chunks) {
    full.set(c, offset);
    offset += c.byteLength;
  }
  onProgress?.(100);
  return full;
}

export async function downloadNesRom(
  downloadUrl: string,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  if (!isAllowedNesArchiveUrl(downloadUrl)) {
    throw new Error('Geçersiz NES arşiv bağlantısı.');
  }

  const urls = [downloadUrl];
  if (isRunningUnderExeLoopback()) {
    urls.push(`/api/hh-fetch?url=${encodeURIComponent(downloadUrl)}`);
  }

  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const bytes = await readStreamWithProgress(res, onProgress);
      if (bytes.byteLength < 16) {
        lastErr = new Error('İndirilen .nes dosyası boş veya geçersiz.');
        continue;
      }
      return bytes;
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(`NES ROM indirilemedi: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}
