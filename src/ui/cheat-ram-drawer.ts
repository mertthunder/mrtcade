import {
  CheatEngine,
  RamSearchSession,
  readRamTyped,
  type RamValueType,
} from '../speedrun/cheat-ram-watch';
import {
  clearPinnedScoreAddress,
  getPinnedScoreAddress,
  setPinnedScoreAddress,
} from '../speedrun/score-db';
import { tr, type AppLang } from '../i18n';
import type { EmulatorCore } from '../types';

export interface CheatRamDrawerDeps {
  cheatEngine: CheatEngine;
  getCore: () => EmulatorCore | null;
  getRomInfo: () => { hash: string; name: string; consoleType: string } | null;
  isSoloAllowed: () => boolean;
  getLang?: () => AppLang;
  onStatus: (msg: string, level: 'ok' | 'warn' | 'err') => void;
}

interface WatchRow {
  addr: number;
  type: RamValueType;
  label: string;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class CheatRamDrawerController {
  private readonly deps: CheatRamDrawerDeps;
  private readonly searcher = new RamSearchSession();
  private readonly watchList: WatchRow[] = [];
  private dialog: HTMLDialogElement | null = null;
  private refreshTimer: number | null = null;
  private activeTab: 'ram' | 'cheats' = 'ram';

  constructor(deps: CheatRamDrawerDeps) {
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
    this.dialog = document.getElementById('cheat-ram-dialog') as HTMLDialogElement | null;
    if (!this.dialog) return;

    document.getElementById('btn-cheat-ram-close')?.addEventListener('click', () => this.close());
    this.dialog.addEventListener('close', () => this.stopRefresh());

    this.dialog.querySelectorAll<HTMLButtonElement>('[data-cr-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tab = btn.dataset.crTab === 'cheats' ? 'cheats' : 'ram';
        this.switchTab(tab);
      });
    });

    const getRam = (): Uint8Array | null => {
      const core = this.deps.getCore();
      if (!core) return null;
      if (typeof core.getLiveRamView === 'function') {
        const v = core.getLiveRamView();
        if (v && v.length > 0) return v;
      }
      return null;
    };

    const typeSel = document.getElementById('cr-val-type') as HTMLSelectElement | null;
    const valInp = document.getElementById('cr-search-val') as HTMLInputElement | null;

    const parseInputVal = (): number | undefined => {
      const s = (valInp?.value || '').trim();
      if (!s) return undefined;
      const n = s.toLowerCase().startsWith('0x') ? parseInt(s, 16) : parseInt(s, 10);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };

    const runSearch = (op: 'new' | 'exact' | 'inc' | 'dec' | 'eq' | 'neq') => {
      const ram = getRam();
      if (!ram) {
        this.deps.onStatus(this.t('crStatusNoRam'), 'warn');
        return;
      }
      const vt = (typeSel?.value || 'u32-le') as RamValueType;
      const exact = parseInputVal();
      if (op === 'new') {
        this.searcher.reset(ram, vt, exact);
      } else {
        if (this.searcher.getMatchCount() === 0) {
          this.searcher.reset(ram, vt, op === 'exact' ? exact : undefined);
        } else {
          this.searcher.refine(ram, op, exact);
        }
      }
      this.renderRamHits();
    };

    document.getElementById('cr-btn-new')?.addEventListener('click', () => runSearch('new'));
    document.getElementById('cr-btn-exact')?.addEventListener('click', () => runSearch('exact'));
    document.getElementById('cr-btn-inc')?.addEventListener('click', () => runSearch('inc'));
    document.getElementById('cr-btn-dec')?.addEventListener('click', () => runSearch('dec'));
    document.getElementById('cr-btn-eq')?.addEventListener('click', () => runSearch('eq'));
    document.getElementById('cr-btn-neq')?.addEventListener('click', () => runSearch('neq'));
    document.getElementById('cr-btn-unpin')?.addEventListener('click', () => {
      const rom = this.deps.getRomInfo();
      if (!rom) return;
      clearPinnedScoreAddress(rom.hash);
      this.renderPinBadge();
      this.deps.onStatus(this.t('crStatusClearedPin'), 'ok');
    });

    // Cheats tab handlers
    const form = document.getElementById('cr-cheat-form') as HTMLFormElement | null;
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const rom = this.deps.getRomInfo();
      if (!rom) return;
      const descEl = document.getElementById('cr-cheat-desc') as HTMLInputElement | null;
      const codeEl = document.getElementById('cr-cheat-code') as HTMLInputElement | null;
      const desc = (descEl?.value || '').trim();
      const code = (codeEl?.value || '').trim();
      const entry = this.deps.cheatEngine.addCheat(rom.hash, desc, code, true);
      if (!entry) {
        this.deps.onStatus(this.t('crStatusInvalidCode'), 'warn');
        return;
      }
      if (descEl) descEl.value = '';
      if (codeEl) codeEl.value = '';
      this.renderCheats();
      this.deps.onStatus(this.t('crStatusAddedCheat', { desc: entry.desc }), 'ok');
    });

    const fileInp = document.getElementById('cr-cht-file') as HTMLInputElement | null;
    fileInp?.addEventListener('change', async () => {
      const rom = this.deps.getRomInfo();
      const f = fileInp.files?.[0];
      if (!rom || !f) return;
      const text = await f.text();
      const count = this.deps.cheatEngine.importCht(rom.hash, text);
      fileInp.value = '';
      if (count > 0) {
        this.renderCheats();
        this.deps.onStatus(this.t('crStatusImportedCht', { n: count, file: f.name }), 'ok');
      } else {
        this.deps.onStatus(this.t('crStatusNoChtFound'), 'warn');
      }
    });
  }

  public open(tab: 'ram' | 'cheats' = 'ram'): void {
    if (!this.dialog) return;
    this.switchTab(tab);
    this.renderSoloBanner();
    this.renderPinBadge();
    this.renderRamHits();
    this.renderWatchRows();
    this.renderCheats();
    if (!this.dialog.open) this.dialog.showModal();
    this.startRefresh();
  }

  public close(): void {
    this.stopRefresh();
    if (this.dialog?.open) this.dialog.close();
  }

  private switchTab(tab: 'ram' | 'cheats'): void {
    this.activeTab = tab;
    this.dialog?.querySelectorAll<HTMLButtonElement>('[data-cr-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.crTab === tab);
    });
    document.getElementById('cr-panel-ram')?.classList.toggle('hidden', tab !== 'ram');
    document.getElementById('cr-panel-cheats')?.classList.toggle('hidden', tab !== 'cheats');
  }

  private startRefresh(): void {
    this.stopRefresh();
    this.refreshTimer = window.setInterval(() => {
      if (!this.dialog?.open) {
        this.stopRefresh();
        return;
      }
      this.renderSoloBanner();
      if (this.activeTab === 'ram') {
        this.renderWatchRows();
      }
    }, 500);
  }

  private stopRefresh(): void {
    if (this.refreshTimer !== null) {
      clearInterval(this.refreshTimer);
      this.refreshTimer = null;
    }
  }

  private renderSoloBanner(): void {
    const banner = document.getElementById('cr-solo-banner');
    if (!banner) return;
    const solo = this.deps.isSoloAllowed();
    banner.classList.toggle('hidden', solo);
  }

  private renderPinBadge(): void {
    const el = document.getElementById('cr-pin-status');
    const unpinBtn = document.getElementById('cr-btn-unpin');
    const rom = this.deps.getRomInfo();
    const pin = rom ? getPinnedScoreAddress(rom.hash) : null;
    if (el) {
      el.textContent = pin
        ? this.t('crPinnedAddr', { addr: `0x${pin.addr.toString(16).toUpperCase()}`, type: pin.type })
        : this.t('crPinnedNone');
    }
    unpinBtn?.classList.toggle('hidden', !pin);
  }

  private renderWatchRows(): void {
    const box = document.getElementById('cr-watch-list');
    if (!box) return;
    if (this.watchList.length === 0) {
      box.innerHTML = `<div class="hint" style="padding:6px 0;">${escapeHtml(this.t('crWatchEmpty'))}</div>`;
      return;
    }
    const core = this.deps.getCore();
    const ram = core && typeof core.getLiveRamView === 'function' ? core.getLiveRamView() : null;
    const pinLbl = escapeHtml(this.t('crBtnPinScore'));
    const remLbl = escapeHtml(this.t('crBtnRemove'));
    box.innerHTML = this.watchList
      .map((w, idx) => {
        const val = ram ? readRamTyped(ram, w.addr, w.type) : null;
        return `<div class="cr-row">
          <code class="cr-addr">0x${w.addr.toString(16).toUpperCase().padStart(6, '0')}</code>
          <span class="cr-type">${escapeHtml(w.type)}</span>
          <strong class="cr-val">${val === null ? '-' : val.toLocaleString()}</strong>
          <div class="cr-row-acts">
            <button class="btn btn-sm btn-accent" type="button" data-cr-wpin="${idx}">${pinLbl}</button>
            <button class="btn btn-sm btn-ghost" type="button" data-cr-wdel="${idx}">${remLbl}</button>
          </div>
        </div>`;
      })
      .join('');

    box.querySelectorAll<HTMLButtonElement>('[data-cr-wpin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const w = this.watchList[Number(btn.dataset.crWpin)];
        const rom = this.deps.getRomInfo();
        if (!w || !rom) return;
        setPinnedScoreAddress(rom.hash, w.addr, w.type);
        this.renderPinBadge();
        this.deps.onStatus(this.t('crStatusPinned', { addr: `0x${w.addr.toString(16).toUpperCase()}`, type: w.type }), 'ok');
      });
    });
    box.querySelectorAll<HTMLButtonElement>('[data-cr-wdel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.watchList.splice(Number(btn.dataset.crWdel), 1);
        this.renderWatchRows();
      });
    });
  }

  private renderRamHits(): void {
    const countEl = document.getElementById('cr-match-count');
    const listEl = document.getElementById('cr-hits-list');
    if (!listEl) return;
    const total = this.searcher.getMatchCount();
    if (countEl) countEl.textContent = this.t('crMatchesCount', { n: total.toLocaleString() });
    const core = this.deps.getCore();
    const ram = core && typeof core.getLiveRamView === 'function' ? core.getLiveRamView() : null;
    if (!ram || total === 0) {
      listEl.innerHTML = `<div class="hint" style="padding:10px 0;">${escapeHtml(this.t('crHitsEmpty'))}</div>`;
      return;
    }
    const hits = this.searcher.getHits(ram, 80);
    const vt = this.searcher.valueType;
    const solo = this.deps.isSoloAllowed();
    const pinLbl = escapeHtml(this.t('crBtnPinScore'));
    const watchLbl = escapeHtml(this.t('crBtnWatch'));
    const freezeLbl = escapeHtml(this.t('crBtnFreeze'));
    listEl.innerHTML = hits
      .map(
        (h) => `<div class="cr-row">
          <code class="cr-addr">0x${h.addr.toString(16).toUpperCase().padStart(6, '0')}</code>
          <span class="cr-type">${h.prev.toLocaleString()} -></span>
          <strong class="cr-val">${h.value.toLocaleString()}</strong>
          <div class="cr-row-acts">
            <button class="btn btn-sm btn-accent" type="button" data-cr-pin="${h.addr}">${pinLbl}</button>
            <button class="btn btn-sm" type="button" data-cr-watch="${h.addr}">${watchLbl}</button>
            <button class="btn btn-sm" type="button" data-cr-freeze="${h.addr}" data-cr-fval="${h.value}" ${solo ? '' : 'disabled'}>${freezeLbl}</button>
          </div>
        </div>`
      )
      .join('');

    listEl.querySelectorAll<HTMLButtonElement>('[data-cr-pin]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const addr = Number(btn.dataset.crPin);
        const rom = this.deps.getRomInfo();
        if (!rom) return;
        setPinnedScoreAddress(rom.hash, addr, vt);
        this.renderPinBadge();
        this.deps.onStatus(this.t('crStatusPinned', { addr: `0x${addr.toString(16).toUpperCase()}`, type: vt }), 'ok');
      });
    });
    listEl.querySelectorAll<HTMLButtonElement>('[data-cr-watch]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const addr = Number(btn.dataset.crWatch);
        if (!this.watchList.some((w) => w.addr === addr && w.type === vt)) {
          this.watchList.push({ addr, type: vt, label: `0x${addr.toString(16)}` });
          this.renderWatchRows();
        }
      });
    });
    listEl.querySelectorAll<HTMLButtonElement>('[data-cr-freeze]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.deps.isSoloAllowed()) {
          this.deps.onStatus(this.t('crStatusSoloOnly'), 'warn');
          return;
        }
        const rom = this.deps.getRomInfo();
        const addr = Number(btn.dataset.crFreeze);
        const fval = Number(btn.dataset.crFval) & 0xffff;
        if (!rom) return;
        this.deps.cheatEngine.addCheat(rom.hash, `Freeze 0x${addr.toString(16)}`, `0x${addr.toString(16)}=${fval}`, true);
        this.renderCheats();
        this.deps.onStatus(this.t('crStatusFroze', { addr: `0x${addr.toString(16).toUpperCase()}`, val: fval }), 'ok');
      });
    });
  }

  private renderCheats(): void {
    const listEl = document.getElementById('cr-cheats-list');
    if (!listEl) return;
    const rom = this.deps.getRomInfo();
    const list = rom ? this.deps.cheatEngine.getCheats(rom.hash) : [];
    const solo = this.deps.isSoloAllowed();
    if (list.length === 0) {
      listEl.innerHTML = `<div class="hint" style="padding:10px 0;">${escapeHtml(this.t('crCheatsEmpty'))}</div>`;
      return;
    }
    const remLbl = escapeHtml(this.t('crBtnRemove'));
    listEl.innerHTML = list
      .map(
        (c) => `<div class="cr-row">
          <label class="cr-cheat-lbl">
            <input type="checkbox" data-cr-ctoggle="${escapeHtml(c.id)}" ${c.enabled ? 'checked' : ''} ${solo ? '' : 'disabled'} />
            <span><strong>${escapeHtml(c.desc)}</strong> <code class="cr-code">${escapeHtml(c.code)}</code></span>
          </label>
          <div class="cr-row-acts">
            <button class="btn btn-sm btn-ghost" type="button" data-cr-cdel="${escapeHtml(c.id)}">${remLbl}</button>
          </div>
        </div>`
      )
      .join('');

    listEl.querySelectorAll<HTMLInputElement>('[data-cr-ctoggle]').forEach((chk) => {
      chk.addEventListener('change', () => {
        if (!rom) return;
        this.deps.cheatEngine.toggleCheat(rom.hash, chk.dataset.crCtoggle || '', chk.checked);
      });
    });
    listEl.querySelectorAll<HTMLButtonElement>('[data-cr-cdel]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!rom) return;
        this.deps.cheatEngine.removeCheat(rom.hash, btn.dataset.crCdel || '');
        this.renderCheats();
      });
    });
  }
}
