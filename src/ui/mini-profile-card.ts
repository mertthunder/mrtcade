// Shared Steam-style Mini-Profile Hover Card + Friends List Row Backdrop
import { PROFILE_TITLES, RASTER_MINI_BG_IDS } from '../shared/profile-catalog';
import { PROFILE_FRAME_ART } from '../shared/profile-frame-art';

export interface MiniProfilePeer {
  id: string;
  username: string;
  avatarDataUrl?: string;
  avatarFrame?: string;
  avatarRadius?: 'rounded' | 'sharp' | 'circle';
  profileTitle?: string;
  miniBg?: string;
  customMiniBgUrl?: string;
  profileAccent?: string;
  isSupporter?: boolean;
  online?: boolean;
  roomCode?: string | null;
  roomGame?: string | null;
  statusText?: string;
}

function escHtml(s: string): string {
  return String(s || '').replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c
  ));
}

export function resolveMiniBgUrl(
  miniBg: string | undefined,
  customMiniBgUrl: string | undefined,
  resolveMedia: (u: string) => string,
): string {
  const id = String(miniBg || 'none').trim().toLowerCase();
  if (id === 'custom' && customMiniBgUrl) {
    return resolveMedia(customMiniBgUrl);
  }
  if (RASTER_MINI_BG_IDS.has(id)) {
    return resolveMedia(`/profile-art/mini/${id}.webp`);
  }
  return '';
}

export function resolveTitleLabel(titleIdOrLabel?: string): string {
  const raw = String(titleIdOrLabel || '').trim();
  if (!raw) return '';
  const hit = PROFILE_TITLES.find((t) => t.id === raw);
  return hit ? hit.label : raw;
}

export function applyMiniBgToRow(
  rowEl: HTMLElement,
  peer: MiniProfilePeer,
  resolveMedia: (u: string) => string,
): void {
  const url = resolveMiniBgUrl(peer.miniBg, peer.customMiniBgUrl, resolveMedia);
  if (!url) {
    rowEl.classList.remove('has-mini-bg');
    rowEl.style.removeProperty('--mini-bg-img');
    return;
  }
  rowEl.classList.add('has-mini-bg');
  rowEl.style.setProperty('--mini-bg-img', `url("${url.replace(/"/g, '\\"')}")`);
}

export function renderMiniCardMarkup(
  peer: MiniProfilePeer,
  resolveMedia: (u: string) => string,
): string {
  const bgUrl = resolveMiniBgUrl(peer.miniBg, peer.customMiniBgUrl, resolveMedia);
  const avUrl = peer.avatarDataUrl ? resolveMedia(peer.avatarDataUrl) : '';
  const frameId = peer.avatarFrame || 'none';
  const frArt = PROFILE_FRAME_ART[frameId] || '';
  const rad = peer.avatarRadius === 'circle' ? '999px' : peer.avatarRadius === 'sharp' ? '2px' : '10px';
  const titleLbl = resolveTitleLabel(peer.profileTitle);
  const online = Boolean(peer.online);
  const statusLine = peer.roomGame
    ? `Playing ${peer.roomGame}`
    : peer.roomCode
      ? `In Room ${peer.roomCode}`
      : peer.statusText
        ? peer.statusText
        : online
          ? 'Online'
          : 'Offline';
  const initials = (peer.username || 'M').slice(0, 1).toUpperCase();
  const accent = peer.profileAccent && /^#[0-9a-f]{6}$/i.test(peer.profileAccent) ? peer.profileAccent : '';

  return `<div class="mrt-mini-inner" ${accent ? `style="--mini-acc:${escHtml(accent)}"` : ''}>
    ${bgUrl ? `<img class="mrt-mini-bg" src="${escHtml(bgUrl)}" alt="" />` : ''}
    <div class="mrt-mini-scrim"></div>
    <div class="mrt-mini-content">
      <div class="mrt-mini-av" style="border-radius:${rad}">
        ${avUrl ? `<img class="mrt-mini-av-img" src="${escHtml(avUrl)}" alt="" style="border-radius:${rad}" />` : `<span class="mrt-mini-av-ini" style="border-radius:${rad}">${escHtml(initials)}</span>`}
        ${frArt ? `<img class="mrt-mini-av-fr" src="${frArt}" alt="" />` : ''}
        <i class="mrt-mini-dot ${online ? 'on' : ''} ${peer.roomGame ? 'playing' : ''}"></i>
      </div>
      <div class="mrt-mini-meta">
        <div class="mrt-mini-name-row">
          <strong>${escHtml(peer.username)}</strong>
          ${peer.isSupporter ? '<span class="mrt-mini-supp">SUPP</span>' : ''}
        </div>
        ${titleLbl ? `<span class="mrt-mini-title">${escHtml(titleLbl)}</span>` : ''}
        <div class="mrt-mini-status ${peer.roomGame ? 'playing' : online ? 'on' : ''}">${escHtml(statusLine)}</div>
      </div>
    </div>
  </div>`;
}

