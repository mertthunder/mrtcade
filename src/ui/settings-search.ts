/**
 * Universal live fuzzy Settings Search for both Normal Mode (<dialog id="settings">)
 * and embedded Big Picture Mode (#bp-settings-host).
 * Works across all 9 UI languages by indexing rendered labels, hints, placeholders,
 * category rail names, and data-setting keys directly from the DOM.
 */

export interface SettingsSearchOptions {
  onOpenOsk?: (el: HTMLInputElement) => void;
  restoreActiveTab: () => void;
}

export interface SettingsSearchHandle {
  clear: () => void;
}

export function initSettingsSearch(psDlg: HTMLElement, opts: SettingsSearchOptions): SettingsSearchHandle {
  const input = psDlg.querySelector<HTMLInputElement>('#settings-search-input');
  const clearBtn = psDlg.querySelector<HTMLButtonElement>('#settings-search-clear');
  const oskBtn = psDlg.querySelector<HTMLButtonElement>('#btn-settings-search-osk');
  const emptyEl = psDlg.querySelector<HTMLElement>('#settings-search-empty');
  if (!input) return { clear: () => {} };

  const getTabLabel = (panelName: string): string => {
    const tab = psDlg.querySelector<HTMLElement>(`.ps-rail [data-tab="${panelName}"]`);
    const span = tab?.querySelector('span');
    return (span?.textContent || tab?.textContent || panelName).trim();
  };

  const itemMatches = (el: HTMLElement, tabLabel: string, tokens: string[]): boolean => {
    const parts: string[] = [tabLabel, el.textContent || ''];
    el.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>(
      'input, select, textarea, [data-setting]'
    ).forEach((ctrl) => {
      if (ctrl.dataset.setting) parts.push(ctrl.dataset.setting);
      if ('placeholder' in ctrl && ctrl.placeholder) parts.push(ctrl.placeholder);
      if (ctrl.title) parts.push(ctrl.title);
      if (ctrl.id) parts.push(ctrl.id.replace(/[-_]/g, ' '));
    });
    const haystack = parts.join(' ').toLowerCase();
    return tokens.every((tk) => haystack.includes(tk));
  };

  const clearInjectedPills = (): void => {
    psDlg.querySelectorAll('.settings-search-cat-pill').forEach((n) => n.remove());
  };

  const resetSearch = (): void => {
    psDlg.classList.remove('settings-search-active');
    psDlg.querySelectorAll('.panel[data-panel], .field, .ps-section-card').forEach((el) => {
      el.classList.remove('search-hit', 'search-hide');
    });
    clearInjectedPills();
    emptyEl?.classList.add('hidden');
    clearBtn?.classList.add('hidden');
    opts.restoreActiveTab();
  };

  const applyFilter = (): void => {
    const raw = input.value.trim().toLowerCase();
    clearInjectedPills();
    if (!raw) {
      resetSearch();
      return;
    }
    const tokens = raw.split(/\s+/).filter(Boolean);
    psDlg.classList.add('settings-search-active');
    clearBtn?.classList.remove('hidden');

    let totalHits = 0;
    const panels = Array.from(psDlg.querySelectorAll<HTMLElement>('.panel[data-panel]'));
    for (const panel of panels) {
      const panelName = panel.dataset.panel || '';
      const tabLabel = getTabLabel(panelName);
      let panelHits = 0;

      // Match direct .field rows and .ps-section-card blocks inside each panel
      const candidates: HTMLElement[] = [];
      Array.from(panel.children).forEach((child) => {
        if (!(child instanceof HTMLElement)) return;
        if (child.classList.contains('field') || child.classList.contains('ps-section-card')) {
          candidates.push(child);
        }
      });

      // Fallback for panels without top-level .field / .ps-section-card (e.g. storage / friends)
      if (candidates.length === 0) {
        const matched = itemMatches(panel, tabLabel, tokens);
        panel.classList.toggle('search-hit', matched);
        panel.classList.toggle('search-hide', !matched);
        if (matched) panelHits = 1;
      } else {
        for (const item of candidates) {
          // Skip items hidden by nested cards only; match visible semantic rows
          const matched = itemMatches(item, tabLabel, tokens);
          item.classList.toggle('search-hit', matched);
          item.classList.toggle('search-hide', !matched);
          if (matched) panelHits++;
        }
        panel.classList.toggle('search-hit', panelHits > 0);
        panel.classList.toggle('search-hide', panelHits === 0);
      }

      if (panelHits > 0) {
        totalHits += panelHits;
        const pill = document.createElement('div');
        pill.className = 'settings-search-cat-pill';
        pill.textContent = tabLabel;
        panel.insertBefore(pill, panel.firstChild);
      }
    }

    if (emptyEl) {
      emptyEl.classList.toggle('hidden', totalHits > 0);
    }
  };

  input.addEventListener('input', applyFilter);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && input.value.trim().length > 0) {
      e.preventDefault();
      e.stopPropagation();
      input.value = '';
      resetSearch();
    }
  });

  clearBtn?.addEventListener('click', () => {
    input.value = '';
    resetSearch();
    input.focus();
  });

  oskBtn?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    opts.onOpenOsk?.(input);
  });

  // Ctrl+F focuses Settings Search whenever Desktop Settings or embedded BP Settings is visible
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
      const dlgOpen = Boolean(psDlg.closest('dialog')?.hasAttribute('open'));
      const bpHost = document.getElementById('bp-settings-host');
      const bpOpen = Boolean(bpHost && !bpHost.classList.contains('hidden') && bpHost.contains(psDlg));
      if (!dlgOpen && !bpOpen) return;
      e.preventDefault();
      input.focus();
      try {
        input.select();
      } catch {}
    }
  });

  return {
    clear: () => {
      if (input.value || psDlg.classList.contains('settings-search-active')) {
        input.value = '';
        resetSearch();
      }
    },
  };
}
