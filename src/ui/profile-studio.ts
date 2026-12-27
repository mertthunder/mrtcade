// Steam-Style Profile Customization Studio (Copyright-safe Special Sets, Frames, BGs, Theme/Glass, Comments)
import {
  PROFILE_BGS,
  PROFILE_BANNERS,
  PROFILE_FRAMES,
  PROFILE_MINI_BGS,
  PROFILE_THEMES,
  PROFILE_TITLES,
  RASTER_BG_IDS,
  RASTER_BANNER_IDS,
  RASTER_MINI_BG_IDS,
  SPECIAL_PROFILE_PACKS,
  type UnlockedCosmetics,
} from '../shared/profile-catalog';
import { PROFILE_FRAME_ART } from '../shared/profile-frame-art';
import { renderMiniCardMarkup } from './mini-profile-card';
import type { ProfileCommentEntry } from '../account/account-client';

export { PROFILE_FRAME_ART, RASTER_BG_IDS, RASTER_BANNER_IDS, RASTER_MINI_BG_IDS, PROFILE_TITLES };

export interface StudioState {
  specialPackId: string;
  avatarFrame: string;
  profileBg: string;
  bannerTheme: string;
  miniBg: string;
  customMiniBgUrl?: string;
  profileTheme: string;
  profileAccent: string;
  profileOpacity: number;
  profileBgBlur: number;
  profileBgDim: number;
  profileBgFit: 'cover' | 'framed';
  avatarRadius: 'rounded' | 'sharp' | 'circle';
  profileTitle: string;
  commentsPolicy: 'public' | 'friends' | 'off';
}

const LOCK_SVG = '<svg class="spf-lock-i" viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

const GEN_FRAME_SWATCH: Record<string, string> = {
  'none': 'border:1px dashed rgba(235,229,214,0.3)',
  'neon-pulse': 'border:2.5px solid #ff6a2b',
  'crt-scan': 'border:3px solid #3c3f45;box-shadow:inset 0 0 0 1px #4ade80',
  'starlight-orbit': 'border:2px solid #c49d52',
  'pixel-cartridge': 'border:3px solid #57544f',
  'custom-gen': 'border:2px solid #22d3ee',
  'corner-ticks': 'border:1.5px dashed #ff6a2b',
  'double-metal': 'border:3px double #9ea2aa',
  'arcade-marquee': 'border:3px dotted #f59e0b',
  'cassette-deck': 'border:2.5px solid #383a42;border-bottom:4px solid #f59e0b',
  'frost-glass': 'border:2.5px solid #bae6fd',
  'stained-glass': 'border:3px solid #92400e',
  'vinyl-gold': 'border:3px double #b88c38;border-radius:999px',
  'ember-halo': 'border:3px solid #9a3412',
  'holo-prism': 'border:2.5px solid #a7f3d0',
  'gold-crown': 'border:3px solid #d4a238',
  'sakura-ring': 'border:3px solid #6b2938;box-shadow:inset 0 0 0 1px #d4a656',
  'sakura-bloom': 'border:2.5px solid #c9789d',
  'cyber-circuit': 'border:2.5px solid #428791',
  'pixel-fire': 'border:3px solid #d97706',
  'electric-arc': 'border:2.5px solid #7dd3fc',
};

export interface StudioLabels {
  tabSets: string;
  tabFrames: string;
  tabBanner: string;
  tabBgs: string;
  tabMini: string;
  tabTheme: string;
  unlocked: string;
  frameOnly: string;
  lockedPreview: string;
  opacity: string;
  blur: string;
  dim: string;
  fitCover: string;
  fitFramed: string;
  corners: string;
  titleLbl: string;
  commentsPolicyLbl: string;
}

const DEFAULT_LABELS: StudioLabels = {
  tabSets: 'Special Sets',
  tabFrames: 'Frames',
  tabBanner: 'Banner',
  tabBgs: 'Backgrounds',
  tabMini: 'Mini-BG',
  tabTheme: 'Theme & Glass',
  unlocked: 'Unlocked',
  frameOnly: 'Frame Only',
  lockedPreview: 'Locked — preview only. Complete its goal to save.',
  opacity: 'Card Opacity',
  blur: 'Background Blur',
  dim: 'Background Dim',
  fitCover: 'Full Screen',
  fitFramed: 'Framed',
  corners: 'Avatar Corners',
  titleLbl: 'Profile Title',
  commentsPolicyLbl: 'Comments Wall',
};