export class MiniProfileHoverController {
  private card: HTMLElement | null = null;
  private showTimer: number | null = null;
  private hideTimer: number | null = null;
  private resolveMedia: (u: string) => string;
  private onOpenProfile: (userId: string) => void;
  private activePeerId = '';

  constructor(resolveMedia: (u: string) => string, onOpenProfile: (userId: string) => void) {
    this.resolveMedia = resolveMedia;
    this.onOpenProfile = onOpenProfile;
    if (typeof window !== 'undefined') {
      window.addEventListener('scroll', () => this.hideNow(), { passive: true, capture: true });
      window.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') this.hideNow();
      });
    }
  }

  private ensureCard(): HTMLElement {
    if (this.card && this.card.isConnected) return this.card;
    const el = document.createElement('div');
    el.id = 'mrt-mini-card';
    el.className = 'mrt-mini-card hidden';
    el.addEventListener('mouseenter', () => {
      if (this.hideTimer !== null) {
        clearTimeout(this.hideTimer);
        this.hideTimer = null;
      }
    });
    el.addEventListener('mouseleave', () => this.scheduleHide());
    el.addEventListener('click', () => {
      if (this.activePeerId) {
        const id = this.activePeerId;
        this.hideNow();
        this.onOpenProfile(id);
      }
    });
    document.body.appendChild(el);
    this.card = el;
    return el;
  }

  public bind(target: HTMLElement, peer: MiniProfilePeer): void {
    target.addEventListener('mouseenter', () => this.scheduleShow(target, peer));
    target.addEventListener('mouseleave', () => this.scheduleHide());
  }

  private scheduleShow(anchor: HTMLElement, peer: MiniProfilePeer): void {
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (this.showTimer !== null) clearTimeout(this.showTimer);
    this.showTimer = window.setTimeout(() => {
      this.showTimer = null;
      const card = this.ensureCard();
      this.activePeerId = peer.id;
      card.innerHTML = renderMiniCardMarkup(peer, this.resolveMedia);
      card.classList.remove('hidden');
      const rect = anchor.getBoundingClientRect();
      const cw = 312;
      const ch = 128;
      let left = rect.left - cw - 10;
      if (left < 10) left = Math.min(window.innerWidth - cw - 10, rect.right + 10);
      left = Math.max(10, left);
      let top = rect.top - 8;
      if (top + ch > window.innerHeight - 10) top = window.innerHeight - ch - 10;
      top = Math.max(10, top);
      card.style.left = `${Math.round(left)}px`;
      card.style.top = `${Math.round(top)}px`;
    }, 220);
  }

  private scheduleHide(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
    if (this.hideTimer !== null) clearTimeout(this.hideTimer);
    this.hideTimer = window.setTimeout(() => {
      this.hideNow();
    }, 160);
  }

  public hideNow(): void {
    if (this.showTimer !== null) {
      clearTimeout(this.showTimer);
      this.showTimer = null;
    }
    if (this.hideTimer !== null) {
      clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    this.activePeerId = '';
    if (this.card) this.card.classList.add('hidden');
  }
}
