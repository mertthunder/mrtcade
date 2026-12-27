/**
 * RetroAchievements integration for mrtcade.
 * Computes official RA ROM MD5 hashes (NES iNES header strip, SNES copier header strip, GBA, Mega Drive)
 * and fetches game progress & achievements through the mrtcade server proxy (/api/ra/*).
 */

import type { ConsoleType } from '../types';

export interface RaAchievement {
  id: number;
  title: string;
  description: string;
  points: number;
  badgeName: string;
  badgeUrl: string;
  unlocked: boolean;
  unlockedHardcore: boolean;
  dateEarned?: string;
}

export interface RaGameProgress {
  gameId: number;
  title: string;
  consoleName: string;
  imageIcon: string;
  numAchievements: number;
  numAwardedToUser: number;
  numAwardedToUserHardcore: number;
  totalPoints: number;
  earnedPoints: number;
  achievements: RaAchievement[];
  md5: string;
}

export interface RaLeaderboardEntry {
  id: number;
  title: string;
  description: string;
  format: string;
  lowerIsBetter?: boolean;
  mem: string;
  valueFormula: string;
}

const EXCLUDED_LB_FORMATS = new Set(['TIME', 'FRAMES', 'MILLISECS', 'SECS', 'SECS_AS_MINS']);

/**
 * Picks the strongest RetroAchievements score memory formula (`VAL:...`) from a game's leaderboards.
 * Prefers `SCORE`/`VALUE` formats (never time/frames), higher-is-better, and score/points titles.
 */
export function pickBestScoreFormula(leaderboards: RaLeaderboardEntry[]): string | null {
  if (!Array.isArray(leaderboards) || leaderboards.length === 0) return null;
  let best: { formula: string; rank: number } | null = null;
  for (const lb of leaderboards) {
    const formula = String(lb?.valueFormula || '').trim();
    if (!formula) continue;
    const fmt = String(lb?.format || 'VALUE').toUpperCase();
    if (EXCLUDED_LB_FORMATS.has(fmt)) continue;
    if (lb?.lowerIsBetter) continue;
    const title = String(lb?.title || '');
    let rank = 0;
    if (fmt === 'SCORE') rank += 40;
    else if (fmt === 'VALUE' || fmt === 'POINTS' || fmt === 'FIXED1' || fmt === 'FIXED2') rank += 20;
    if (/^high\s*score$/i.test(title.trim())) rank += 60;
    else if (/high\s*score/i.test(title)) rank += 45;
    else if (/\bscore\b/i.test(title)) rank += 30;
    else if (/\bpoints\b/i.test(title)) rank += 15;
    if (/stage|level|round|speedrun|time|boss|damage|death|hits|lives|coins/i.test(title)) rank -= 25;
    if (rank <= 0) continue;
    if (!best || rank > best.rank) {
      best = { formula, rank };
    }
  }
  return best ? best.formula : null;
}

