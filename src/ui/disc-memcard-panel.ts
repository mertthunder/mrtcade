import type { EmulatorCore } from '../types';
import { tr, type AppLang } from '../i18n';
import { SwanStationNativeCore } from '../cores/swanstation-native-core';
import { LibretroWasmCore } from '../cores/libretro-wasm-core';

export interface DiscEntry {
  index: number;
  label: string;
  fileName: string;
  path?: string;
}

export interface NativeMemcardItem {
  consoleType: string;
  name: string;
  path: string;
  size: number;
  modifiedMs: number;
}

function getTauriInvoke(): ((cmd: string, args?: Record<string, any>) => Promise<any>) | null {
  const fn = (window as any).__TAURI_INTERNALS__?.invoke;
  return typeof fn === 'function' ? fn : null;
}

function joinPath(baseDir: string, rel: string): string {
  if (!baseDir) return rel;
  if (/^[a-zA-Z]:[\\/]|^\/|^\\\\/.test(rel)) return rel;
  const sep = baseDir.includes('\\') ? '\\' : '/';
  return baseDir.replace(/[\\/]+$/, '') + sep + rel.replace(/^[\\/]+/, '');
}

function baseNameOf(p: string): string {
  const clean = String(p || '').replace(/\\/g, '/');
  const idx = clean.lastIndexOf('/');
  return idx >= 0 ? clean.slice(idx + 1) : clean;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Parses an `.m3u` playlist into ordered disc entries.
 */
export function parseM3uDiscs(m3uContent: string, baseDir = ''): DiscEntry[] {
  const lines = String(m3uContent || '').split(/\r?\n/);
  const out: DiscEntry[] = [];
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const fileName = baseNameOf(line);
    const numMatch = fileName.match(/(?:disc|disk|cd)[\s_-]*(\d+)/i);
    const label = numMatch ? `Disc ${numMatch[1]}` : `Disc ${out.length + 1}`;
    out.push({
      index: out.length,
      label,
      fileName,
      path: baseDir ? joinPath(baseDir, line) : line,
    });
  }
  return out;
}

/**
 * Detects sibling discs sharing the same base game title (e.g. "(Disc 1)", "(Disk 2)", "CD1").
 */
export function detectSiblingDiscs(activeName: string, allFiles: string[]): DiscEntry[] {
  const discRe = /[\s(_\-]*(?:disc|disk|cd)[\s_\-]*(\d+)\s*[)\]]?/i;
  const stripDisc = (s: string) =>
    baseNameOf(s)
      .replace(/\.[^.]+$/, '')
      .replace(discRe, '')
      .replace(/\([^)]*\)|\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const targetKey = stripDisc(activeName);
  if (!targetKey) return [];

  const matched: Array<{ num: number; file: string; fileName: string }> = [];
  const seen = new Set<string>();
  for (const f of allFiles) {
    const fn = baseNameOf(f);
    if (!/\.(cue|chd|iso|bin|pbp|m3u)$/i.test(fn)) continue;
    if (/\.m3u$/i.test(fn)) continue;
    if (stripDisc(fn) !== targetKey) continue;
    const dm = fn.match(discRe);
    if (!dm) continue;
    const num = parseInt(dm[1], 10);
    if (!Number.isFinite(num) || seen.has(fn.toLowerCase())) continue;
    seen.add(fn.toLowerCase());
    matched.push({ num, file: f, fileName: fn });
  }
  matched.sort((a, b) => a.num - b.num || a.fileName.localeCompare(b.fileName));
  return matched.map((m, idx) => ({
    index: idx,
    label: `Disc ${m.num}`,
    fileName: m.fileName,
    path: m.file,
  }));
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export interface DiscMemcardDeps {
  getCore: () => EmulatorCore | null;
  getRomInfo: () => { name: string; hash: string; consoleType: string; diskPath?: string } | null;
  getKnownGameNames: () => string[];
  getLang?: () => AppLang;
  onReloadWithDisc?: (pathOrName: string) => void;
  onStatus: (msg: string, level: 'ok' | 'warn' | 'err') => void;
}

export class DiscMemcardPanelController {
  private readonly deps: DiscMemcardDeps;
  private dialog: HTMLDialogElement | null = null;
  private activeDiscIdx = 0;
  private trayEjected = false;

  constructor(deps: DiscMemcardDeps) {
    this.deps = deps;
  }

  private t(key: string, vars?: Record<string, string | number>): string {
    const lang: AppLang = this.deps.getLang ? this.deps.getLang() : 'en';
    let s = tr(lang, key);
    if (vars) {
      for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
    }
    return s;
  }

