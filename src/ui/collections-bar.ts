/**
 * Normal Mode Collections Bar & Inline "+ New Shelf" UI (v3.4.0 Wave 1).
 * Zero OS emojis, zero window.prompt().
 */

import {
  createCustomShelf,
  deleteCustomShelf,
  listCustomShelves,
} from '../storage/game-collections';

export interface CollectionsBarOpts {
  host: HTMLElement;
  activeShelf: string;
  groupBySeries: boolean;
  t: (key: string, fallback: string) => string;
  onSelectShelf: (shelfId: string) => void;
  onToggleGroupSeries: (enabled: boolean) => void;
}

let addOpen = false;

export function renderCollectionsBar(opts: CollectionsBarOpts): void {
  const { host, activeShelf, groupBySeries, t } = opts;
  host.innerHTML = '';

  const builtIns: Array<{ id: string; label: string }> = [
    { id: 'all', label: t('colAll', 'All') },
    { id: 'favorites', label: t('colFavorites', 'Favorites') },
    { id: 'playing', label: t('colPlaying', 'Playing') },
    { id: 'beaten', label: t('colBeaten', 'Beaten') },
    { id: 'mastered', label: t('colMastered', '100%') },
    { id: 'backlog', label: t('colBacklog', 'Backlog') },
  ];

  const pills = document.createElement('div');
  pills.className = 'col-pills';

  for (const b of builtIns) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'col-pill' + (activeShelf === b.id ? ' active' : '');
    btn.textContent = b.label;
    btn.addEventListener('click', () => opts.onSelectShelf(b.id));
    pills.appendChild(btn);
  }

  for (const shelf of listCustomShelves()) {
    const id = `custom:${shelf}`;
    const wrap = document.createElement('span');
    wrap.className = 'col-pill-wrap' + (activeShelf === id ? ' active' : '');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'col-pill custom' + (activeShelf === id ? ' active' : '');
    btn.textContent = shelf;
    btn.addEventListener('click', () => opts.onSelectShelf(id));
    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'col-pill-del';
    del.title = t('btnDelete', 'Delete');
    del.textContent = '×';
    del.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteCustomShelf(shelf);
      if (activeShelf === id) opts.onSelectShelf('all');
      else renderCollectionsBar(opts);
    });
    wrap.append(btn, del);
    pills.appendChild(wrap);
  }

  const right = document.createElement('div');
  right.className = 'col-actions';

  if (addOpen) {
    const form = document.createElement('form');
    form.className = 'col-add-form';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.className = 'text-input col-add-inp';
    inp.maxLength = 28;
    inp.placeholder = t('colNewPh', 'Shelf name...');
    const okBtn = document.createElement('button');
    okBtn.type = 'submit';
    okBtn.className = 'btn btn-sm btn-accent';
    okBtn.textContent = t('btnAdd', 'Add');
    const cancelBtn = document.createElement('button');
    cancelBtn.type = 'button';
    cancelBtn.className = 'btn btn-sm btn-ghost';
    cancelBtn.textContent = '×';
    cancelBtn.addEventListener('click', () => {
      addOpen = false;
      renderCollectionsBar(opts);
    });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = inp.value.trim();
      addOpen = false;
      if (val) {
        createCustomShelf(val);
        opts.onSelectShelf(`custom:${val}`);
      } else {
        renderCollectionsBar(opts);
      }
    });
    form.append(inp, okBtn, cancelBtn);
    right.appendChild(form);
    window.setTimeout(() => inp.focus(), 0);
  } else {
    const addBtn = document.createElement('button');
    addBtn.type = 'button';
    addBtn.className = 'btn btn-sm col-new-btn';
    addBtn.textContent = `+ ${t('colNewBtn', 'New Shelf')}`;
    addBtn.addEventListener('click', () => {
      addOpen = true;
      renderCollectionsBar(opts);
    });
    right.appendChild(addBtn);
  }

  const seriesBtn = document.createElement('button');
  seriesBtn.type = 'button';
  seriesBtn.className = 'btn btn-sm col-series-btn' + (groupBySeries ? ' active' : '');
  seriesBtn.textContent = t('colGroupSeries', 'Group by Series');
  seriesBtn.addEventListener('click', () => opts.onToggleGroupSeries(!groupBySeries));
  right.appendChild(seriesBtn);

  host.append(pills, right);
}
