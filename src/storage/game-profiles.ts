/**
 * Per-Game Profiles (v3.4.0 Wave 1).
 * Stores shader, video filter, aspect ratio, bezel, scanlines, run-ahead, rewind,
 * core engine, and touch layout overrides keyed by ROM hash or game key.
 */

import type { BezelMode, NesCoreEngine, VideoFilterMode, WebGlShaderMode } from '../settings';

export interface PerGameProfile {
  gameKey: string;
  webglShader?: WebGlShaderMode;
  videoFilter?: VideoFilterMode;
  aspect?: '4:3' | 'native' | 'stretch';
  bezel?: BezelMode;
  scanlines?: boolean;
  runAheadFrames?: 0 | 1 | 2;
  rewindEnabled?: boolean;
  nesCoreEngine?: NesCoreEngine;
  touchLayout?: 'classic' | 'analog' | 'compact';
  updatedAt: number;
}

const STORAGE_KEY = 'mrtcade.gameProfiles.v1';

function readAll(): Record<string, PerGameProfile> {
  if (typeof localStorage === 'undefined') return {};
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeAll(map: Record<string, PerGameProfile>): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {}
}

export function normalizeGameProfileKey(key: string): string {
  return String(key || '').trim().toLowerCase();
}

export function getGameProfile(gameKey: string): PerGameProfile | null {
  const k = normalizeGameProfileKey(gameKey);
  if (!k) return null;
  const all = readAll();
  return all[k] ? { ...all[k] } : null;
}

export function hasGameProfile(gameKey: string): boolean {
  return getGameProfile(gameKey) !== null;
}

export function saveGameProfile(
  gameKey: string,
  patch: Partial<Omit<PerGameProfile, 'gameKey' | 'updatedAt'>>
): PerGameProfile {
  const k = normalizeGameProfileKey(gameKey);
  const all = readAll();
  const prev = all[k] || { gameKey: k, updatedAt: 0 };
  const next: PerGameProfile = {
    ...prev,
    ...patch,
    gameKey: k,
    updatedAt: Date.now(),
  };
  // Clean explicit undefined keys
  for (const prop of Object.keys(next) as (keyof PerGameProfile)[]) {
    if (next[prop] === undefined) delete next[prop];
  }
  all[k] = next;
  writeAll(all);
  return { ...next };
}

export function deleteGameProfile(gameKey: string): void {
  const k = normalizeGameProfileKey(gameKey);
  if (!k) return;
  const all = readAll();
  if (k in all) {
    delete all[k];
    writeAll(all);
  }
}

export function listGameProfiles(): PerGameProfile[] {
  return Object.values(readAll()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
}
