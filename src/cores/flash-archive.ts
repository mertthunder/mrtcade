/**
 * Internet Archive (softwarelibrary_flash) API client for mrtcade Flash Library.
 * - Searches 100,000+ archived Flash (.swf) games via archive.org Advanced Search JSON API
 * - Resolves the primary game .swf via archive.org/metadata/{id}
 * - Downloads with live streaming progress via official cors.archive.org (with EXE /api/ia-fetch fallback)
 */

export interface FlashArchiveItem {
  id: string;
  title: string;
  creator: string;
  year: string;
  downloads: number;
  thumbUrl: string;
  /** Optional local IndexedDB hash if item comes from local cache */
  cachedHash?: string;
  cachedSize?: number;
}

export interface FlashCategory {
  id: string;
  label: string;
  query: string;
  sort?: string;
}

export const FLASH_CATEGORIES: FlashCategory[] = [
  {
    id: 'popular-2p',
    label: 'Popüler 2P',
    query: '(boxhead OR fireboy OR watergirl OR "2 player" OR "2play" OR "bad ice cream" OR "gun mayhem" OR "sports heads" OR "raft wars" OR "super smash flash" OR "chaos faction" OR "head soccer" OR "tank trouble")',
    sort: 'downloads desc',
  },
  {
    id: 'top',
    label: 'En Çok Oynanan',
    query: '',
    sort: 'downloads desc',
  },
  {
    id: 'action',
    label: 'Aksiyon & Dövüş',
    query: '(action OR fight OR stickman OR ninja OR combat OR street OR mayhem OR electricman OR "dad n me")',
    sort: 'downloads desc',
  },
  {
    id: 'shooter',
    label: 'Nişan & Zombi',
    query: '(zombie OR shooter OR boxhead OR strike OR sniper OR gun OR alien OR metal OR madness)',
    sort: 'downloads desc',
  },
  {
    id: 'sports',
    label: 'Spor & Futbol',
    query: '(soccer OR football OR basketball OR sports OR tennis OR golf OR volley OR "head soccer")',
    sort: 'downloads desc',
  },
  {
    id: 'platform',
    label: 'Platform & Co-op',
    query: '(platform OR mario OR sonic OR adventure OR temple OR "fancy pants" OR cactus OR fireboy OR coop)',
    sort: 'downloads desc',
  },
  {
    id: 'racing',
    label: 'Yarış',
    query: '(racing OR race OR drift OR car OR moto OR bike OR truck OR speed)',
    sort: 'downloads desc',
  },
  {
    id: 'cached',
    label: 'Önbellek',
    query: '__CACHED__',
  },
];

function cleanTitle(raw: unknown, fallbackId: string): string {
  const s = Array.isArray(raw) ? String(raw[0] ?? '') : String(raw ?? '');
  const trimmed = s.trim();
  if (!trimmed) return fallbackId.replace(/[_-]+/g, ' ');
  return trimmed.replace(/_/g, ' ');
}

function cleanField(raw: unknown): string {
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim();
  return String(raw ?? '').trim();
}

export async function searchFlashArchive(options: {
  query?: string;
  categoryQuery?: string;
  sort?: string;
  page?: number;
  rows?: number;
}): Promise<{ items: FlashArchiveItem[]; total: number }> {
  const page = Math.max(1, options.page ?? 1);
  const rows = Math.max(6, Math.min(48, options.rows ?? 24));
  const sort = options.sort || 'downloads desc';

  const parts: string[] = ['collection:softwarelibrary_flash'];
  const userQ = (options.query ?? '').trim();
  const catQ = (options.categoryQuery ?? '').trim();

  if (userQ) {
    // Escape quotes and build friendly title/general query
    const safe = userQ.replace(/["\\]/g, ' ').trim();
    const tokens = safe.split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      const expr = tokens.map((t) => `(title:*${t}* OR identifier:*${t}* OR subject:*${t}*)`).join(' AND ');
      parts.push(`(${expr})`);
    }
  } else if (catQ) {
    parts.push(catQ);
  }

  const q = parts.join(' AND ');
  const url =
    `https://archive.org/advancedsearch.php?q=${encodeURIComponent(q)}` +
    `&fl[]=identifier&fl[]=title&fl[]=creator&fl[]=year&fl[]=downloads` +
    `&sort[]=${encodeURIComponent(sort)}` +
    `&rows=${rows}&page=${page}&output=json`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Arşiv araması başarısız (HTTP ${res.status})`);
  }
  const data = await res.json();
  const docs: any[] = data?.response?.docs ?? [];
  const total = Number(data?.response?.numFound ?? docs.length);

  const items: FlashArchiveItem[] = docs
    .filter((d) => d && typeof d.identifier === 'string')
    .map((d) => ({
      id: d.identifier,
      title: cleanTitle(d.title, d.identifier),
      creator: cleanField(d.creator),
      year: cleanField(d.year).slice(0, 4),
      downloads: Number(d.downloads ?? 0),
      thumbUrl: `https://archive.org/services/img/${encodeURIComponent(d.identifier)}`,
    }));

  return { items, total };
}

export async function resolvePrimarySwfFile(
  identifier: string
): Promise<{ fileName: string; size: number }> {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  if (!res.ok) {
    throw new Error(`Oyun bilgisi alınamadı (HTTP ${res.status})`);
  }
  const meta = await res.json();
  const files: any[] = Array.isArray(meta?.files) ? meta.files : [];

  const swfs = files
    .filter((f) => typeof f?.name === 'string' && f.name.toLowerCase().endsWith('.swf'))
    .map((f) => ({
      fileName: String(f.name),
      size: Number(f.size ?? 0),
    }))
    .sort((a, b) => b.size - a.size); // Largest .swf is almost always the real game (not a tiny preloader)

  if (swfs.length === 0) {
    throw new Error('Bu arşiv kaydında çalıştırılabilir .swf dosyası bulunamadı.');
  }
  return swfs[0];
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

async function readResponseWithProgress(
  res: Response,
  expectedSize: number,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  const total = Number(res.headers.get('content-length') || expectedSize || 0);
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

/**
 * Downloads the resolved .swf file from Internet Archive with streaming progress.
 * Uses official cors.archive.org first, falling back to local mrtcade.exe /api/ia-fetch proxy if needed.
 */
export async function downloadFlashSwf(
  identifier: string,
  fileName: string,
  expectedSize: number,
  onProgress?: (pct: number) => void
): Promise<Uint8Array> {
  const encodedPath = fileName
    .split('/')
    .map((seg) => encodeURIComponent(seg))
    .join('/');

  const urls: string[] = [
    `https://cors.archive.org/cors/${encodeURIComponent(identifier)}/${encodedPath}`,
  ];

  if (isRunningUnderExeLoopback()) {
    urls.push(
      `/api/ia-fetch?id=${encodeURIComponent(identifier)}&file=${encodeURIComponent(fileName)}`
    );
  }

  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const bytes = await readResponseWithProgress(res, expectedSize, onProgress);
      if (bytes.byteLength < 16) {
        lastErr = new Error('İndirilen SWF dosyası boş veya geçersiz.');
        continue;
      }
      return bytes;
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(`SWF indirilemedi: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}

export function formatDownloadCount(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}