// Minimal pure-TS MD5 for official RetroAchievements ROM hashing
function md5Bytes(input: Uint8Array): string {
  const len = input.length;
  const bitLen = len * 8;
  const padLen = ((len + 8) >> 6) + 1;
  const words = new Int32Array(padLen * 16);
  for (let i = 0; i < len; i++) {
    words[i >> 2] |= input[i] << ((i % 4) * 8);
  }
  words[len >> 2] |= 0x80 << ((len % 4) * 8);
  words[padLen * 16 - 2] = bitLen & 0xffffffff;
  words[padLen * 16 - 1] = Math.floor(len / 0x20000000);

  let a = 1732584193;
  let b = -271733879;
  let c = -1732584194;
  let d = 271733878;

  const cmn = (q: number, a0: number, b0: number, x: number, s: number, t: number) => {
    const r = (a0 + q + x + t) | 0;
    return (((r << s) | (r >>> (32 - s))) + b0) | 0;
  };
  const ff = (a0: number, b0: number, c0: number, d0: number, x: number, s: number, t: number) =>
    cmn((b0 & c0) | (~b0 & d0), a0, b0, x, s, t);
  const gg = (a0: number, b0: number, c0: number, d0: number, x: number, s: number, t: number) =>
    cmn((b0 & d0) | (c0 & ~d0), a0, b0, x, s, t);
  const hh = (a0: number, b0: number, c0: number, d0: number, x: number, s: number, t: number) =>
    cmn(b0 ^ c0 ^ d0, a0, b0, x, s, t);
  const ii = (a0: number, b0: number, c0: number, d0: number, x: number, s: number, t: number) =>
    cmn(c0 ^ (b0 | ~d0), a0, b0, x, s, t);

  for (let i = 0; i < words.length; i += 16) {
    const oa = a, ob = b, oc = c, od = d;
    a = ff(a, b, c, d, words[i + 0], 7, -680876936);
    d = ff(d, a, b, c, words[i + 1], 12, -389564586);
    c = ff(c, d, a, b, words[i + 2], 17, 606105819);
    b = ff(b, c, d, a, words[i + 3], 22, -1044525330);
    a = ff(a, b, c, d, words[i + 4], 7, -176418897);
    d = ff(d, a, b, c, words[i + 5], 12, 1200080426);
    c = ff(c, d, a, b, words[i + 6], 17, -1473231341);
    b = ff(b, c, d, a, words[i + 7], 22, -45705983);
    a = ff(a, b, c, d, words[i + 8], 7, 1770035416);
    d = ff(d, a, b, c, words[i + 9], 12, -1958414417);
    c = ff(c, d, a, b, words[i + 10], 17, -42063);
    b = ff(b, c, d, a, words[i + 11], 22, -1990404162);
    a = ff(a, b, c, d, words[i + 12], 7, 1804603682);
    d = ff(d, a, b, c, words[i + 13], 12, -40341101);
    c = ff(c, d, a, b, words[i + 14], 17, -1502002290);
    b = ff(b, c, d, a, words[i + 15], 22, 1236535329);

    a = gg(a, b, c, d, words[i + 1], 5, -165796510);
    d = gg(d, a, b, c, words[i + 6], 9, -1069501632);
    c = gg(c, d, a, b, words[i + 11], 14, 643717713);
    b = gg(b, c, d, a, words[i + 0], 20, -373897302);
    a = gg(a, b, c, d, words[i + 5], 5, -701558691);
    d = gg(d, a, b, c, words[i + 10], 9, 38016083);
    c = gg(c, d, a, b, words[i + 15], 14, -660478335);
    b = gg(b, c, d, a, words[i + 4], 20, -405537848);
    a = gg(a, b, c, d, words[i + 9], 5, 568446438);
    d = gg(d, a, b, c, words[i + 14], 9, -1019803690);
    c = gg(c, d, a, b, words[i + 3], 14, -187363961);
    b = gg(b, c, d, a, words[i + 8], 20, 1163531501);
    a = gg(a, b, c, d, words[i + 13], 5, -1444681467);
    d = gg(d, a, b, c, words[i + 2], 9, -51403784);
    c = gg(c, d, a, b, words[i + 7], 14, 1735328473);
    b = gg(b, c, d, a, words[i + 12], 20, -1926607734);

    a = hh(a, b, c, d, words[i + 5], 4, -378558);
    d = hh(d, a, b, c, words[i + 8], 11, -2022574463);
    c = hh(c, d, a, b, words[i + 11], 16, 1839030562);
    b = hh(b, c, d, a, words[i + 14], 23, -35309556);
    a = hh(a, b, c, d, words[i + 1], 4, -1530992060);
    d = hh(d, a, b, c, words[i + 4], 11, 1272893353);
    c = hh(c, d, a, b, words[i + 7], 16, -155497632);
    b = hh(b, c, d, a, words[i + 10], 23, -1094730640);
    a = hh(a, b, c, d, words[i + 13], 4, 681279174);
    d = hh(d, a, b, c, words[i + 0], 11, -358537222);
    c = hh(c, d, a, b, words[i + 3], 16, -722521979);
    b = hh(b, c, d, a, words[i + 6], 23, 76029189);
    a = hh(a, b, c, d, words[i + 9], 4, -640364487);
    d = hh(d, a, b, c, words[i + 12], 11, -421815835);
    c = hh(c, d, a, b, words[i + 15], 16, 530742520);
    b = hh(b, c, d, a, words[i + 2], 23, -995338651);

    a = ii(a, b, c, d, words[i + 0], 6, -198630844);
    d = ii(d, a, b, c, words[i + 7], 10, 1126891415);
    c = ii(c, d, a, b, words[i + 14], 15, -1416354905);
    b = ii(b, c, d, a, words[i + 5], 21, -57434055);
    a = ii(a, b, c, d, words[i + 12], 6, 1700485571);
    d = ii(d, a, b, c, words[i + 3], 10, -1894986606);
    c = ii(c, d, a, b, words[i + 10], 15, -1051523);
    b = ii(b, c, d, a, words[i + 1], 21, -2054922799);
    a = ii(a, b, c, d, words[i + 8], 6, 1873313359);
    d = ii(d, a, b, c, words[i + 15], 10, -30611744);
    c = ii(c, d, a, b, words[i + 6], 15, -1560198380);
    b = ii(b, c, d, a, words[i + 13], 21, 1309151649);
    a = ii(a, b, c, d, words[i + 4], 6, -145523070);
    d = ii(d, a, b, c, words[i + 11], 10, -1120210379);
    c = ii(c, d, a, b, words[i + 2], 15, 718787259);
    b = ii(b, c, d, a, words[i + 9], 21, -343485551);

    a = (a + oa) | 0;
    b = (b + ob) | 0;
    c = (c + oc) | 0;
    d = (d + od) | 0;
  }

  const hex = (n: number) => {
    let s = '';
    for (let j = 0; j < 4; j++) {
      s += ((n >>> (j * 8)) & 0xff).toString(16).padStart(2, '0');
    }
    return s;
  };
  return hex(a) + hex(b) + hex(c) + hex(d);
}

