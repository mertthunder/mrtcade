/**
 * PC-Only Local Input-Sync P2P Netplay for PCSX2 (PS2) & Xemu (Xbox) — v3.2.0 Early Beta.
 * Both PCs run their own local managed emulator with the same ISO + BIOS.
 * Remote player inputs are injected into Pad 1 (on Guest) or Pad 2 (on Host) using
 * zero-driver Win32 ScanCode keys matching mrtcade's deterministic PCSX2.ini / xemu.toml.
 */

import { injectWindowsInput, codeToWinVk } from '../network/solo-remote-play';
import type { StationManager } from '../station';
import { RETRO_BUTTON } from '../types';

export type PcHeavyCore = 'pcsx2' | 'xemu';

const PAD1_KEY_MAP: Array<{ bit: number; code: string }> = [
  { bit: RETRO_BUTTON.UP, code: 'ArrowUp' },
  { bit: RETRO_BUTTON.DOWN, code: 'ArrowDown' },
  { bit: RETRO_BUTTON.LEFT, code: 'ArrowLeft' },
  { bit: RETRO_BUTTON.RIGHT, code: 'ArrowRight' },
  { bit: RETRO_BUTTON.B, code: 'KeyZ' },       // Cross / A
  { bit: RETRO_BUTTON.A, code: 'KeyX' },       // Circle / B
  { bit: RETRO_BUTTON.Y, code: 'KeyA' },       // Square / X
  { bit: RETRO_BUTTON.X, code: 'KeyS' },       // Triangle / Y
  { bit: RETRO_BUTTON.L1, code: 'KeyQ' },
  { bit: RETRO_BUTTON.R1, code: 'KeyE' },
  { bit: RETRO_BUTTON.L2, code: 'Digit1' },
  { bit: RETRO_BUTTON.R2, code: 'Digit2' },
  { bit: RETRO_BUTTON.SELECT, code: 'ShiftLeft' },
  { bit: RETRO_BUTTON.START, code: 'Enter' },
];

const PAD2_KEY_MAP: Array<{ bit: number; code: string }> = [
  { bit: RETRO_BUTTON.UP, code: 'KeyI' },
  { bit: RETRO_BUTTON.DOWN, code: 'KeyK' },
  { bit: RETRO_BUTTON.LEFT, code: 'KeyJ' },
  { bit: RETRO_BUTTON.RIGHT, code: 'KeyL' },
  { bit: RETRO_BUTTON.B, code: 'KeyN' },       // Cross / A
  { bit: RETRO_BUTTON.A, code: 'KeyM' },       // Circle / B
  { bit: RETRO_BUTTON.Y, code: 'KeyH' },       // Square / X
  { bit: RETRO_BUTTON.X, code: 'KeyU' },       // Triangle / Y
  { bit: RETRO_BUTTON.L1, code: 'KeyY' },
  { bit: RETRO_BUTTON.R1, code: 'KeyO' },
  { bit: RETRO_BUTTON.L2, code: 'Digit7' },
  { bit: RETRO_BUTTON.R2, code: 'Digit8' },
  { bit: RETRO_BUTTON.SELECT, code: 'Backspace' },
  { bit: RETRO_BUTTON.START, code: 'Space' },
];

export class PcCoreNetplaySession {
  private active = false;
  private core: PcHeavyCore = 'pcsx2';
  private role: 'host' | 'guest' = 'host';
  private lastRemoteMask = 0;
  private lastLocalMask = 0;
  private pollTimer: number | null = null;
  private station: StationManager;
  private sendPacket: (msg: Record<string, any>) => void;
  private sampleLocalMask: () => number;

  constructor(opts: {
    station: StationManager;
    sendPacket: (msg: Record<string, any>) => void;
    sampleLocalMask: () => number;
  }) {
    this.station = opts.station;
    this.sendPacket = opts.sendPacket;
    this.sampleLocalMask = opts.sampleLocalMask;
  }

  public isActive(): boolean {
    return this.active;
  }

  public getCore(): PcHeavyCore {
    return this.core;
  }

  public async start(
    core: PcHeavyCore,
    romPath: string,
    role: 'host' | 'guest' | 'solo',
    embed = true
  ): Promise<{ ok: boolean; error?: string; resolvedRom?: string; embedded?: boolean }> {
    this.stop();
    this.core = core;
    this.role = role === 'guest' ? 'guest' : 'host';
    const res = await this.station.launchPcCoreNetplay(core, romPath, role, embed);
    if (!res.ok) return res;
    this.active = true;
    this.lastRemoteMask = 0;
    this.lastLocalMask = 0;
    this.pollTimer = window.setInterval(() => {
      if (!this.active) return;
      const mask = this.sampleLocalMask();
      if (mask !== this.lastLocalMask) {
        this.lastLocalMask = mask;
        this.sendPacket({ type: 'PC_CORE_INPUT', role: this.role, mask });
      }
    }, 16);
    return res;
  }

  public handleRemoteInput(remoteMask: number): void {
    if (!this.active) return;
    const map = this.role === 'host' ? PAD2_KEY_MAP : PAD1_KEY_MAP;
    const changed = remoteMask ^ this.lastRemoteMask;
    if (!changed) return;
    for (const item of map) {
      if (changed & item.bit) {
        const down = (remoteMask & item.bit) !== 0;
        const vk = codeToWinVk(item.code);
        if (vk > 0) injectWindowsInput({ kind: 'key', code: item.code, vk, down });
      }
    }
    this.lastRemoteMask = remoteMask;
  }

  public async hostResyncPcsx2(): Promise<boolean> {
    if (!this.active || this.core !== 'pcsx2' || this.role !== 'host') return false;
    const snap = await this.station.pcCoreSaveState('capture');
    if (!snap.ok || !snap.b64) return false;
    this.sendPacket({
      type: 'PC_CORE_RESYNC',
      fileName: snap.fileName || 'netplay_resync.p2s',
      b64: snap.b64,
    });
    return true;
  }

  public async guestApplyResync(b64: string): Promise<boolean> {
    if (!this.active || this.core !== 'pcsx2') return false;
    const res = await this.station.pcCoreSaveState('apply', b64);
    return Boolean(res.ok);
  }

  public stop(): void {
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.active && this.lastRemoteMask !== 0) {
      const map = this.role === 'host' ? PAD2_KEY_MAP : PAD1_KEY_MAP;
      for (const item of map) {
        if (this.lastRemoteMask & item.bit) {
          const vk = codeToWinVk(item.code);
          if (vk > 0) injectWindowsInput({ kind: 'key', code: item.code, vk, down: false });
        }
      }
    }
    this.active = false;
    this.lastRemoteMask = 0;
    this.lastLocalMask = 0;
  }
}
