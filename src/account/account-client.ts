export interface FavoriteGameShowcase {
  title: string;
  console: string;
  note: string;
}

export interface MediaCrop {
  x: number;
  y: number;
  zoom: number;
}

export interface ProfileMediaCrops {
  avatar?: MediaCrop;
  banner?: MediaCrop;
  bg?: MediaCrop;
  miniBg?: MediaCrop;
}

export interface AvatarFrameGenConfig {
  style: string;
  c1: string;
  c2: string;
  speed: number;
}

export interface HighScoreEntry {
  game: string;
  consoleType: string;
  score: number;
  updatedAt: number;
}

export interface MrtcadeUser {
  id: string;
  email: string;
  username: string;
  role: string;
  isSupporter?: boolean;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  avatarDataUrl: string;
  bio?: string;
  bannerTheme?: string;
  profileBg?: string;
  avatarFrame?: string;
  avatarFrameGen?: AvatarFrameGenConfig | null;
  profileAccent?: string;
  customBgUrl?: string;
  customBannerUrl?: string;
  miniBg?: string;
  customMiniBgUrl?: string;
  mediaCrop?: ProfileMediaCrops;
  favoriteGame?: FavoriteGameShowcase;
  favoriteConsole?: string;
  statusText?: string;
  profileTheme?: string;
  profileOpacity?: number;
  profileBgBlur?: number;
  profileBgDim?: number;
  profileBgFit?: 'cover' | 'framed';
  avatarRadius?: 'rounded' | 'sharp' | 'circle';
  profileTitle?: string;
  specialPackId?: string;
  commentsPolicy?: 'public' | 'friends' | 'off';
  highScores?: HighScoreEntry[];
  customBadges?: { id: string; label: string; color: string }[];
  manualTrophies?: string[];
  createdAt: number;
  lastLoginAt?: number | null;
}

export interface ProfileCommentEntry {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar?: string;
  authorFrame?: string;
  text: string;
  createdAt: number;
}

export interface PublicPlayerProfile {
  id: string;
  username: string;
  role: string;
  isSupporter?: boolean;
  avatarDataUrl: string;
  bio?: string;
  bannerTheme?: string;
  profileBg?: string;
  avatarFrame?: string;
  avatarFrameGen?: AvatarFrameGenConfig | null;
  profileAccent?: string;
  customBgUrl?: string;
  customBannerUrl?: string;
  miniBg?: string;
  customMiniBgUrl?: string;
  mediaCrop?: ProfileMediaCrops;
  favoriteGame?: FavoriteGameShowcase;
  favoriteConsole?: string;
  statusText?: string;
  profileTheme?: string;
  profileOpacity?: number;
  profileBgBlur?: number;
  profileBgDim?: number;
  profileBgFit?: 'cover' | 'framed';
  avatarRadius?: 'rounded' | 'sharp' | 'circle';
  profileTitle?: string;
  specialPackId?: string;
  commentsPolicy?: 'public' | 'friends' | 'off';
  unlockedCosmetics?: import('../shared/profile-catalog').UnlockedCosmetics;
  comments?: ProfileCommentEntry[];
  highScores?: HighScoreEntry[];
  customBadges?: { id: string; label: string; color: string }[];
  createdAt: number;
  lastLoginAt?: number | null;
  online: boolean;
  roomCode: string | null;
  roomGame: string | null;
  stats: {
    roomsPlayed: number;
    forumThreads: number;
    forumReplies: number;
    consolesPlayed: number;
    friendCount: number;
  };
  trophies: MrtcadeTrophy[];
  unlockedTrophies?: number;
  recentRooms?: {
    code: string;
    romName: string;
    system: string;
    hostNick: string;
    guestNick: string;
    durationSec: number;
    closedAt: number;
  }[];
  friendsPreview?: {
    id: string;
    username: string;
    avatarDataUrl: string;
    avatarFrame?: string;
    online: boolean;
    roomGame?: string | null;
  }[];
  sharedThreads?: {
    id: string;
    title: string;
    category?: string;
    systemTag?: string;
    createdAt: number;
    replyCount?: number;
  }[];
  friendshipStatus: 'self' | 'friends' | 'incoming' | 'outgoing' | 'none' | 'admin';
}

