/**
 * Open PlayStation 1 (PSX) Homebrew, Net Yaroze & Playable Demo Archive API client.
 * Powered by Internet Archive's open JSON search & metadata APIs (archive.org).
 * - Zero copyrighted commercial ROM hosting; queries open homebrew, Net Yaroze & demo collections
 * - Resolves playable .chd / .pbp / .iso / .bin disc images via archive.org/metadata/{id}
 * - Streams with live progress via cors.archive.org (with local mrtcade.exe /api/ia-fetch fallback)
 */

export interface Ps1ArchiveItem {
  id: string;
  title: string;
  creator: string;
  year: string;
  downloads: number;
  thumbUrl: string;
  cachedHash?: string;
  cachedSize?: number;
}

export interface Ps1Category {
  id: string;
  label: string;
  query: string;
  sort?: string;
}

export const PS1_CATEGORIES: Ps1Category[] = [
  {
    id: 'homebrew',
    label: 'PS1 Homebrew',
    query: '(subject:homebrew OR title:homebrew OR description:homebrew)',
    sort: 'downloads desc',
  },
  {
    id: 'net-yaroze',
    label: 'Net Yaroze',
    query: '(title:"net yaroze" OR subject:"net yaroze" OR subject:net_yaroze OR description:"net yaroze")',
    sort: 'downloads desc',
  },
  {
    id: 'demos',
    label: 'Demo Diskler',
    query: '(title:demo OR subject:demo OR title:sampler)',
    sort: 'downloads desc',
  },
  {
    id: 'cached',
    label: 'Önbellek',
    query: '__CACHED__',
  },
];

function cleanField(raw: unknown): string {
  if (Array.isArray(raw)) return String(raw[0] ?? '').trim();
  return String(raw ?? '').trim();
}

function cleanTitle(raw: unknown, fallbackId: string): string {
  const s = cleanField(raw);
  return s ? s.replace(/_/g, ' ') : fallbackId.replace(/[_-]+/g, ' ');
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

export async function searchPs1Archive(options: {
  query?: string;
  categoryQuery?: string;
  sort?: string;
  page?: number;
  rows?: number;
}): Promise<{ items: Ps1ArchiveItem[]; total: number }> {
  const page = Math.max(1, options.page ?? 1);
  const rows = Math.max(6, Math.min(36, options.rows ?? 20));
  const sort = options.sort || 'downloads desc';

  const parts: string[] = [
    'mediatype:software',
    '(playstation OR ps1 OR psx)',
    '(subject:homebrew OR subject:demo OR title:demo OR title:homebrew OR title:"net yaroze" OR subject:net_yaroze)',
  ];

  const userQ = (options.query ?? '').trim();
  const catQ = (options.categoryQuery ?? '').trim();
  if (userQ) {
    const safe = userQ.replace(/["\\]/g, ' ').trim();
    const tokens = safe.split(/\s+/).filter(Boolean);
    if (tokens.length > 0) {
      parts.push(`(${tokens.map((t) => `(title:*${t}* OR identifier:*${t}* OR subject:*${t}*)`).join(' AND ')})`);
    }
  } else if (catQ && catQ !== '__CACHED__') {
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
    throw new Error(`PS1 arşiv araması başarısız (HTTP ${res.status})`);
  }
  const data = await res.json();
  const docs: any[] = data?.response?.docs ?? [];
  const total = Number(data?.response?.numFound ?? docs.length);

  const items: Ps1ArchiveItem[] = docs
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

const PS1_EXT_PRIORITY = ['.chd', '.pbp', '.iso', '.bin', '.img'];
const MAX_PS1_ARCHIVE_BYTES = 450 * 1024 * 1024; // 450 MB safety cap

export async function resolvePlayablePs1File(
  identifier: string
): Promise<{ fileName: string; size: number }> {
  const res = await fetch(`https://archive.org/metadata/${encodeURIComponent(identifier)}`);
  if (!res.ok) {
    throw new Error(`PS1 disk bilgisi alınamadı (HTTP ${res.status})`);
  }
  const meta = await res.json();
  const files: any[] = Array.isArray(meta?.files) ? meta.files : [];

  for (const ext of PS1_EXT_PRIORITY) {
    const matches = files
      .filter((f) => typeof f?.name === 'string' && f.name.toLowerCase().endsWith(ext))
      .map((f) => ({ fileName: String(f.name), size: Number(f.size ?? 0) }))
      .filter((f) => f.size > 16 * 1024 && f.size <= MAX_PS1_ARCHIVE_BYTES)
      .sort((a, b) => a.size - b.size); // Prefer compact disc / single-track playable file
    if (matches.length > 0) {
      return matches[0];
    }
  }

  throw new Error('Bu kayıtta doğrudan çalıştırılabilir .chd / .pbp / .iso / .bin PS1 dosyası bulunamadı.');
}

async function readStreamWithProgress(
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

export async function downloadPs1Disc(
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
    urls.push(`/api/ia-fetch?id=${encodeURIComponent(identifier)}&file=${encodeURIComponent(fileName)}`);
  }

  let lastErr: unknown = null;
  for (const url of urls) {
    try {
      const res = await fetch(url);
      if (!res.ok) {
        lastErr = new Error(`HTTP ${res.status}`);
        continue;
      }
      const bytes = await readStreamWithProgress(res, expectedSize, onProgress);
      if (bytes.byteLength < 1024) {
        lastErr = new Error('İndirilen PS1 dosyası boş veya geçersiz.');
        continue;
      }
      return bytes;
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(`PS1 diski indirilemedi: ${lastErr instanceof Error ? lastErr.message : String(lastErr)}`);
}
