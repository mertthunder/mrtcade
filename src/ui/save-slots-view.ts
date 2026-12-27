/**
 * Visual 6-Slot Save State Grid with Screenshot Thumbnails & Export/Import (.mrtstate).
 * Extracted from src/main.ts (v3.4.0 Wave 1) so Play Stage and Big Picture share one component.
 */

import type { SaveStateSlotMeta } from '../storage/rom-cache';

export const SAVE_SLOT_COUNT = 6;

export interface SaveSlotsRenderOpts {
  container: HTMLElement;
  romHash: string;
  romName: string;
  webGameMode: boolean;
  sessionElapsedSec: number;
  slots: SaveStateSlotMeta[];
  t: (key: string, fallback: string) => string;
  onSave: (slot: number) => Promise<void>;
  onLoad: (slot: number) => Promise<void>;
  onDelete: (slot: number) => Promise<void>;
  onExport: (slot: number) => Promise<void>;
  onImport: (slot: number, file: File) => Promise<void>;
}

const pendingLoadConfirm = new Map<number, number>();

export function renderVisualSaveSlotsGrid(opts: SaveSlotsRenderOpts): void {
  const { container, webGameMode, slots, t, sessionElapsedSec } = opts;
  container.innerHTML = '';

  if (!opts.romHash || webGameMode) {
    const empty = document.createElement('div');
    empty.className = 'save-slots-empty';
    empty.textContent = webGameMode
      ? t('savesWebUnsupported', 'Save slots are only supported for retro console ROMs (NES, SNES, GBA, SEGA, PS1).')
      : t('savesLaunchFirst', 'Launch a retro game first to use save slots.');
    container.appendChild(empty);
    return;
  }

  const bySlot = new Map(slots.map((s) => [s.slot, s]));
  const grid = document.createElement('div');
  grid.className = 'ssv-grid';

  for (let slot = 1; slot <= SAVE_SLOT_COUNT; slot++) {
    const meta = bySlot.get(slot);
    const card = document.createElement('div');
    card.className = 'ssv-card' + (meta ? ' filled' : ' empty');

    const thumb = document.createElement('div');
    thumb.className = 'ssv-thumb';
    if (meta?.thumbDataUrl) {
      const img = document.createElement('img');
      img.src = meta.thumbDataUrl;
      img.alt = `Slot ${slot}`;
      thumb.appendChild(img);
    } else {
      const ph = document.createElement('span');
      ph.className = 'ssv-thumb-empty';
      ph.textContent = `#${slot}`;
      thumb.appendChild(ph);
    }
    const badge = document.createElement('span');
    badge.className = 'ssv-badge';
    badge.textContent = slot === 1 ? `Slot 1 · ${t('slotQuickTag', 'Quick')}` : `Slot ${slot}`;
    thumb.appendChild(badge);
    if (meta) {
      const sizeEl = document.createElement('span');
      sizeEl.className = 'ssv-size';
      sizeEl.textContent = `${Math.max(1, Math.round(meta.size / 1024))} KB`;
      thumb.appendChild(sizeEl);
    }

    const metaRow = document.createElement('div');
    metaRow.className = 'ssv-meta';
    if (meta) {
      const dt = new Date(meta.savedAt);
      const mins = Math.floor((meta.frame || 0) / 3600);
      const secs = Math.floor(((meta.frame || 0) % 3600) / 60);
      metaRow.innerHTML =
        `<strong>${dt.toLocaleDateString()} ${dt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</strong>` +
        `<small>f${meta.frame || 0} · ${mins}:${String(secs).padStart(2, '0')}</small>`;
    } else {
      metaRow.innerHTML = `<small>${t('slotSaveEmpty', 'Empty slot')}</small>`;
    }

    const acts = document.createElement('div');
    acts.className = 'ssv-acts';

    const saveBtn = document.createElement('button');
    saveBtn.type = 'button';
    saveBtn.className = 'btn btn-sm btn-accent';
    saveBtn.textContent = t('btnSave', 'Save');
    saveBtn.addEventListener('click', () => {
      void opts.onSave(slot);
    });
    acts.appendChild(saveBtn);

    if (meta) {
      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'btn btn-sm';
      const needsConfirm = sessionElapsedSec >= 180;
      loadBtn.textContent = t('btnLoad', 'Load');
      loadBtn.addEventListener('click', () => {
        const now = Date.now();
        const armed = pendingLoadConfirm.get(slot) || 0;
        if (needsConfirm && now - armed > 4000) {
          pendingLoadConfirm.set(slot, now);
          loadBtn.textContent = t('btnConfirmLoad', 'Confirm?');
          loadBtn.classList.add('btn-warn');
          window.setTimeout(() => {
            if ((pendingLoadConfirm.get(slot) || 0) === now) {
              pendingLoadConfirm.delete(slot);
              loadBtn.textContent = t('btnLoad', 'Load');
              loadBtn.classList.remove('btn-warn');
            }
          }, 4000);
          return;
        }
        pendingLoadConfirm.delete(slot);
        void opts.onLoad(slot);
      });

      const expBtn = document.createElement('button');
      expBtn.type = 'button';
      expBtn.className = 'btn btn-sm btn-ghost';
      expBtn.title = t('btnExportState', 'Export .mrtstate');
      expBtn.innerHTML = '<svg class="i" viewBox="0 0 24 24"><path d="M12 3v12M7 10l5 5 5-5M5 20h14"/></svg>';
      expBtn.addEventListener('click', () => void opts.onExport(slot));

      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-sm btn-ghost';
      delBtn.title = t('btnDelete', 'Delete');
      delBtn.textContent = '×';
      delBtn.addEventListener('click', () => void opts.onDelete(slot));

      acts.append(loadBtn, expBtn, delBtn);
    }

    card.append(thumb, metaRow, acts);
    grid.appendChild(card);
  }

  container.appendChild(grid);

  // Import .mrtstate footer bar
  const footer = document.createElement('div');
  footer.className = 'ssv-footer';
  const slotSel = document.createElement('select');
  slotSel.className = 'text-input ssv-import-sel';
  for (let i = 1; i <= SAVE_SLOT_COUNT; i++) {
    slotSel.add(new Option(`Slot ${i}`, String(i)));
  }
  const fileInput = document.createElement('input');
  fileInput.type = 'file';
  fileInput.accept = '.mrtstate,.state,.bin';
  fileInput.hidden = true;
  fileInput.addEventListener('change', () => {
    const f = fileInput.files?.[0];
    if (f) {
      void opts.onImport(Number(slotSel.value) || 1, f);
    }
    fileInput.value = '';
  });
  const impBtn = document.createElement('button');
  impBtn.type = 'button';
  impBtn.className = 'btn btn-sm';
  impBtn.textContent = t('btnImportState', 'Import .mrtstate');
  impBtn.addEventListener('click', () => fileInput.click());

  footer.append(slotSel, impBtn, fileInput);
  container.appendChild(footer);
}
