/**
 * Custom Collections, Completion Status Tags, Star Ratings & Series Grouping (v3.4.0 Wave 1).
 */

export type CompletionStatus = 'none' | 'playing' | 'beaten' | 'mastered' | 'backlog';

export interface GameMetaTag {
  rating: 0 | 1 | 2 | 3 | 4 | 5;
  status: CompletionStatus;
  collections: string[];
}

export interface CollectionsStoreData {
  customShelves: string[];
  tags: Record<string, GameMetaTag>;
}

const STORAGE_KEY = 'mrtcade.collections.v1';

const SERIES_PATTERNS: Array<{ name: string; re: RegExp }> = [
  { name: 'Metal Slug', re: /\bmetal\s*slug\b/i },
  { name: 'Contra', re: /\b(contra|super\s*c|probotector)\b/i },
  { name: 'Super Mario', re: /\b(super\s*mario|mario\s*kart|mario\s*bros|smb\d|yoshi'?s?\s*island)\b/i },
  { name: 'Sonic', re: /\bsonic\b/i },
  { name: 'Bomberman', re: /\bbomberman\b/i },
  { name: 'Mega Man', re: /\b(mega\s*man|rockman)\b/i },
  { name: 'Castlevania', re: /\b(castlevania|symphony\s*of\s*the\s*night|aria\s*of\s*sorrow)\b/i },
  { name: 'Resident Evil', re: /\b(resident\s*evil|biohazard)\b/i },
  { name: 'Final Fantasy', re: /\bfinal\s*fantasy\b/i },
  { name: 'Street Fighter', re: /\bstreet\s*fighter\b/i },
  { name: 'Streets of Rage', re: /\b(streets\s*of\s*rage|bare\s*knuckle)\b/i },
  { name: 'Tekken', re: /\btekken\b/i },
  { name: 'Crash Bandicoot', re: /\bcrash\s*(bandicoot|team\s*racing|bash|warped|cortex)\b/i },
  { name: 'Pokemon', re: /\bpok[eé]mon\b/i },
  { name: 'Zelda', re: /\b(zelda|link\s*to\s*the\s*past|minish\s*cap|ocarina|majora)\b/i },
  { name: 'Metroid', re: /\bmetroid\b/i },
  { name: 'Kirby', re: /\bkirby\b/i },
  { name: 'Donkey Kong', re: /\bdonkey\s*kong\b/i },
  { name: 'Grand Theft Auto', re: /\b(grand\s*theft\s*auto|gta)\b/i },
  { name: 'Halo', re: /\bhalo\b/i },
  { name: 'God of War', re: /\bgod\s*of\s*war\b/i },
];

export function detectGameSeries(title: string): string | null {
  const clean = String(title || '').trim();
  if (!clean) return null;
  for (const p of SERIES_PATTERNS) {
    if (p.re.test(clean)) return p.name;
  }
  return null;
}

function readData(): CollectionsStoreData {
  if (typeof localStorage === 'undefined') return { customShelves: [], tags: {} };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { customShelves: [], tags: {} };
    const parsed = JSON.parse(raw);
    return {
      customShelves: Array.isArray(parsed?.customShelves)
        ? parsed.customShelves.filter((x: any) => typeof x === 'string' && x.trim().length > 0)
        : [],
      tags: parsed?.tags && typeof parsed.tags === 'object' ? parsed.tags : {},
    };
  } catch {
    return { customShelves: [], tags: {} };
  }
}

function writeData(data: CollectionsStoreData): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

export function normalizeCollectionKey(gameKey: string): string {
  return String(gameKey || '').trim().toLowerCase();
}

export function listCustomShelves(): string[] {
  return readData().customShelves;
}

export function createCustomShelf(name: string): string[] {
  const clean = String(name || '').trim().slice(0, 28);
  if (!clean) return listCustomShelves();
  const data = readData();
  if (!data.customShelves.some((s) => s.toLowerCase() === clean.toLowerCase())) {
    data.customShelves.push(clean);
    writeData(data);
  }
  return data.customShelves;
}

export function deleteCustomShelf(name: string): string[] {
  const low = String(name || '').trim().toLowerCase();
  const data = readData();
  data.customShelves = data.customShelves.filter((s) => s.toLowerCase() !== low);
  for (const key of Object.keys(data.tags)) {
    const t = data.tags[key];
    if (Array.isArray(t?.collections)) {
      t.collections = t.collections.filter((c) => c.toLowerCase() !== low);
    }
  }
  writeData(data);
  return data.customShelves;
}

export function getGameMetaTag(gameKey: string): GameMetaTag {
  const k = normalizeCollectionKey(gameKey);
  const tag = readData().tags[k];
  if (!tag) return { rating: 0, status: 'none', collections: [] };
  const rating = Math.max(0, Math.min(5, Math.floor(Number(tag.rating) || 0))) as 0 | 1 | 2 | 3 | 4 | 5;
  const allowed: CompletionStatus[] = ['none', 'playing', 'beaten', 'mastered', 'backlog'];
  const status: CompletionStatus = allowed.includes(tag.status) ? tag.status : 'none';
  const collections = Array.isArray(tag.collections) ? [...tag.collections] : [];
  return { rating, status, collections };
}

export function setGameMetaTag(gameKey: string, patch: Partial<GameMetaTag>): GameMetaTag {
  const k = normalizeCollectionKey(gameKey);
  const data = readData();
  const prev = getGameMetaTag(k);
  const next: GameMetaTag = {
    rating: patch.rating !== undefined ? (Math.max(0, Math.min(5, Math.floor(patch.rating))) as 0 | 1 | 2 | 3 | 4 | 5) : prev.rating,
    status: patch.status !== undefined ? patch.status : prev.status,
    collections: patch.collections !== undefined ? Array.from(new Set(patch.collections.map((c) => c.trim()).filter(Boolean))) : prev.collections,
  };
  if (next.rating === 0 && next.status === 'none' && next.collections.length === 0) {
    delete data.tags[k];
  } else {
    data.tags[k] = next;
  }
  writeData(data);
  return next;
}

export function toggleGameInShelf(gameKey: string, shelfName: string): GameMetaTag {
  const cur = getGameMetaTag(gameKey);
  const exists = cur.collections.some((c) => c.toLowerCase() === shelfName.toLowerCase());
  const collections = exists
    ? cur.collections.filter((c) => c.toLowerCase() !== shelfName.toLowerCase())
    : [...cur.collections, shelfName];
  return setGameMetaTag(gameKey, { collections });
}

export function matchesActiveShelf(
  shelfId: string,
  gameKey: string,
  isFavorite: boolean
): boolean {
  if (!shelfId || shelfId === 'all') return true;
  if (shelfId === 'favorites') return isFavorite;
  const tag = getGameMetaTag(gameKey);
  if (shelfId === 'playing' || shelfId === 'beaten' || shelfId === 'mastered' || shelfId === 'backlog') {
    return tag.status === shelfId;
  }
  if (shelfId.startsWith('custom:')) {
    const target = shelfId.slice('custom:'.length).toLowerCase();
    return tag.collections.some((c) => c.toLowerCase() === target);
  }
  return true;
}