export interface MrtcadeTrophy {
  id: string;
  name: string;
  tier: 'bronze' | 'silver' | 'gold' | 'platinum' | 'special';
  category?: string;
  xp?: number;
  icon: string;
  desc: string;
  unlocked: boolean;
}

export interface FriendPeer {
  id: string;
  username: string;
  avatarDataUrl: string;
  avatarFrame?: string;
  avatarRadius?: 'rounded' | 'sharp' | 'circle';
  profileTitle?: string;
  miniBg?: string;
  customMiniBgUrl?: string;
  profileAccent?: string;
  isSupporter?: boolean;
  online: boolean;
  roomCode: string | null;
  roomGame: string | null;
}

export interface FriendsSnapshot {
  friends: FriendPeer[];
  incoming: FriendPeer[];
  outgoing: FriendPeer[];
}

export interface RoomHistoryEntry {
  id: string;
  roomCode: string;
  consoleType: string;
  romName: string;
  hostNick: string;
  durationSec: number;
  closedAt: number;
}

export interface SyncedLibraryKey {
  key: string;
  serverUrl: string;
  name?: string;
  author?: string;
  description?: string;
  accent?: string;
  addedAt: number;
}

export interface MePayload {
  authenticated: boolean;
  user: MrtcadeUser | null;
  libraryKeys?: SyncedLibraryKey[];
  libraryKeysUpdatedAt?: number;
  trophies: MrtcadeTrophy[];
  unlockedTrophies: number;
  friendsSummary?: { total: number; online: number; incoming: number };
  smtpConfigured: boolean;
  networkError?: boolean;
}

const TOKEN_STORAGE_KEY = 'mrtcade.authToken.v1';

export class AccountClient {
  private baseUrl: string;
  private token: string;

  constructor(baseUrl = 'https://mrtcade.online') {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = this.loadStoredToken();
  }

  public setBaseUrl(url: string): void {
    const clean = url.trim().replace(/\/+$/, '');
    if (clean) this.baseUrl = clean;
  }

  public getToken(): string {
    return this.token;
  }

