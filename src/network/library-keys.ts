/**
 * Custom Library Key resolver for mrtcade.online and open-source community relay servers.
 * Protocol: mrtcade-library/v1
 *
 * Supported input formats:
 *   - "my-key"                           -> resolves against default mrtcade.online
 *   - "my-key@arcade.example.com"        -> resolves against https://arcade.example.com
 *   - "my-key@http://192.168.1.10:8787"  -> resolves against local/LAN community relay
 *   - "https://arcade.example.com#my-key"
 */

import type { SavedLibraryKey } from '../settings';

export interface ResolvedLibraryGame {
  id: string;
  title: string;
  consoleType: string;
  fileName: string;
  size: number;
  description: string;
  coverUrl: string;
  videoId: string;
  videoStartSec: number;
  downloadUrl: string;
  sourceKind?: string;
  collectionKey?: string;
  collectionName?: string;
  serverOrigin?: string;
}

export interface ResolvedLibraryCollection {
  key: string;
  name: string;
  description: string;
  author: string;
  accent: string;
  serverName: string;
  serverUrl: string; // '' for default mrtcade.online, else normalized https://...
  games: ResolvedLibraryGame[];
}

export const DEFAULT_MRTCADE_ORIGIN = 'https://mrtcade.online';

export function normalizeServerOrigin(raw: string): string {
  const s = (raw || '').trim().replace(/\/+$/, '');
  if (!s) return DEFAULT_MRTCADE_ORIGIN;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/i.test(s)) {
    return `http://${s}`;
  }
  return `https://${s}`;
}

export function parseLibraryKeyInput(rawInput: string): { key: string; serverUrl: string } | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  // Format: https://host.tld#my-key
  if (/^https?:\/\//i.test(trimmed) && trimmed.includes('#')) {
    const hashIdx = trimmed.indexOf('#');
    const serverPart = trimmed.slice(0, hashIdx).trim().replace(/\/+$/, '');
    const keyPart = trimmed.slice(hashIdx + 1).trim();
    if (!keyPart) return null;
    return { key: keyPart, serverUrl: serverPart };
  }

  // Format: my-key@host.tld or my-key@http://ip:port
  const atIdx = trimmed.indexOf('@');
  if (atIdx > 0 && atIdx < trimmed.length - 1) {
    const keyPart = trimmed.slice(0, atIdx).trim();
    const hostPart = trimmed.slice(atIdx + 1).trim();
    if (!keyPart || !hostPart) return null;
    const norm = normalizeServerOrigin(hostPart);
    return { key: keyPart, serverUrl: norm === DEFAULT_MRTCADE_ORIGIN ? '' : norm };
  }

  return { key: trimmed, serverUrl: '' };
}

export function formatLibraryKeyHandle(entry: Pick<SavedLibraryKey, 'key' | 'serverUrl'>): string {
  if (!entry.serverUrl) return entry.key;
  const shortHost = entry.serverUrl.replace(/^https?:\/\//i, '').replace(/\/+$/, '');
  return `${entry.key}@${shortHost}`;
}

function absolutize(url: string, origin: string): string {
  if (!url) return '';
  if (/^https?:\/\//i.test(url) || url.startsWith('data:')) return url;
  if (url.startsWith('/')) return `${origin}${url}`;
  return `${origin}/${url}`;
}

export async function resolveLibraryKey(
  key: string,
  serverUrl = '',
): Promise<ResolvedLibraryCollection> {
  const origin = normalizeServerOrigin(serverUrl);
  const url = `${origin}/api/library/resolve?key=${encodeURIComponent(key.trim())}`;
  const res = await fetch(url, { cache: 'no-store' });
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    throw new Error(`Invalid response from ${origin} (HTTP ${res.status})`);
  }
  if (!res.ok || !data?.ok || !data?.collection) {
    throw new Error(data?.error || `Library key not found (HTTP ${res.status})`);
  }
  const col = data.collection;
  const rawGames: any[] = Array.isArray(data.games) ? data.games : [];
  const games: ResolvedLibraryGame[] = rawGames.map((g) => ({
    id: String(g.id || ''),
    title: String(g.title || g.fileName || 'Untitled'),
    consoleType: String(g.consoleType || 'nes').toLowerCase(),
    fileName: String(g.fileName || `${g.title || 'game'}.rom`),
    size: Number(g.size || 0),
    description: String(g.description || ''),
    coverUrl: absolutize(String(g.coverUrl || ''), origin),
    videoId: String(g.videoId || ''),
    videoStartSec: Number(g.videoStartSec || 0),
    downloadUrl: absolutize(
      String(g.downloadUrl || `/api/library/download/${encodeURIComponent(g.id || '')}?key=${encodeURIComponent(key)}`),
      origin,
    ),
    sourceKind: String(g.sourceKind || 'relay'),
    collectionKey: String(col.key || key),
    collectionName: String(col.name || key),
    serverOrigin: origin,
  }));

  return {
    key: String(col.key || key),
    name: String(col.name || key),
    description: String(col.description || ''),
    author: String(col.author || 'Community'),
    accent: String(col.accent || '#ff6a2b'),
    serverName: String(col.serverName || origin.replace(/^https?:\/\//i, '')),
    serverUrl: origin === DEFAULT_MRTCADE_ORIGIN ? '' : origin,
    games,
  };
}