export class ProfileStudioController {
  private host: HTMLElement | null = null;
  private tab: 'sets' | 'frames' | 'banner' | 'bgs' | 'mini' | 'theme' = 'sets';
  private frameFilter: 'all' | 'special' | 'owned' | 'locked' = 'all';
  private bannerFilter: 'all' | 'special' | 'art' | 'animated' = 'all';
  private bgFilter: 'all' | 'special' | 'general' = 'all';
  private state: StudioState;
  private equipped: StudioState;
  private unlocked: UnlockedCosmetics | null = null;
  private avatarUrl = '';
  private resolveMedia: (u: string) => string;
  private onChange: (st: StudioState) => void;
  private labels: StudioLabels = DEFAULT_LABELS;

  constructor(resolveMedia: (u: string) => string, onChange: (st: StudioState) => void) {
    this.resolveMedia = resolveMedia;
    this.onChange = onChange;
    this.state = {
      specialPackId: '',
      avatarFrame: 'none',
      profileBg: 'none',
      bannerTheme: 'classic',
      miniBg: 'none',
      profileTheme: 'default',
      profileAccent: 'default',
      profileOpacity: 82,
      profileBgBlur: 0,
      profileBgDim: 28,
      profileBgFit: 'cover',
      avatarRadius: 'rounded',
      profileTitle: '',
      commentsPolicy: 'public',
    };
    this.equipped = { ...this.state };
  }

  public getState(): StudioState {
    return { ...this.state };
  }

  public mount(
    host: HTMLElement | null,
    initial: StudioState,
    unlocked: UnlockedCosmetics | null,
    avatarUrl: string,
    labels?: Partial<StudioLabels>,
  ): void {
    this.host = host;
    this.state = { ...initial };
    this.equipped = { ...initial };
    this.unlocked = unlocked;
    this.avatarUrl = avatarUrl;
    if (labels) this.labels = { ...DEFAULT_LABELS, ...labels };
    this.render();
  }

  public syncFromLegacy(partial: Partial<StudioState>): void {
    this.state = { ...this.state, ...partial };
  }

  private hasFrame(id: string): boolean {
    if (id === this.equipped.avatarFrame) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.frames.includes(id);
  }

  private hasBg(id: string): boolean {
    if (id === this.equipped.profileBg) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.bgs.includes(id);
  }

  private hasBanner(id: string): boolean {
    if (id === this.equipped.bannerTheme) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || (this.unlocked.banners || []).includes(id);
  }

  private hasMiniBg(id: string): boolean {
    if (id === this.equipped.miniBg) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || (this.unlocked.miniBgs || []).includes(id);
  }

  private hasTheme(id: string): boolean {
    if (id === this.equipped.profileTheme) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.themes.includes(id);
  }

  private hasTitle(id: string): boolean {
    if (!id || id === this.equipped.profileTitle) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.titles.includes(id);
  }

  private hasPack1(id: string): boolean {
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.packsStage1.includes(id);
  }

  private hasPack2(id: string): boolean {
    if (id === this.equipped.specialPackId && id) return true;
    if (!this.unlocked) return true;
    return this.unlocked.isSupporter || this.unlocked.packsStage2.includes(id);
  }

  private emit(): void {
    this.onChange({ ...this.state });
  }

