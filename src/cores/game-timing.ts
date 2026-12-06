import type { ConsoleType } from '../types';

export type VideoRegion = 'NTSC' | 'PAL' | 'DUAL';

export interface GameTiming {
  fps: number;
  region: VideoRegion;
  /** Human readable explanation of how the value was found */
  source: string;
}

export const FPS_NTSC_PS1 = 59.94;
export const FPS_PAL_PS1 = 50;
export const FPS_NTSC_NES = 60.0988;
export const FPS_PAL_NES = 50.007;

const PAL_NAME_TAGS = /\((europe|germany|france|spain|italy|uk|united kingdom|netherlands|sweden|australia|pal|e)\)|\[(e|pal)\]|\b(pal)\b/i;
const NTSC_NAME_TAGS = /\((usa|japan|korea|taiwan|hong kong|brazil|ntsc|ntsc-u|ntsc-j|u|j|ju)\)|\[(u|j|ntsc)\]|\b(ntsc)\b/i;

function asciiAt(data: Uint8Array, start: number, len: number): string {
  let s = '';
  const end = Math.min(data.length, start + len);
  for (let i = start; i < end; i++) {
    const c = data[i];
    s += c >= 32 && c < 127 ? String.fromCharCode(c) : '.';
  }
  return s;
}

/** PS1 serial prefix -> region (SLES/SCES/SLED/SCED/... = Europe/PAL) */
function regionFromSerial(serial: string): VideoRegion | null {
  const s = serial.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  if (['SLES', 'SCES', 'SLED', 'SCED', 'SCPS_'].includes(s) && s !== 'SCPS_') return 'PAL';
  if (['SLUS', 'SCUS', 'SLPS', 'SCPS', 'SLPM', 'SCAJ', 'SLKA', 'SCKA', 'SIPS', 'PAPX', 'PBPX', 'PCPX', 'PEPX'].includes(s)) {
    return 'NTSC';
  }
  return null;
}

export function detectPs1Timing(name: string, data: Uint8Array): GameTiming {
  const pal = (source: string): GameTiming => ({ fps: FPS_PAL_PS1, region: 'PAL', source });
  const ntsc = (source: string): GameTiming => ({ fps: FPS_NTSC_PS1, region: 'NTSC', source });

  // 1. Serial inside SYSTEM.CNF ("BOOT = cdrom:\\SLES_012.34;1") - most reliable
  const scanLimit = Math.min(data.length, 8 * 1024 * 1024);
  for (let i = 0; i + 24 < scanLimit; i++) {
    if (data[i] !== 0x63 || data[i + 1] !== 0x64 || data[i + 2] !== 0x72 || data[i + 3] !== 0x6f) continue;
    const txt = asciiAt(data, i, 24);
    const m = txt.match(/cdrom0?:[\\/.]*([A-Z]{4})[_-]?(\d{3})/i);
    if (m) {
      const r = regionFromSerial(m[1]);
      if (r === 'PAL') return pal('disk seri numarası ' + m[1].toUpperCase());
      if (r === 'NTSC') return ntsc('disk seri numarası ' + m[1].toUpperCase());
    }
  }

  // 2. Sony license string in the ISO system area ("Licensed by Sony Computer Entertainment Europe")
  const head = asciiAt(data, 0, Math.min(data.length, 512 * 1024));
  if (/Sony Computer Entertainment Europe/i.test(head)) return pal('Sony lisans kaydı (Europe)');
  if (/Sony Computer Entertainment America/i.test(head)) return ntsc('Sony lisans kaydı (America)');
  if (/Licensed\s+by\s+Sony Computer Entertainment Inc/i.test(head)) return ntsc('Sony lisans kaydı (Japan)');

  // 3. File name tags / serial in the file name
  const nm = name.match(/\b(S[CL][EUP][SM]|S[CL]ED|SCAJ|SLKA|SCKA)[_-]?\d{3}/i);
  if (nm) {
    const r = regionFromSerial(nm[1]);
    if (r === 'PAL') return pal('dosya adındaki seri numarası');
    if (r === 'NTSC') return ntsc('dosya adındaki seri numarası');
  }
  if (PAL_NAME_TAGS.test(name)) return pal('dosya adı etiketi');
  if (NTSC_NAME_TAGS.test(name)) return ntsc('dosya adı etiketi');

  return ntsc('varsayılan (NTSC)');
}

export function detectNesTiming(name: string, data: Uint8Array): GameTiming {
  if (data.length >= 16 && data[0] === 0x4e && data[1] === 0x45 && data[2] === 0x53 && data[3] === 0x1a) {
    const nes2 = (data[7] & 0x0c) === 0x08;
    if (nes2) {
      const t = data[12] & 0x03;
      if (t === 1) return { fps: FPS_PAL_NES, region: 'PAL', source: 'NES 2.0 başlığı' };
      if (t === 0) return { fps: FPS_NTSC_NES, region: 'NTSC', source: 'NES 2.0 başlığı' };
      return { fps: FPS_NTSC_NES, region: 'DUAL', source: 'NES 2.0 başlığı (çift bölge)' };
    }
    if (data[9] & 0x01) return { fps: FPS_PAL_NES, region: 'PAL', source: 'iNES başlığı' };
    if ((data[10] & 0x03) === 2) return { fps: FPS_PAL_NES, region: 'PAL', source: 'iNES başlığı' };
  }
  if (PAL_NAME_TAGS.test(name)) return { fps: FPS_PAL_NES, region: 'PAL', source: 'dosya adı etiketi' };
  return { fps: FPS_NTSC_NES, region: 'NTSC', source: 'varsayılan (NTSC)' };
}

export function detectGameTiming(consoleType: ConsoleType, name: string, data: Uint8Array): GameTiming {
  if (consoleType === 'nes') return detectNesTiming(name, data);
  if (consoleType === 'snes') {
    if (PAL_NAME_TAGS.test(name)) return { fps: FPS_PAL_NES, region: 'PAL', source: 'SNES dosya adı etiketi' };
    return { fps: FPS_NTSC_NES, region: 'NTSC', source: 'SNES NTSC' };
  }
  if (consoleType === 'gba') {
    return { fps: 59.7275, region: 'NTSC', source: 'GBA/GB donanım hızı' };
  }
  if (consoleType === 'sega') {
    if (PAL_NAME_TAGS.test(name)) return { fps: 50, region: 'PAL', source: 'Mega Drive PAL' };
    return { fps: 59.94, region: 'NTSC', source: 'Sega Genesis NTSC' };
  }
  if (consoleType === 'ps1') return detectPs1Timing(name, data);
  return { fps: 60, region: 'NTSC', source: 'tarayıcı' };
}