  public resolveMediaUrl(raw?: string | null): string {
    let s = String(raw || '').trim();
    if (!s) return '';
    if (s.startsWith('/uploads/')) return `${this.baseUrl}${s}`;
    // Auto-upgrade Tenor static thumbnail previews (AAAAe/AAAAf/AAAAi/AAAAk .png/.jpg/.webp) to animated .gif
    s = s.replace(
      /^(https?:\/\/media\d*\.tenor\.com\/(?:m\/)?[A-Za-z0-9_-]+?)AAAA[efikoEFK](\/[^?#]+?)\.(?:png|jpe?g|webp)(\?.*)?$/i,
      '$1AAAAC$2.gif$3'
    );
    // Auto-upgrade Giphy share URLs to direct animated giphy.gif
    const giphyMatch = s.match(/^https?:\/\/(?:www\.)?giphy\.com\/gifs\/(?:[^/?#]+-)?([A-Za-z0-9]+)(?:[/?#].*)?$/i);
    if (giphyMatch) {
      s = `https://media.giphy.com/media/${giphyMatch[1]}/giphy.gif`;
    }
    // Auto-upgrade Imgur .gifv to animated .gif
    if (/^https?:\/\/i\.imgur\.com\/[A-Za-z0-9]+\.gifv$/i.test(s)) {
      s = s.replace(/\.gifv$/i, '.gif');
    }
    return s;
  }

  private loadStoredToken(): string {
    try {
      return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }

  private getAndroidPlugin(): any {
    return (window as any)?.Capacitor?.Plugins?.MrtcadeAndroid || null;
  }

  private saveToken(tok: string): void {
    this.token = tok.trim();
    try {
      if (this.token) localStorage.setItem(TOKEN_STORAGE_KEY, this.token);
      else localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {}
    try {
      const p = this.getAndroidPlugin();
      if (typeof p?.saveAuthToken === 'function') {
        void p.saveAuthToken({ token: this.token });
      }
    } catch {}
  }

  private deviceLabel(): string {
    if ((window as any).Capacitor?.isNativePlatform?.()) return 'mrtcade Android APK';
    if ((window as any).__TAURI_INTERNALS__ || (window as any).__TAURI__) return 'mrtcade Windows Desktop';
    return 'mrtcade Client';
  }

  private async api<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
    const headers: Record<string, string> = {};
    if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.error || `HTTP ${res.status}`);
    }
    return data as T;
  }

  public async fetchMe(): Promise<MePayload> {
    if (!this.token) {
      try {
        const p = this.getAndroidPlugin();
        if (typeof p?.loadAuthToken === 'function') {
          const res = await p.loadAuthToken();
          const restored = String(res?.token || '').trim();
          if (restored) {
            this.saveToken(restored);
          }
        }
      } catch {}
    }
    if (!this.token) {
      return { authenticated: false, user: null, trophies: [], unlockedTrophies: 0, smtpConfigured: false };
    }
    try {
      const data = await this.api<MePayload>('/api/user/me');
      if (!data.authenticated) {
        this.saveToken('');
      } else if (this.token) {
        try {
          const p = this.getAndroidPlugin();
          if (typeof p?.saveAuthToken === 'function') {
            void p.saveAuthToken({ token: this.token });
          }
        } catch {}
      }
      return data;
    } catch {
      return { authenticated: false, networkError: true, user: null, trophies: [], unlockedTrophies: 0, smtpConfigured: false };
    }
  }

  public async login(email: string, password: string): Promise<{
    requires2FA?: boolean;
    requiresVerification?: boolean;
    challengeId?: string;
    email?: string;
    user?: MrtcadeUser;
  }> {
    const res = await this.api<any>('/api/user/login', 'POST', {
      email,
      password,
      deviceLabel: this.deviceLabel(),
    });
    if (res.token) this.saveToken(res.token);
    return res;
  }

  public async register(email: string, username: string, password: string): Promise<{
    requires2FA?: boolean;
    requiresVerification?: boolean;
    challengeId?: string;
    email?: string;
    user?: MrtcadeUser;
  }> {
    const res = await this.api<any>('/api/user/register', 'POST', {
      email,
      username,
      password,
      deviceLabel: this.deviceLabel(),
    });
    if (res.token) this.saveToken(res.token);
    return res;
  }

  public async verifyOtp(challengeId: string, code: string): Promise<{ user?: MrtcadeUser }> {
    const res = await this.api<any>('/api/user/verify-otp', 'POST', {
      challengeId,
      code,
      deviceLabel: this.deviceLabel(),
    });
    if (res.token) this.saveToken(res.token);
    return res;
  }

  public async resendOtp(challengeId: string): Promise<{ ok: boolean; email?: string; retryAfterSec?: number }> {
    return this.api<any>('/api/user/resend-otp', 'POST', { challengeId });
  }

  public async searchPublicPlayers(
    query: string,
    limit = 10,
  ): Promise<Array<{ id: string; username: string; displayName?: string; avatarPhoto?: string; online?: boolean; trophyCount?: number; supporter?: boolean }>> {
    const q = query.trim();
    if (!q) return [];
    try {
      const res = await this.api<{ ok: boolean; users?: any[] }>(
        `/api/players/search?q=${encodeURIComponent(q)}&limit=${limit}`,
      );
      return Array.isArray(res.users) ? res.users : [];
    } catch {
      return [];
    }
  }

  public async logout(): Promise<void> {
    try {
      if (this.token) await this.api('/api/user/logout', 'POST');
    } catch {}
    this.saveToken('');
  }

  public async updateProfile(patch: {
    username?: string;
    avatarDataUrl?: string;
    twoFactorEnabled?: boolean;
    bio?: string;
    bannerTheme?: string;
    profileBg?: string;
    avatarFrame?: string;
    avatarFrameGen?: AvatarFrameGenConfig | null;
    profileAccent?: string;
    customBgUrl?: string;
    customBannerUrl?: string;
    miniBg?: string;
    customMiniBgUrl?: string;
    mediaCrop?: ProfileMediaCrops;
    favoriteGame?: FavoriteGameShowcase;
    favoriteConsole?: string;
    statusText?: string;
    profileTheme?: string;
    profileOpacity?: number;
    profileBgBlur?: number;
    profileBgDim?: number;
    profileBgFit?: 'cover' | 'framed';
    avatarRadius?: 'rounded' | 'sharp' | 'circle';
    profileTitle?: string;
    specialPackId?: string;
    commentsPolicy?: 'public' | 'friends' | 'off';
  }): Promise<MrtcadeUser> {
    const res = await this.api<{ ok: boolean; user: MrtcadeUser }>('/api/user/profile', 'POST', patch);
    return res.user;
  }

  public async syncLibraryKeys(
    libraryKeys: SyncedLibraryKey[],
  ): Promise<{ libraryKeys: SyncedLibraryKey[]; libraryKeysUpdatedAt: number }> {
    const res = await this.api<{
      ok: boolean;
      libraryKeys?: SyncedLibraryKey[];
      libraryKeysUpdatedAt?: number;
    }>('/api/user/profile', 'POST', { libraryKeys });
    return {
      libraryKeys: Array.isArray(res.libraryKeys) ? res.libraryKeys : [],
      libraryKeysUpdatedAt: Number(res.libraryKeysUpdatedAt) || Date.now(),
    };
  }

  public async postProfileComment(userId: string, text: string): Promise<ProfileCommentEntry> {
    const res = await this.api<{ ok: boolean; comment: ProfileCommentEntry }>(
      `/api/users/${encodeURIComponent(userId)}/comments`,
      'POST',
      { text },
    );
    return res.comment;
  }

  public async deleteProfileComment(userId: string, commentId: string): Promise<void> {
    await this.api(
      `/api/users/${encodeURIComponent(userId)}/comments/${encodeURIComponent(commentId)}`,
      'DELETE',
    );
  }

  public async uploadProfileMedia(
    slot: 'avatar' | 'banner' | 'bg' | 'minibg',
    dataUrl: string,
    crop?: MediaCrop,
  ): Promise<{ url: string; user: MrtcadeUser }> {
    const res = await this.api<{ ok: boolean; url: string; user: MrtcadeUser }>('/api/user/profile-media', 'POST', {
      slot,
      dataUrl,
      crop,
    });
    return { url: res.url, user: res.user };
  }

  public async fetchPublicProfile(userId: string): Promise<PublicPlayerProfile | null> {
    try {
      const res = await this.api<{ ok: boolean; profile: PublicPlayerProfile }>(
        `/api/users/${encodeURIComponent(userId)}/profile`
      );
      return res?.ok ? res.profile : null;
    } catch {
      return null;
    }
  }

  public async fetchFriends(): Promise<FriendsSnapshot> {
    if (!this.token) return { friends: [], incoming: [], outgoing: [] };
    const res = await this.api<any>('/api/user/friends');
    return {
      friends: Array.isArray(res.friends) ? res.friends : [],
      incoming: Array.isArray(res.incoming) ? res.incoming : [],
      outgoing: Array.isArray(res.outgoing) ? res.outgoing : [],
    };
  }

  public async sendFriendRequest(target: string): Promise<{ status: string }> {
    return this.api('/api/user/friends/request', 'POST', { target });
  }

  public async acceptFriend(userId: string): Promise<void> {
    await this.api('/api/user/friends/accept', 'POST', { userId });
  }

  public async removeFriend(userId: string): Promise<void> {
    await this.api('/api/user/friends/remove', 'POST', { userId });
  }

  public async fetchRoomHistory(): Promise<RoomHistoryEntry[]> {
    if (!this.token) return [];
    const res = await this.api<{ ok: boolean; items: RoomHistoryEntry[] }>('/api/user/room-history');
    return Array.isArray(res.items) ? res.items : [];
  }
}
