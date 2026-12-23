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

function pickPlayableRomFile(files: unknown, platform: 'NES' | 'GBA'): string {
  if (!Array.isArray(files)) return '';
  const list = files.filter((f) => f && typeof (f as any).filename === 'string') as Array<{
    filename: string;
    playable?: boolean;
    default?: boolean;
  }>;

  const isTarget = (name: string) => {
    const lo = name.toLowerCase();
    if (platform === 'GBA') return lo.endsWith('.gba') || lo.endsWith('.gb') || lo.endsWith('.gbc');
    return lo.endsWith('.nes');
  };
  const preferred =
    list.find((f) => f.default && f.playable && isTarget(f.filename)) ||
    list.find((f) => f.playable && isTarget(f.filename)) ||
    list.find((f) => isTarget(f.filename));

  return preferred ? preferred.filename : '';
}

export async function searchHomebrewArchive(options: {
  platform: 'NES' | 'GBA';
  query?: string;
  tag?: string;
  page?: number;
  results?: number;
  serverBaseUrl?: string;
}): Promise<{ items: NesArchiveItem[]; pageCurrent: number; pageTotal: number; totalCount: number }> {
  const page = Math.max(1, options.page ?? 1);
  const results = Math.max(6, Math.min(30, options.results ?? 24));
  const platform = options.platform === 'GBA' ? 'GBA' : 'NES';

  const params = new URLSearchParams({
    platform,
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
    endpoints.push(`${serverBase}/api/hh-archive/search?${qs}`);
    if (platform === 'NES') endpoints.push(`${serverBase}/api/nes-archive/search?${qs}`);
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
    throw new Error(`${platform} arşivi alınamadı: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
  }

  const entries: any[] = Array.isArray(data?.entries) ? data.entries : [];
  const pageCurrent = Math.max(1, Number(data?.page_current ?? page));
  const pageTotal = Math.max(1, Number(data?.page_total ?? 1));
  const totalCount = Math.max(entries.length, Number(data?.results ?? entries.length));

  const items: NesArchiveItem[] = [];
  for (const e of entries) {
    if (!e || typeof e.slug !== 'string') continue;
    const fileName = pickPlayableRomFile(e.files, platform);
    if (!fileName) continue;

    const fallbackBase = platform === 'GBA' ? 'database-gba' : 'database-nes';
    const basepath = typeof e.basepath === 'string' && e.basepath ? e.basepath : fallbackBase;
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

export async function searchNesArchive(options: {
  query?: string;
  tag?: string;
  page?: number;
  results?: number;
  serverBaseUrl?: string;
}): Promise<{ items: NesArchiveItem[]; pageCurrent: number; pageTotal: number; totalCount: number }> {
  return searchHomebrewArchive({ ...options, platform: 'NES' });
}

export async function searchGbaArchive(options: {
  query?: string;
  tag?: string;
  page?: number;
  results?: number;
  serverBaseUrl?: string;
}): Promise<{ items: NesArchiveItem[]; pageCurrent: number; pageTotal: number; totalCount: number }> {
  return searchHomebrewArchive({ ...options, platform: 'GBA' });
}

export interface CustomServerGameItem {
  id: string;
  title: string;
  consoleType: 'nes' | 'snes' | 'gba' | 'sega' | 'ps1' | 'ps2' | 'xbox' | 'flash';
  fileName: string;
  downloadUrl: string;
  coverUrl: string;
  videoId?: string;
  videoStartSec?: number;
  description: string;
  tags: string[];
  size: number;
  featured: boolean;
  createdAt: number;
}

export async function fetchCustomServerGames(
  serverBaseUrl?: string,
  consoleFilter?: string
): Promise<CustomServerGameItem[]> {
  const base = (serverBaseUrl || 'https://mrtcade.online').trim().replace(/\/+$/, '');
  const qs = consoleFilter && consoleFilter !== 'all' ? `?console=${encodeURIComponent(consoleFilter)}` : '';
  const res = await fetch(`${base}/api/custom-games${qs}`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Özel kütüphane alınamadı (HTTP ${res.status})`);
  const data = await res.json();
  const list: any[] = Array.isArray(data?.games) ? data.games : [];
  return list.map((g) => {
    const rawUrl = String(g.downloadUrl || '');
    const resolvedUrl = rawUrl.startsWith('/') ? `${base}${rawUrl}` : rawUrl;
    const rawCover = String(g.coverUrl || '');
    const resolvedCover = rawCover.startsWith('/') ? `${base}${rawCover}` : rawCover;
    return {
      id: String(g.id || ''),
      title: String(g.title || g.fileName || 'Oyun'),
      consoleType: (['nes', 'snes', 'gba', 'sega', 'ps1', 'flash'].includes(g.consoleType) ? g.consoleType : 'nes') as CustomServerGameItem['consoleType'],
      fileName: String(g.fileName || 'game.rom'),
      downloadUrl: resolvedUrl,
      coverUrl: resolvedCover,
      videoId: /^[A-Za-z0-9_-]{11}$/.test(String(g.videoId || '')) ? String(g.videoId) : '',
      videoStartSec: Math.max(0, Number(g.videoStartSec || 0)) | 0,
      description: String(g.description || ''),
      tags: Array.isArray(g.tags) ? g.tags.map(String).slice(0, 4) : [],
      size: Number(g.size || 0),
      featured: Boolean(g.featured),
      createdAt: Number(g.createdAt || 0),
    };
  });
}

export async function downloadCustomGameRom(
  downloadUrl: string,
  onProgress?: (pct: number) => void,
  opts?: { signal?: AbortSignal; onChunk?: (bytes: number) => Promise<void> }
): Promise<Uint8Array> {
  const res = await fetch(downloadUrl, { signal: opts?.signal });
  if (!res.ok) throw new Error(`ROM indirilemedi (HTTP ${res.status})`);
  const bytes = await readStreamWithProgress(res, onProgress, opts?.onChunk);
  if (bytes.byteLength < 16) throw new Error('İndirilen ROM dosyası boş veya geçersiz.');
  return bytes;
}

export function isAllowedNesArchiveUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'hh3.gbdev.io' && u.pathname.startsWith('/static/');
  } catch {
    return false;
  }
}

async function readStreamWithProgress(
  res: Response,
  onProgress?: (pct: number) => void,
  onChunk?: (bytes: number) => Promise<void>
): Promise<Uint8Array> {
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
      if (onChunk) await onChunk(value.byteLength);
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
