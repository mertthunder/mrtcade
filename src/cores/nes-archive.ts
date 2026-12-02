/**
 * Homebrew Hub (hh3.gbdev.io) NES Archive API client for mrtcade.
 * - Searches curated open-source & homebrew NES (.nes) ROMs via official CORS-enabled API
 * - Zero server disk usage: ROMs and screenshots stream directly from hh3.gbdev.io
 * - Supports instant peer link pushing (ROM_ARCHIVE_PUSH) + IndexedDB caching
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
}): Promise<{ items: NesArchiveItem[]; pageCurrent: number; pageTotal: number; totalApprox: number }> {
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

  const res = await fetch(`${HH_BASE}/api/search?${params.toString()}`);
  if (!res.ok) {
    throw new Error(`NES arşivi araması başarısız (HTTP ${res.status})`);
  }

  const data = await res.json();
  const entries: any[] = Array.isArray(data?.entries) ? data.entries : [];
  const pageCurrent = Math.max(1, Number(data?.page_current ?? page));
  const pageTotal = Math.max(1, Number(data?.page_total ?? 1));
  const resultsCount = Number(data?.results ?? entries.length);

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

  const totalApprox = pageTotal <= 1 ? items.length : Math.max(items.length, pageTotal * resultsCount);
  return { items, pageCurrent, pageTotal, totalApprox };
}

export function isAllowedNesArchiveUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && u.hostname === 'hh3.gbdev.io' && u.pathname.startsWith('/static/');
  } catch {
    return false;
  }
}

export async function downloadNesRom(
  downloadUrl: string,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  if (!isAllowedNesArchiveUrl(downloadUrl)) {
    throw new Error('Geçersiz NES arşiv bağlantısı.');
  }

  const res = await fetch(downloadUrl);
  if (!res.ok) {
    throw new Error(`NES ROM indirilemedi (HTTP ${res.status})`);
  }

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

  if (full.byteLength < 16) {
    throw new Error('İndirilen .nes dosyası boş veya geçersiz.');
  }

  onProgress?.(100);
  return full;
}