  private esc(s: string): string {
    return String(s || '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
  }

  private bgImgUrl(id: string): string {
    if (!RASTER_BG_IDS.has(id)) return '';
    return this.resolveMedia(`/profile-art/bgs/${id}.webp`);
  }

  private bannerImgUrl(id: string): string {
    if (!RASTER_BANNER_IDS.has(id)) return '';
    return this.resolveMedia(`/profile-art/banners/${id}.webp`);
  }

  private miniImgUrl(id: string): string {
    if (!RASTER_MINI_BG_IDS.has(id)) return '';
    return this.resolveMedia(`/profile-art/mini/${id}.webp`);
  }

  private renderMiniAvatar(frameId: string): string {
    const avSrc = this.avatarUrl ? `<img src="${this.esc(this.avatarUrl)}" alt="" />` : '<span>M</span>';
    const frArt = PROFILE_FRAME_ART[frameId];
    if (frArt) {
      return `<span class="spf-st-mini"><span class="m-core">${avSrc}</span><img class="m-fr" src="${frArt}" alt="" /></span>`;
    }
    const css = GEN_FRAME_SWATCH[frameId] || 'border:2px solid #57544f';
    return `<span class="spf-st-mini-gen" style="${css}">${avSrc}</span>`;
  }

  private render(): void {
    if (!this.host) return;
    const lockWarn =
      (!this.hasFrame(this.state.avatarFrame) ||
        !this.hasBg(this.state.profileBg) ||
        !this.hasBanner(this.state.bannerTheme) ||
        !this.hasMiniBg(this.state.miniBg) ||
        !this.hasTheme(this.state.profileTheme) ||
        (this.state.specialPackId && !this.hasPack2(this.state.specialPackId)));

    let bodyHtml = '';
    if (this.tab === 'sets') {
      const owned = SPECIAL_PROFILE_PACKS.filter((p) => this.hasPack2(p.id)).length;
      bodyHtml = `<div class="spf-st-meta"><span>${owned} / ${SPECIAL_PROFILE_PACKS.length} ${this.esc(this.labels.unlocked)}</span></div>
      <div class="spf-st-sets-grid">
        ${SPECIAL_PROFILE_PACKS.map((pk) => {
          const s1 = this.hasPack1(pk.id);
          const s2 = this.hasPack2(pk.id);
          const active = this.state.specialPackId === pk.id;
          const badge = s2
            ? `<span class="spf-st-pill ok">${this.esc(this.labels.unlocked)}</span>`
            : s1
              ? `<span class="spf-st-pill warn">${this.esc(this.labels.frameOnly)}</span>`
              : LOCK_SVG;
          const thumb = this.bgImgUrl(pk.bgId);
          return `<button type="button" class="spf-st-set ${active ? 'active' : ''} ${s2 ? '' : 'locked'}" data-pack="${pk.id}">
            <span class="spf-st-set-thumb">${thumb ? `<img src="${this.esc(thumb)}" alt="" />` : ''}${this.renderMiniAvatar(pk.frameId)}</span>
            <span class="spf-st-set-info">
              <span class="spf-st-set-top"><b>${this.esc(pk.name)}</b>${badge}</span>
              <small>${this.esc(s2 ? `${pk.eraTag} · ${pk.subtitle}` : s1 ? pk.s2Label : pk.s1Label)}</small>
            </span>
          </button>`;
        }).join('')}
      </div>`;
    } else if (this.tab === 'frames') {
      const filtered = PROFILE_FRAMES.filter((f) => {
        const ok = this.hasFrame(f.id);
        if (this.frameFilter === 'special') return f.group === 'special';
        if (this.frameFilter === 'owned') return ok;
        if (this.frameFilter === 'locked') return !ok;
        return true;
      });
      bodyHtml = `<div class="spf-st-filters">
        ${(['all', 'special', 'owned', 'locked'] as const).map((k) => `<button type="button" class="spf-st-chip ${this.frameFilter === k ? 'active' : ''}" data-ff="${k}">${k === 'all' ? 'All' : k === 'special' ? 'Sets' : k === 'owned' ? 'Owned' : 'Locked'}</button>`).join('')}
      </div>
      <div class="spf-st-grid">
        ${filtered.map((f) => {
          const ok = this.hasFrame(f.id);
          return `<button type="button" class="spf-st-item ${this.state.avatarFrame === f.id ? 'active' : ''} ${ok ? '' : 'locked'}" data-fr="${f.id}">
            ${this.renderMiniAvatar(f.id)}
            <span class="spf-st-item-txt"><b>${this.esc(f.label)}</b><small>${ok ? this.esc(f.group === 'special' ? 'Set' : 'Owned') : this.esc(f.reqLabel)}</small></span>
            ${ok ? '' : LOCK_SVG}
          </button>`;
        }).join('')}
      </div>
      <div class="spf-st-row">
        <span class="hint">${this.esc(this.labels.corners)}</span>
        <div class="spf-st-filters">
          ${(['rounded', 'sharp', 'circle'] as const).map((r) => `<button type="button" class="spf-st-chip ${this.state.avatarRadius === r ? 'active' : ''}" data-rad="${r}">${r}</button>`).join('')}
        </div>
      </div>`;
    } else if (this.tab === 'banner') {
      const filtered = PROFILE_BANNERS.filter((b) => {
        if (this.bannerFilter === 'special') return b.group === 'special';
        if (this.bannerFilter === 'art') return b.group === 'general';
        if (this.bannerFilter === 'animated') return b.group === 'starter' || b.group === 'legacy-supporter' || b.group === 'custom';
        return true;
      });
      bodyHtml = `<div class="spf-st-filters">
        ${(['all', 'special', 'art', 'animated'] as const).map((k) => `<button type="button" class="spf-st-chip ${this.bannerFilter === k ? 'active' : ''}" data-banf="${k}">${k === 'all' ? 'All' : k === 'special' ? 'Sets (12)' : k === 'art' ? 'Art (6)' : 'Animated'}</button>`).join('')}
      </div>
      <div class="spf-st-grid">
        ${filtered.map((b) => {
          const ok = this.hasBanner(b.id);
          const url = this.bannerImgUrl(b.id);
          const thumb = url
            ? `<img class="spf-st-bg-th" src="${this.esc(url)}" alt="" />`
            : `<span class="spf-st-bg-th" style="background:${this.esc(b.swatch || '#1c1a18')}"></span>`;
          return `<button type="button" class="spf-st-item ${this.state.bannerTheme === b.id ? 'active' : ''} ${ok ? '' : 'locked'}" data-ban="${b.id}">
            ${thumb}
            <span class="spf-st-item-txt"><b>${this.esc(b.label)}</b><small>${ok ? 'Owned' : this.esc(b.reqLabel)}</small></span>
            ${ok ? '' : LOCK_SVG}
          </button>`;
        }).join('')}
      </div>`;
    } else if (this.tab === 'bgs') {
      const filtered = PROFILE_BGS.filter((b) => {
        if (this.bgFilter === 'special') return b.group === 'special';
        if (this.bgFilter === 'general') return b.group !== 'special';
        return true;
      });
      bodyHtml = `<div class="spf-st-filters">
        ${(['all', 'special', 'general'] as const).map((k) => `<button type="button" class="spf-st-chip ${this.bgFilter === k ? 'active' : ''}" data-bf="${k}">${k === 'all' ? 'All' : k === 'special' ? 'Sets (12)' : 'General'}</button>`).join('')}
      </div>
      <div class="spf-st-grid">
        ${filtered.map((b) => {
          const ok = this.hasBg(b.id);
          const url = this.bgImgUrl(b.id);
          const thumb = url
            ? `<img class="spf-st-bg-th" src="${this.esc(url)}" alt="" />`
            : `<span class="spf-st-bg-th" style="background:${this.esc(b.swatch || '#1c1a18')}"></span>`;
          return `<button type="button" class="spf-st-item ${this.state.profileBg === b.id ? 'active' : ''} ${ok ? '' : 'locked'}" data-bg="${b.id}">
            ${thumb}
            <span class="spf-st-item-txt"><b>${this.esc(b.label)}</b><small>${ok ? 'Owned' : this.esc(b.reqLabel)}</small></span>
            ${ok ? '' : LOCK_SVG}
          </button>`;
        }).join('')}
      </div>
      <div class="spf-st-row">
        <div class="spf-st-filters">
          <button type="button" class="spf-st-chip ${this.state.profileBgFit === 'cover' ? 'active' : ''}" data-fit="cover">${this.esc(this.labels.fitCover)}</button>
          <button type="button" class="spf-st-chip ${this.state.profileBgFit === 'framed' ? 'active' : ''}" data-fit="framed">${this.esc(this.labels.fitFramed)}</button>
        </div>
        <label class="spf-st-slider"><span>${this.esc(this.labels.blur)} <b class="mono">${this.state.profileBgBlur}px</b></span><input type="range" min="0" max="12" value="${this.state.profileBgBlur}" data-sl="blur" /></label>
        <label class="spf-st-slider"><span>${this.esc(this.labels.dim)} <b class="mono">${this.state.profileBgDim}%</b></span><input type="range" min="0" max="75" value="${this.state.profileBgDim}" data-sl="dim" /></label>
      </div>`;
    } else if (this.tab === 'mini') {
      const previewMarkup = renderMiniCardMarkup({
        id: 'preview',
        username: 'You',
        avatarDataUrl: this.avatarUrl,
        avatarFrame: this.state.avatarFrame,
        avatarRadius: this.state.avatarRadius,
        profileTitle: this.state.profileTitle,
        miniBg: this.state.miniBg,
        customMiniBgUrl: this.state.customMiniBgUrl,
        profileAccent: this.state.profileAccent,
        online: true,
        statusText: 'Online · Hover Card Preview',
      }, this.resolveMedia);
      bodyHtml = `<div class="spf-mini-preview-wrap">
        <div class="mrt-mini-card spf-mini-preview-card">${previewMarkup}</div>
      </div>
      <div class="spf-st-grid">
        ${PROFILE_MINI_BGS.map((mb) => {
          const ok = this.hasMiniBg(mb.id);
          const url = this.miniImgUrl(mb.id);
          const thumb = url
            ? `<img class="spf-st-bg-th" src="${this.esc(url)}" alt="" />`
            : `<span class="spf-st-bg-th" style="background:${this.esc(mb.swatch || '#1c1a18')}"></span>`;
          return `<button type="button" class="spf-st-item ${this.state.miniBg === mb.id ? 'active' : ''} ${ok ? '' : 'locked'}" data-mbg="${mb.id}">
            ${thumb}
            <span class="spf-st-item-txt"><b>${this.esc(mb.label)}</b><small>${ok ? 'Owned' : this.esc(mb.reqLabel)}</small></span>
            ${ok ? '' : LOCK_SVG}
          </button>`;
        }).join('')}
      </div>`;
    } else {
      const hexAcc = /^#[0-9a-f]{6}$/i.test(this.state.profileAccent) ? this.state.profileAccent : '#ff6a2b';
      bodyHtml = `<div class="spf-st-row">
        <label class="spf-st-slider" style="flex:1"><span>${this.esc(this.labels.opacity)} <b class="mono">${this.state.profileOpacity}%</b></span><input type="range" min="25" max="98" value="${this.state.profileOpacity}" data-sl="opacity" /></label>
        <label class="spf-st-color"><span>Hex</span><input type="color" value="${hexAcc}" data-acc-hex /></label>
      </div>
      <div class="spf-st-grid">
        ${PROFILE_THEMES.map((th) => {
          const ok = this.hasTheme(th.id);
          return `<button type="button" class="spf-st-item ${this.state.profileTheme === th.id ? 'active' : ''} ${ok ? '' : 'locked'}" data-th="${th.id}">
            <span class="spf-st-sw" style="background:${this.esc(th.swatch || '#181715')}"></span>
            <span class="spf-st-item-txt"><b>${this.esc(th.label)}</b><small>${ok ? 'Owned' : this.esc(th.reqLabel)}</small></span>
            ${ok ? '' : LOCK_SVG}
          </button>`;
        }).join('')}
      </div>
      <div class="spf-st-row">
        <div>
          <label class="hint">${this.esc(this.labels.titleLbl)}</label>
          <select class="spf-st-sel" data-sel="title">
            <option value="">—</option>
            ${PROFILE_TITLES.map((t) => {
              const ok = this.hasTitle(t.id);
              return `<option value="${t.id}" ${this.state.profileTitle === t.id ? 'selected' : ''} ${ok ? '' : 'disabled'}>${this.esc(t.label)}${ok ? '' : ' (Locked)'}</option>`;
            }).join('')}
          </select>
        </div>
        <div>
          <label class="hint">${this.esc(this.labels.commentsPolicyLbl)}</label>
          <select class="spf-st-sel" data-sel="cpol">
            <option value="public" ${this.state.commentsPolicy === 'public' ? 'selected' : ''}>Public</option>
            <option value="friends" ${this.state.commentsPolicy === 'friends' ? 'selected' : ''}>Friends Only</option>
            <option value="off" ${this.state.commentsPolicy === 'off' ? 'selected' : ''}>Disabled</option>
          </select>
        </div>
      </div>`;
    }

    this.host.innerHTML = `<div class="spf-studio">
      <div class="spf-st-tabs">
        <button type="button" class="spf-st-tab ${this.tab === 'sets' ? 'active' : ''}" data-tab="sets">${this.esc(this.labels.tabSets)}</button>
        <button type="button" class="spf-st-tab ${this.tab === 'frames' ? 'active' : ''}" data-tab="frames">${this.esc(this.labels.tabFrames)}</button>
        <button type="button" class="spf-st-tab ${this.tab === 'banner' ? 'active' : ''}" data-tab="banner">${this.esc(this.labels.tabBanner)}</button>
        <button type="button" class="spf-st-tab ${this.tab === 'bgs' ? 'active' : ''}" data-tab="bgs">${this.esc(this.labels.tabBgs)}</button>
        <button type="button" class="spf-st-tab ${this.tab === 'mini' ? 'active' : ''}" data-tab="mini">${this.esc(this.labels.tabMini)}</button>
        <button type="button" class="spf-st-tab ${this.tab === 'theme' ? 'active' : ''}" data-tab="theme">${this.esc(this.labels.tabTheme)}</button>
      </div>
      ${lockWarn ? `<div class="spf-st-lockwarn">${LOCK_SVG}<span>${this.esc(this.labels.lockedPreview)}</span></div>` : ''}
      <div class="spf-st-body">${bodyHtml}</div>
    </div>`;

    this.host.querySelectorAll<HTMLButtonElement>('[data-tab]').forEach((b) =>
      b.addEventListener('click', () => { this.tab = b.dataset.tab as any; this.render(); }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-ff]').forEach((b) =>
      b.addEventListener('click', () => { this.frameFilter = b.dataset.ff as any; this.render(); }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-bf]').forEach((b) =>
      b.addEventListener('click', () => { this.bgFilter = b.dataset.bf as any; this.render(); }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-banf]').forEach((b) =>
      b.addEventListener('click', () => { this.bannerFilter = b.dataset.banf as any; this.render(); }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-pack]').forEach((b) =>
      b.addEventListener('click', () => {
        const pk = SPECIAL_PROFILE_PACKS.find((x) => x.id === b.dataset.pack);
        if (!pk) return;
        this.state.specialPackId = pk.id;
        this.state.avatarFrame = pk.frameId;
        this.state.profileBg = pk.bgId;
        this.state.bannerTheme = pk.bannerId;
        this.state.miniBg = pk.miniBgId;
        this.state.profileTheme = pk.themeId;
        this.state.profileAccent = pk.accent;
        this.state.profileTitle = pk.titleId;
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-fr]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.avatarFrame = b.dataset.fr || 'none';
        this.state.specialPackId = '';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-bg]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.profileBg = b.dataset.bg || 'none';
        this.state.specialPackId = '';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-ban]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.bannerTheme = b.dataset.ban || 'classic';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-mbg]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.miniBg = b.dataset.mbg || 'none';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-th]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.profileTheme = b.dataset.th || 'default';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-rad]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.avatarRadius = (b.dataset.rad as any) || 'rounded';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLButtonElement>('[data-fit]').forEach((b) =>
      b.addEventListener('click', () => {
        this.state.profileBgFit = b.dataset.fit === 'framed' ? 'framed' : 'cover';
        this.emit();
        this.render();
      }),
    );
    this.host.querySelectorAll<HTMLInputElement>('[data-sl]').forEach((inp) =>
      inp.addEventListener('input', () => {
        const k = inp.dataset.sl;
        const v = Number(inp.value) || 0;
        if (k === 'opacity') this.state.profileOpacity = v;
        if (k === 'blur') this.state.profileBgBlur = v;
        if (k === 'dim') this.state.profileBgDim = v;
        const lbl = inp.parentElement?.querySelector('b');
        if (lbl) lbl.textContent = k === 'blur' ? `${v}px` : `${v}%`;
        this.emit();
      }),
    );
    this.host.querySelector<HTMLInputElement>('[data-acc-hex]')?.addEventListener('input', (e) => {
      this.state.profileAccent = (e.target as HTMLInputElement).value;
      this.emit();
    });
    this.host.querySelector<HTMLSelectElement>('[data-sel="title"]')?.addEventListener('change', (e) => {
      this.state.profileTitle = (e.target as HTMLSelectElement).value;
      this.emit();
    });
    this.host.querySelector<HTMLSelectElement>('[data-sel="cpol"]')?.addEventListener('change', (e) => {
      this.state.commentsPolicy = (e.target as HTMLSelectElement).value as any;
      this.emit();
    });
  }
}

