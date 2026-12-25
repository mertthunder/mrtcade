import type { MediaCrop } from '../account/account-client';
import { detectDefaultLang, tr } from '../i18n';

export type MediaCropSlot = 'avatar' | 'banner' | 'bg';

export interface MediaCropRequest {
  slot: MediaCropSlot;
  src: string;
  initialCrop?: MediaCrop;
  title: string;
  hint?: string;
  applyLabel?: string;
  cancelLabel?: string;
  resetLabel?: string;
  zoomLabel?: string;
}

/**
 * Discord-style interactive Crop, Zoom & Focal-Point studio for animated GIFs and static images.
 * Keeps GIF animation playing at full framerate while the user drags to pan & zooms smoothly.
 */
export function openMediaCropper(req: MediaCropRequest): Promise<MediaCrop | null> {
  return new Promise((resolve) => {
    const existing = document.getElementById('mrt-media-cropper');
    if (existing) existing.remove();

    let x = Math.max(0, Math.min(100, req.initialCrop?.x ?? 50));
    let y = Math.max(0, Math.min(100, req.initialCrop?.y ?? 50));
    let zoom = Math.max(1, Math.min(3, req.initialCrop?.zoom ?? 1));

    const wrap = document.createElement('div');
    wrap.id = 'mrt-media-cropper';
    wrap.className = 'mcrop-wrap';
    wrap.setAttribute('role', 'dialog');
    wrap.innerHTML = `
      <div class="mcrop-backdrop"></div>
      <div class="mcrop-card">
        <div class="mcrop-head">
          <div>
            <strong>${req.title}</strong>
            <small>${req.hint || tr(detectDefaultLang(), 'cropHint')}</small>
          </div>
          <button type="button" class="btn btn-ghost icon-btn mcrop-x" aria-label="${tr(detectDefaultLang(), 'hpdClose')}">
            <svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>
          </button>
        </div>
        <div class="mcrop-stage-wrap">
          <div class="mcrop-viewport slot-${req.slot}">
            <img class="mcrop-img" draggable="false" alt="" />
            <div class="mcrop-grid" aria-hidden="true"></div>
          </div>
        </div>
        <div class="mcrop-controls">
          <label class="mcrop-z-lbl">${req.zoomLabel || tr(detectDefaultLang(), 'cropZoom')} <span class="mono mcrop-z-out">1.00×</span></label>
          <input class="mcrop-zoom" type="range" min="1" max="3" step="0.02" value="${zoom.toFixed(2)}" />
          <div class="mcrop-foot">
            <button type="button" class="btn btn-sm btn-ghost mcrop-reset">${req.resetLabel || tr(detectDefaultLang(), 'cropReset')}</button>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-sm btn-ghost mcrop-cancel">${req.cancelLabel || tr(detectDefaultLang(), 'cropCancel')}</button>
              <button type="button" class="btn btn-sm btn-accent mcrop-apply">${req.applyLabel || tr(detectDefaultLang(), 'cropApply')}</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(wrap);

    const viewport = wrap.querySelector('.mcrop-viewport') as HTMLDivElement;
    const img = wrap.querySelector('.mcrop-img') as HTMLImageElement;
    const zoomRange = wrap.querySelector('.mcrop-zoom') as HTMLInputElement;
    const zoomOut = wrap.querySelector('.mcrop-z-out') as HTMLSpanElement;

    img.src = req.src;

    const render = () => {
      img.style.objectPosition = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
      img.style.transform = `scale(${zoom.toFixed(3)})`;
      img.style.transformOrigin = `${x.toFixed(1)}% ${y.toFixed(1)}%`;
      zoomRange.value = zoom.toFixed(2);
      zoomOut.textContent = `${zoom.toFixed(2)}×`;
    };
    render();

    let dragging = false;
    let startX = 0;
    let startY = 0;
    let baseX = x;
    let baseY = y;

    const onDown = (e: PointerEvent) => {
      dragging = true;
      startX = e.clientX;
      startY = e.clientY;
      baseX = x;
      baseY = y;
      try { viewport.setPointerCapture(e.pointerId); } catch {}
    };
    const onMove = (e: PointerEvent) => {
      if (!dragging) return;
      const rect = viewport.getBoundingClientRect();
      const dxPct = ((e.clientX - startX) / Math.max(40, rect.width)) * (100 / Math.max(1, zoom * 0.85));
      const dyPct = ((e.clientY - startY) / Math.max(40, rect.height)) * (100 / Math.max(1, zoom * 0.85));
      x = Math.max(0, Math.min(100, baseX - dxPct));
      y = Math.max(0, Math.min(100, baseY - dyPct));
      render();
    };
    const onUp = () => { dragging = false; };

    viewport.addEventListener('pointerdown', onDown);
    viewport.addEventListener('pointermove', onMove);
    viewport.addEventListener('pointerup', onUp);
    viewport.addEventListener('pointercancel', onUp);
    viewport.addEventListener('wheel', (e) => {
      e.preventDefault();
      zoom = Math.max(1, Math.min(3, zoom + (e.deltaY < 0 ? 0.12 : -0.12)));
      render();
    }, { passive: false });

    zoomRange.addEventListener('input', () => {
      zoom = Math.max(1, Math.min(3, Number(zoomRange.value) || 1));
      render();
    });

    const cleanup = (result: MediaCrop | null) => {
      window.removeEventListener('keydown', onKey);
      wrap.remove();
      resolve(result);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Escape') cleanup(null);
    };
    window.addEventListener('keydown', onKey);

    wrap.querySelector('.mcrop-backdrop')?.addEventListener('click', () => cleanup(null));
    wrap.querySelector('.mcrop-x')?.addEventListener('click', () => cleanup(null));
    wrap.querySelector('.mcrop-cancel')?.addEventListener('click', () => cleanup(null));
    wrap.querySelector('.mcrop-reset')?.addEventListener('click', () => {
      x = 50; y = 50; zoom = 1;
      render();
    });
    wrap.querySelector('.mcrop-apply')?.addEventListener('click', () => {
      cleanup({
        x: Math.round(x * 10) / 10,
        y: Math.round(y * 10) / 10,
        zoom: Math.round(zoom * 100) / 100,
      });
    });
  });
}

/**
 * Applies a Discord-style focal point + zoom transform to an <img> inside a clipped container.
 */
export function applyCropToImg(img: HTMLImageElement, crop?: MediaCrop | null): void {
  const x = Math.max(0, Math.min(100, crop?.x ?? 50));
  const y = Math.max(0, Math.min(100, crop?.y ?? 50));
  const zoom = Math.max(1, Math.min(3, crop?.zoom ?? 1));
  img.style.objectFit = 'cover';
  img.style.objectPosition = `${x}% ${y}%`;
  img.style.transformOrigin = `${x}% ${y}%`;
  img.style.transform = zoom > 1.005 ? `scale(${zoom})` : '';
}