  public bind(): void {
    this.dialog = document.getElementById('disc-memcard-dialog') as HTMLDialogElement | null;
    if (!this.dialog) return;

    document.getElementById('btn-disc-mc-close')?.addEventListener('click', () => this.close());
    this.dialog.querySelectorAll<HTMLButtonElement>('[data-dmc-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.dmcTab === 'memcards' ? 'memcards' : 'discs';
        this.switchTab(tab);
      });
    });

    document.getElementById('dmc-btn-eject')?.addEventListener('click', () => {
      const core = this.deps.getCore();
      if (core instanceof LibretroWasmCore) {
        if (core.sendDiskCommand('DISK_EJECT_TOGGLE')) {
          this.trayEjected = !this.trayEjected;
          this.renderDiscs();
          this.deps.onStatus(this.t(this.trayEjected ? 'dmcStatusTrayOpen' : 'dmcStatusTrayClosed'), 'ok');
        }
      } else {
        this.deps.onStatus(this.t('dmcStatusUseSwap'), 'warn');
      }
    });

    document.getElementById('dmc-btn-next')?.addEventListener('click', () => {
      const core = this.deps.getCore();
      if (core instanceof LibretroWasmCore) {
        if (core.sendDiskCommand('DISK_NEXT')) {
          this.activeDiscIdx++;
          this.renderDiscs();
          this.deps.onStatus(this.t('dmcStatusNextDisc'), 'ok');
        }
      } else if (core instanceof SwanStationNativeCore) {
        void core.swapDisc(this.activeDiscIdx + 1).then((r) => {
          if (r.ok) {
            this.activeDiscIdx = r.discIndex ?? this.activeDiscIdx + 1;
            this.renderDiscs();
            this.deps.onStatus(this.t('dmcStatusSwapped', { n: this.activeDiscIdx + 1 }), 'ok');
          } else {
            this.deps.onStatus(r.error || this.t('dmcStatusSwapFailed'), 'err');
          }
        });
      }
    });

    const m3uInp = document.getElementById('dmc-m3u-file') as HTMLInputElement | null;
    m3uInp?.addEventListener('change', async () => {
      const f = m3uInp.files?.[0];
      if (!f) return;
      const text = await f.text();
      m3uInp.value = '';
      const discs = parseM3uDiscs(text);
      if (discs.length === 0) {
        this.deps.onStatus(this.t('dmcStatusNoM3u'), 'warn');
        return;
      }
      this.renderDiscRows(discs);
    });

    const impInp = document.getElementById('dmc-mc-import') as HTMLInputElement | null;
    impInp?.addEventListener('change', async () => {
      const f = impInp.files?.[0];
      if (!f) return;
      impInp.value = '';
      const invoke = getTauriInvoke();
      if (!invoke) {
        this.deps.onStatus(this.t('dmcStatusMcNeedNative'), 'warn');
        return;
      }
      const rom = this.deps.getRomInfo();
      const con = rom?.consoleType === 'ps2' ? 'ps2' : 'ps1';
      const bytes = Array.from(new Uint8Array(await f.arrayBuffer()));
      const res = await invoke('swanstation_write_memcard', {
        consoleType: con,
        fileName: f.name,
        bytes,
      });
      if (res?.ok) {
        this.deps.onStatus(this.t('dmcStatusMcImported', { name: f.name }), 'ok');
        void this.renderMemcards();
      } else {
        this.deps.onStatus(res?.error || this.t('dmcStatusMcImportErr'), 'err');
      }
    });
  }

  public open(tab: 'discs' | 'memcards' = 'discs'): void {
    if (!this.dialog) return;
    this.switchTab(tab);
    this.renderDiscs();
    void this.renderMemcards();
    if (!this.dialog.open) this.dialog.showModal();
  }

  public close(): void {
    if (this.dialog?.open) this.dialog.close();
  }

  private switchTab(tab: 'discs' | 'memcards'): void {
    this.dialog?.querySelectorAll<HTMLButtonElement>('[data-dmc-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.dmcTab === tab);
    });
    document.getElementById('dmc-panel-discs')?.classList.toggle('hidden', tab !== 'discs');
    document.getElementById('dmc-panel-memcards')?.classList.toggle('hidden', tab !== 'memcards');
  }

  private renderDiscs(): void {
    const rom = this.deps.getRomInfo();
    const curEl = document.getElementById('dmc-current-disc');
    if (curEl) {
      curEl.textContent = rom
        ? `${this.t('dmcActiveDisc', { name: rom.name, n: this.activeDiscIdx + 1 })}${this.trayEjected ? this.t('dmcTrayOpen') : ''}`
        : this.t('dmcNoDiscRunning');
    }
    const siblings = rom ? detectSiblingDiscs(rom.name, this.deps.getKnownGameNames()) : [];
    this.renderDiscRows(siblings);
  }

  private renderDiscRows(discs: DiscEntry[]): void {
    const box = document.getElementById('dmc-disc-list');
    if (!box) return;
    if (discs.length === 0) {
      box.innerHTML = `<div class="hint" style="padding:8px 0;">${escapeHtml(this.t('dmcNoSiblings'))}</div>`;
      return;
    }
    const actLbl = escapeHtml(this.t('dmcBtnActive'));
    const swapLbl = escapeHtml(this.t('dmcBtnSwap'));
    box.innerHTML = discs
      .map(
        (d) => `<div class="cr-row">
          <span><strong>${escapeHtml(d.label)}</strong> <span class="hint">${escapeHtml(d.fileName)}</span></span>
          <div class="cr-row-acts">
            <button class="btn btn-sm ${d.index === this.activeDiscIdx ? 'btn-ghost' : 'btn-accent'}" type="button" data-dmc-swap="${d.index}" data-dmc-path="${escapeHtml(d.path || '')}">
              ${d.index === this.activeDiscIdx ? actLbl : swapLbl}
            </button>
          </div>
        </div>`
      )
      .join('');

    box.querySelectorAll<HTMLButtonElement>('[data-dmc-swap]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.dataset.dmcSwap);
        const path = btn.dataset.dmcPath || undefined;
        const core = this.deps.getCore();
        if (core instanceof SwanStationNativeCore) {
          void core.swapDisc(idx, path).then((r) => {
            if (r.ok) {
              this.activeDiscIdx = r.discIndex ?? idx;
              this.renderDiscs();
              this.deps.onStatus(this.t('dmcStatusSwapped', { n: this.activeDiscIdx + 1 }), 'ok');
            } else {
              this.deps.onStatus(r.error || this.t('dmcStatusSwapFailed'), 'err');
            }
          });
        } else if (core instanceof LibretroWasmCore) {
          core.sendDiskCommand('DISK_EJECT_TOGGLE');
          core.sendDiskCommand('DISK_NEXT');
          core.sendDiskCommand('DISK_EJECT_TOGGLE');
          this.activeDiscIdx = idx;
          this.renderDiscs();
          this.deps.onStatus(this.t('dmcStatusSwapped', { n: idx + 1 }), 'ok');
        } else if (path && this.deps.onReloadWithDisc) {
          this.activeDiscIdx = idx;
          this.deps.onReloadWithDisc(path);
          this.close();
        }
      });
    });
  }

  private async renderMemcards(): Promise<void> {
    const box = document.getElementById('dmc-memcard-list');
    if (!box) return;
    const invoke = getTauriInvoke();
    if (!invoke) {
      box.innerHTML = `<div class="hint" style="padding:10px 0;">${escapeHtml(this.t('dmcMcNeedNative'))}</div>`;
      return;
    }
    try {
      const res = await invoke('swanstation_list_memcards');
      const items: NativeMemcardItem[] = Array.isArray(res?.items) ? res.items : [];
      if (items.length === 0) {
        box.innerHTML = `<div class="hint" style="padding:10px 0;">${escapeHtml(this.t('dmcMcEmpty'))}</div>`;
        return;
      }
      const expLbl = escapeHtml(this.t('dmcBtnExport'));
      box.innerHTML = items
        .map(
          (mc, i) => `<div class="cr-row">
            <div>
              <span class="mc-badge">${escapeHtml(mc.consoleType.toUpperCase())}</span>
              <strong>${escapeHtml(mc.name)}</strong>
              <span class="hint">${formatBytes(mc.size)}</span>
            </div>
            <div class="cr-row-acts">
              <button class="btn btn-sm" type="button" data-dmc-exp="${i}">${expLbl}</button>
            </div>
          </div>`
        )
        .join('');

      box.querySelectorAll<HTMLButtonElement>('[data-dmc-exp]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const mc = items[Number(btn.dataset.dmcExp)];
          if (!mc) return;
          const raw = await invoke('swanstation_read_memcard', { path: mc.path });
          const u8 =
            raw instanceof Uint8Array
              ? raw
              : raw instanceof ArrayBuffer
                ? new Uint8Array(raw)
                : Array.isArray(raw)
                  ? new Uint8Array(raw)
                  : null;
          if (!u8 || u8.byteLength === 0) {
            this.deps.onStatus(this.t('dmcStatusMcReadErr'), 'err');
            return;
          }
          const blob = new Blob([u8 as BlobPart], { type: 'application/octet-stream' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = mc.name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(url), 1500);
          this.deps.onStatus(this.t('dmcStatusMcExported', { name: mc.name }), 'ok');
        });
      });
    } catch {
      box.innerHTML = `<div class="hint">${escapeHtml(this.t('dmcMcError'))}</div>`;
    }
  }
}