export function renderProfileComments(opts: {
  container: HTMLElement | null;
  comments: ProfileCommentEntry[];
  profileOwnerId: string;
  currentUserId: string;
  isAdmin: boolean;
  canPost: boolean;
  policyNote: string;
  onPost: (text: string) => Promise<void>;
  onDelete: (commentId: string) => Promise<void>;
}): void {
  const { container, comments, profileOwnerId, currentUserId, isAdmin, canPost, policyNote, onPost, onDelete } = opts;
  if (!container) return;
  container.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'spf-box-head';
  const h4 = document.createElement('h4');
  h4.textContent = 'Comments';
  const meta = document.createElement('span');
  meta.className = 'mono spf-box-meta';
  meta.textContent = String(comments.length);
  head.append(h4, meta);
  container.appendChild(head);

  if (canPost) {
    const form = document.createElement('form');
    form.className = 'spf-cmt-form';
    const inp = document.createElement('input');
    inp.type = 'text';
    inp.maxLength = 240;
    inp.className = 'text-input';
    inp.placeholder = '+rep, gg...';
    const btn = document.createElement('button');
    btn.type = 'submit';
    btn.className = 'btn btn-sm btn-accent';
    btn.textContent = 'Post';
    form.append(inp, btn);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = inp.value.trim();
      if (!v) return;
      btn.disabled = true;
      try {
        await onPost(v);
        inp.value = '';
      } finally {
        btn.disabled = false;
      }
    });
    container.appendChild(form);
  } else if (policyNote) {
    const note = document.createElement('div');
    note.className = 'hint';
    note.style.marginBottom = '8px';
    note.textContent = policyNote;
    container.appendChild(note);
  }

  const list = document.createElement('div');
  list.className = 'spf-cmt-list';
  for (const c of comments) {
    const row = document.createElement('div');
    row.className = 'spf-cmt-row';
    const body = document.createElement('div');
    body.className = 'spf-cmt-body';
    const top = document.createElement('div');
    top.className = 'spf-cmt-top';
    const author = document.createElement('strong');
    author.textContent = c.authorName;
    const when = document.createElement('span');
    when.className = 'mono';
    when.textContent = c.createdAt ? new Date(c.createdAt).toLocaleDateString() : '';
    top.append(author, when);
    const txt = document.createElement('div');
    txt.className = 'spf-cmt-txt';
    txt.textContent = c.text;
    body.append(top, txt);
    row.appendChild(body);
    if (isAdmin || currentUserId === profileOwnerId || currentUserId === c.authorId) {
      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'spf-cmt-del';
      del.textContent = 'x';
      del.addEventListener('click', () => { void onDelete(c.id); });
      row.appendChild(del);
    }
    list.appendChild(row);
  }
  container.appendChild(list);
}