export function computeRaRomMd5(data: Uint8Array, consoleType: ConsoleType): string {
  if (consoleType === 'nes' && data.byteLength > 16) {
    // Official RA NES hash strips the 16-byte iNES header ("NES\x1A")
    if (data[0] === 0x4e && data[1] === 0x45 && data[2] === 0x53 && data[3] === 0x1a) {
      return md5Bytes(data.subarray(16));
    }
  }
  if (consoleType === 'snes' && data.byteLength > 512 && data.byteLength % 1024 === 512) {
    // Official RA SNES hash strips the 512-byte SMC copier header
    return md5Bytes(data.subarray(512));
  }
  // Cap huge disc images to avoid blocking the main thread
  if (data.byteLength > 32 * 1024 * 1024) {
    return md5Bytes(data.subarray(0, 32 * 1024 * 1024));
  }
  return md5Bytes(data);
}

export class RetroAchievementsClient {
  private baseUrl: string;
  public currentGame: RaGameProgress | null = null;
  public currentLeaderboards: RaLeaderboardEntry[] = [];
  public currentScoreFormula: string | null = null;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  public async verifyCredentials(
    username: string,
    apiKey: string
  ): Promise<{ ok: boolean; user?: string; totalPoints?: number; avatarUrl?: string; error?: string }> {
    if (!username.trim() || !apiKey.trim()) {
      return { ok: false, error: 'Username and Web API Key are required.' };
    }
    try {
      const u = `${this.baseUrl}/api/ra/profile?u=${encodeURIComponent(username.trim())}&y=${encodeURIComponent(apiKey.trim())}`;
      const r = await fetch(u, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok || !d?.ok) return { ok: false, error: d?.error || 'Invalid RetroAchievements credentials.' };
      return d;
    } catch (e: any) {
      return { ok: false, error: String(e?.message || e) };
    }
  }

  public async loadGameForRom(
    romData: Uint8Array,
    consoleType: ConsoleType,
    username: string,
    apiKey: string
  ): Promise<RaGameProgress | null> {
    this.currentGame = null;
    this.currentLeaderboards = [];
    this.currentScoreFormula = null;
    if (!username.trim() || !apiKey.trim()) return null;
    const md5 = computeRaRomMd5(romData, consoleType);
    try {
      const u = `${this.baseUrl}/api/ra/game-by-hash?m=${encodeURIComponent(md5)}&u=${encodeURIComponent(username.trim())}&y=${encodeURIComponent(apiKey.trim())}`;
      const r = await fetch(u, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok || !d?.ok || !d.game) return null;
      const g = d.game as RaGameProgress;
      g.md5 = md5;
      this.currentGame = g;
      return g;
    } catch {
      return null;
    }
  }

  public async fetchGameLeaderboards(
    gameId: number,
    username: string,
    apiKey: string
  ): Promise<RaLeaderboardEntry[]> {
    this.currentLeaderboards = [];
    this.currentScoreFormula = null;
    if (!gameId || !username.trim() || !apiKey.trim()) return [];
    try {
      const u = `${this.baseUrl}/api/ra/leaderboards?g=${encodeURIComponent(String(gameId))}&u=${encodeURIComponent(username.trim())}&y=${encodeURIComponent(apiKey.trim())}`;
      const r = await fetch(u, { cache: 'no-store' });
      const d = await r.json();
      if (!r.ok || !d?.ok || !Array.isArray(d.leaderboards)) return [];
      const lbs = d.leaderboards as RaLeaderboardEntry[];
      this.currentLeaderboards = lbs;
      this.currentScoreFormula = pickBestScoreFormula(lbs);
      return lbs;
    } catch {
      return [];
    }
  }
}
