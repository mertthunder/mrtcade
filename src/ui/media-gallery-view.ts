import { tr, type AppLang } from '../i18n';
import {
  deleteMediaItem,
  listMediaItems,
  type MediaGalleryItem,
} from '../storage/media-gallery';

export interface MediaGalleryDeps {
  getServerUrl: () => string;
  getAuthToken: () => string | null;
  getLang?: () => AppLang;
  onStatus: (msg: string, level: 'ok' | 'warn' | 'err') => void;
}

function escapeHtml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export class MediaGalleryController {
  private readonly deps: MediaGalleryDeps;
  private root: HTMLElement | null = null;
  private filter: 'all' | 'clip' | 'screenshot' = 'all';
  private activeUrl: string | null = null;
  private activeItem: MediaGalleryItem | null = null;
  private items: MediaGalleryItem[] = [];

  constructor(deps: MediaGalleryDeps) {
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
    this.root = document.getElementById('view-media');
    if (!this.root) return;

    document.getElementById('btn-mgal-refresh')?.addEventListener('click', () => void this.refresh());

    this.root.querySelectorAll<HTMLButtonElement>('[data-mgal-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const f = btn.dataset.mgalFilter;
        this.filter = f === 'clip' || f === 'screenshot' ? f : 'all';
        this.root?.querySelectorAll<HTMLButtonElement>('[data-mgal-filter]').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        void this.refresh();
      });
    });

    document.getElementById('mgal-btn-download')?.addEventListener('click', () => {
      if (!this.activeItem) return;
      const url = URL.createObjectURL(this.activeItem.blob);
      const a = document.createElement('a');
      const ext = this.activeItem.kind === 'clip' ? 'webm' : 'png';
      a.href = url;
      a.download = `${this.activeItem.gameName.replace(/[^a-z0-9_-]+/gi, '_')}-${this.activeItem.createdAt}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    });

    document.getElementById('mgal-btn-copy')?.addEventListener('click', async () => {
      if (!this.activeItem || this.activeItem.kind !== 'screenshot') return;
      try {
        const ClipboardItemCtor = (window as any).ClipboardItem;
        if (!ClipboardItemCtor || !navigator.clipboard?.write) {
          this.deps.onStatus(this.t('mgalStatusNoClipCopy'), 'warn');
          return;
        }
        await navigator.clipboard.write([new ClipboardItemCtor({ 'image/png': this.activeItem.blob })]);
        this.deps.onStatus(this.t('mgalStatusCopied'), 'ok');
      } catch {
        this.deps.onStatus(this.t('mgalStatusCopyErr'), 'warn');
      }
    });

    document.getElementById('mgal-btn-share')?.addEventListener('click', () => void this.shareActiveToForum());

    document.getElementById('mgal-btn-delete')?.addEventListener('click', async () => {
      if (!this.activeItem) return;
      await deleteMediaItem(this.activeItem.id);
      this.activeItem = null;
      this.clearPreviewMedia();
      this.deps.onStatus(this.t('mgalStatusDeleted'), 'ok');
      await this.refresh();
    });
  }

  public onEnterTab(): void {
    void this.refresh();
  }

  public onLeaveTab(): void {
    this.clearPreviewMedia();
  }

  private clearPreviewMedia(): void {
    const stage = document.getElementById('mgal-preview');
    if (stage) {
      stage.querySelectorAll('video').forEach((v) => {
        try {
          v.pause();
          v.removeAttribute('src');
          v.load();
        } catch {}
      });
      stage.innerHTML = '';
    }
    this.revokeActiveUrl();
  }

  private revokeActiveUrl(): void {
    if (this.activeUrl) {
      URL.revokeObjectURL(this.activeUrl);
      this.activeUrl = null;
    }
  }

  private async shareActiveToForum(): Promise<void> {
    if (!this.activeItem) return;
    const token = this.deps.getAuthToken();
    if (!token) {
      this.deps.onStatus(this.t('mgalStatusNeedLogin'), 'warn');
      return;
    }
    const base = (this.deps.getServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    const it = this.activeItem;
    const payload = {
      category: 'showcase',
      systemTag: (it.consoleType || 'retro').toUpperCase(),
      title: `${it.kind === 'clip' ? 'Highlight Clip' : 'Screenshot'}: ${it.gameName}`,
      body:
        `Shared from mrtcade v3.4.0 Media Gallery.\n\n` +
        `Game: ${it.gameName} (${it.consoleType.toUpperCase()})\n` +
        `Type: ${it.kind === 'clip' ? `Video Clip (${it.durationSec || 15}s)` : 'Screenshot (PNG)'}\n` +
        `Size: ${formatBytes(it.sizeBytes)}\n` +
        `Captured: ${new Date(it.createdAt).toLocaleString()}`,
    };
    try {
      const res = await fetch(`${base}/api/forums/threads`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        this.deps.onStatus(this.t('mgalStatusShared'), 'ok');
      } else {
        this.deps.onStatus(data?.error || this.t('mgalStatusShareErr'), 'err');
      }
    } catch {
      this.deps.onStatus(this.t('mgalStatusNetErr'), 'err');
    }
  }

  public async refresh(): Promise<void> {
    this.items = await listMediaItems(this.filter);
    const allItems = await listMediaItems('all');
    const totalBytes = allItems.reduce((s, it) => s + (it.sizeBytes || 0), 0);
    const usageEl = document.getElementById('mgal-usage');
    if (usageEl) usageEl.textContent = this.t('mgalUsageItems', { n: allItems.length, size: formatBytes(totalBytes) });

    const grid = document.getElementById('mgal-grid');
    if (!grid) return;
    if (this.items.length === 0) {
      grid.innerHTML = `<div class="hint" style="grid-column:1/-1;padding:32px 16px;text-align:center;">${escapeHtml(this.t('mgalEmptyGrid'))}</div>`;
      this.selectItem(null);
      return;
    }
    grid.innerHTML = this.items
      .map(
        (it) => `<button class="mgal-card ${this.activeItem?.id === it.id ? 'active' : ''}" type="button" data-mgal-id="${escapeHtml(it.id)}">
          <div class="mgal-thumb" style="background-image:url('${escapeHtml(it.thumbDataUrl || '')}')">
            <span class="mgal-kind-pill">${escapeHtml(it.kind === 'clip' ? this.t('mgalKindClip', { n: it.durationSec || 15 }) : this.t('mgalKindShot'))}</span>
          </div>
          <div class="mgal-meta">
            <strong>${escapeHtml(it.gameName || it.title)}</strong>
            <span>${escapeHtml(it.consoleType.toUpperCase())} · ${formatBytes(it.sizeBytes)}</span>
          </div>
        </button>`
      )
      .join('');

    grid.querySelectorAll<HTMLButtonElement>('[data-mgal-id]').forEach((card) => {
      card.addEventListener('click', () => {
        const hit = this.items.find((x) => x.id === card.dataset.mgalId) || null;
        this.selectItem(hit);
        grid.querySelectorAll('.mgal-card').forEach((c) => c.classList.toggle('active', c === card));
      });
    });

    if (!this.activeItem || !this.items.some((x) => x.id === this.activeItem?.id)) {
      this.selectItem(this.items[0]);
    }
  }

  private selectItem(item: MediaGalleryItem | null): void {
    this.clearPreviewMedia();
    this.activeItem = item;
    const stage = document.getElementById('mgal-preview');
    const copyBtn = document.getElementById('mgal-btn-copy');
    const acts = document.getElementById('mgal-actions');
    if (!stage) return;
    if (!item) {
      stage.innerHTML = `<div class="hint">${escapeHtml(this.t('mgalSelectPreview'))}</div>`;
      acts?.classList.add('hidden');
      return;
    }
    acts?.classList.remove('hidden');
    copyBtn?.classList.toggle('hidden', item.kind !== 'screenshot');
    const url = URL.createObjectURL(item.blob);
    this.activeUrl = url;
    if (item.kind === 'clip') {
      stage.innerHTML = `<video src="${url}" controls autoplay loop playsinline style="width:100%;max-height:440px;border-radius:10px;background:#000;"></video>`;
    } else {
      stage.innerHTML = `<img src="${url}" alt="${escapeHtml(item.title)}" style="max-width:100%;max-height:440px;border-radius:10px;object-fit:contain;" />`;
    }
  }
}
