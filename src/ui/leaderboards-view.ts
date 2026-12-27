import { tr, type AppLang } from '../i18n';
import type { MrtReplayFile } from '../speedrun/replay-recorder';
import { exportReplayFile, parseReplayFile } from '../speedrun/replay-recorder';

export interface LeaderboardRow {
  rank: number;
  userId: string;
  username: string;
  gameName: string;
  consoleType: string;
  romHash?: string;
  score: number;
  tier: string;
  replayId?: string | null;
  updatedAt: number;
}

export interface WeeklyChallengeState {
  challenge: {
    weekKey: string;
    title: string;
    gameName: string;
    consoleType: string;
    targetScore: number;
    rewardXp: number;
    badgeId: string;
    startsAt: number;
    endsAt: number;
  };
  leaderboard: LeaderboardRow[];
  myEntry: LeaderboardRow | null;
}

export interface LeaderboardsViewDeps {
  getServerUrl: () => string;
  getAuthToken: () => string | null;
  getLastReplay: () => MrtReplayFile | null;
  getBestScoreForGame: (gameName: string) => number;
  getLang?: () => AppLang;
  onStartReplay: (file: MrtReplayFile) => void;
  onStartGhost: (file: MrtReplayFile) => void;
  onStatus: (msg: string, level: 'ok' | 'warn' | 'err') => void;
}

function esc(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatCountdown(endsAtMs: number): string {
  const diff = Math.max(0, endsAtMs - Date.now());
  const d = Math.floor(diff / 86400000);
  const h = Math.floor((diff % 86400000) / 3600000);
  const m = Math.floor((diff % 3600000) / 60000);
  return `${d}d ${h}h ${m}m`;
}

export class LeaderboardsViewController {
  private readonly deps: LeaderboardsViewDeps;
  private scope: 'global' | 'friends' = 'global';
  private gameQuery = 'all';
  private weeklyState: WeeklyChallengeState | null = null;

  constructor(deps: LeaderboardsViewDeps) {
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
    const scopeGlobal = document.getElementById('lb-scope-global');
    const scopeFriends = document.getElementById('lb-scope-friends');
    const setScope = (s: 'global' | 'friends') => {
      this.scope = s;
      scopeGlobal?.classList.toggle('active', s === 'global');
      scopeFriends?.classList.toggle('active', s === 'friends');
      void this.refreshLeaderboards();
    };
    scopeGlobal?.addEventListener('click', () => setScope('global'));
    scopeFriends?.addEventListener('click', () => setScope('friends'));

    const searchInp = document.getElementById('lb-game-filter') as HTMLInputElement | null;
    document.getElementById('lb-btn-filter')?.addEventListener('click', () => {
      this.gameQuery = (searchInp?.value || '').trim() || 'all';
      void this.refreshLeaderboards();
    });
    searchInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.gameQuery = searchInp.value.trim() || 'all';
        void this.refreshLeaderboards();
      }
    });

    document.getElementById('lb-btn-export-mrtr')?.addEventListener('click', () => {
      const rep = this.deps.getLastReplay();
      if (!rep || rep.events.length === 0) {
        this.deps.onStatus(this.t('lbStatusNoReplay'), 'warn');
        return;
      }
      const blob = exportReplayFile(rep);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      const base = (rep.romName || 'run').replace(/[^a-z0-9_-]+/gi, '_').slice(0, 32);
      a.download = `${base}-${rep.score || 0}.mrtr`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      this.deps.onStatus(this.t('lbStatusExported'), 'ok');
    });

    const loadInp = document.getElementById('lb-load-mrtr-file') as HTMLInputElement | null;
    loadInp?.addEventListener('change', async () => {
      const f = loadInp.files?.[0];
      if (!f) return;
      loadInp.value = '';
      const parsed = parseReplayFile(await f.text());
      if (!parsed) {
        this.deps.onStatus(this.t('lbStatusInvalidMrtr'), 'err');
        return;
      }
      this.deps.onStartGhost(parsed);
      this.deps.onStatus(this.t('lbStatusGhostLoaded', { game: parsed.romName, score: parsed.score.toLocaleString() }), 'ok');
    });

    document.getElementById('weekly-btn-submit')?.addEventListener('click', () => void this.submitWeeklyBest());
  }

  public async refreshLeaderboards(): Promise<void> {
    const listEl = document.getElementById('lb-list');
    if (!listEl) return;
    const base = (this.deps.getServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    const token = this.deps.getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    if (this.scope === 'friends' && !token) {
      listEl.innerHTML = `<div class="hint" style="padding:12px 0;">${esc(this.t('lbFriendsNeedLogin'))}</div>`;
      return;
    }

    try {
      const res = await fetch(
        `${base}/api/leaderboards?game=${encodeURIComponent(this.gameQuery)}&scope=${this.scope}&limit=50`,
        { headers, cache: 'no-store' }
      );
      const data = await res.json();
      const items: LeaderboardRow[] = Array.isArray(data?.items) ? data.items : [];
      if (items.length === 0) {
        listEl.innerHTML = `<div class="hint" style="padding:12px 0;">${esc(this.t('lbNoScores'))}</div>`;
        return;
      }
      const watchLbl = esc(this.t('lbBtnWatch'));
      const ghostLbl = esc(this.t('lbBtnGhost'));
      listEl.innerHTML = items
        .map(
          (r) => `<div class="lb-row">
            <span class="lb-rank">#${r.rank}</span>
            <strong class="lb-user">${esc(r.username)}</strong>
            <span class="lb-game">${esc(r.gameName)} <small>${esc((r.consoleType || '').toUpperCase())}</small></span>
            <span class="lb-tier">${esc(r.tier)}</span>
            <strong class="lb-score">${Number(r.score || 0).toLocaleString()}</strong>
            ${
              r.replayId
                ? `<div class="lb-acts">
                    <button class="btn btn-sm" type="button" data-lb-watch="${esc(r.replayId)}">${watchLbl}</button>
                    <button class="btn btn-sm btn-accent" type="button" data-lb-ghost="${esc(r.replayId)}">${ghostLbl}</button>
                  </div>`
                : ''
            }
          </div>`
        )
        .join('');

      const fetchAndRun = async (replayId: string, mode: 'watch' | 'ghost') => {
        try {
          const rr = await fetch(`${base}/api/replays/${encodeURIComponent(replayId)}`);
          const rd = await rr.json();
          if (!rr.ok || !rd?.ok || !rd?.replay) {
            this.deps.onStatus(this.t('lbStatusReplayMissing'), 'warn');
            return;
          }
          if (mode === 'watch') this.deps.onStartReplay(rd.replay);
          else this.deps.onStartGhost(rd.replay);
        } catch {
          this.deps.onStatus(this.t('lbStatusDownloadErr'), 'err');
        }
      };

      listEl.querySelectorAll<HTMLButtonElement>('[data-lb-watch]').forEach((btn) => {
        btn.addEventListener('click', () => void fetchAndRun(btn.dataset.lbWatch || '', 'watch'));
      });
      listEl.querySelectorAll<HTMLButtonElement>('[data-lb-ghost]').forEach((btn) => {
        btn.addEventListener('click', () => void fetchAndRun(btn.dataset.lbGhost || '', 'ghost'));
      });
    } catch {
      listEl.innerHTML = `<div class="hint" style="padding:12px 0;">${esc(this.t('lbLoadErr'))}</div>`;
    }
  }

  public async refreshWeekly(): Promise<void> {
    const banner = document.getElementById('weekly-banner');
    const listEl = document.getElementById('weekly-list');
    if (!banner || !listEl) return;
    const base = (this.deps.getServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    const token = this.deps.getAuthToken();
    const headers: Record<string, string> = {};
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const res = await fetch(`${base}/api/challenges/weekly`, { headers, cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data?.ok || !data?.challenge) throw new Error('missing');
      this.weeklyState = data as WeeklyChallengeState;
      const ch = data.challenge;
      banner.innerHTML = `
        <div>
          <div class="weekly-kicker">${esc(this.t('weeklyKicker', { console: ch.consoleType.toUpperCase(), time: formatCountdown(ch.endsAt) }))}</div>
          <strong style="font-size:17px;">${esc(ch.title)}</strong>
          <div class="hint">${esc(this.t('weeklyGameLbl'))}: ${esc(ch.gameName)} · ${esc(this.t('weeklyTargetLbl'))}: <b>${ch.targetScore.toLocaleString()}</b> · ${esc(this.t('weeklyRewardLbl'))}: <b>+${ch.rewardXp} XP</b></div>
        </div>
        <button id="weekly-btn-submit-dyn" class="btn btn-sm btn-accent" type="button">${esc(this.t('weeklyBtnSubmit'))}</button>
      `;
      document.getElementById('weekly-btn-submit-dyn')?.addEventListener('click', () => void this.submitWeeklyBest());

      const rows: LeaderboardRow[] = Array.isArray(data.leaderboard) ? data.leaderboard : [];
      if (rows.length === 0) {
        listEl.innerHTML = `<div class="hint" style="padding:12px 0;">${esc(this.t('weeklyNoEntries'))}</div>`;
        return;
      }
      listEl.innerHTML = rows
        .map(
          (r) => `<div class="lb-row">
            <span class="lb-rank">#${r.rank}</span>
            <strong class="lb-user">${esc(r.username)}</strong>
            <span class="lb-tier">${esc(r.tier)}</span>
            <strong class="lb-score">${Number(r.score || 0).toLocaleString()}</strong>
          </div>`
        )
        .join('');
    } catch {
      banner.innerHTML = `<div class="hint">${esc(this.t('weeklyLoadErr'))}</div>`;
    }
  }

  private async submitWeeklyBest(): Promise<void> {
    const token = this.deps.getAuthToken();
    if (!token) {
      this.deps.onStatus(this.t('weeklyStatusNeedLogin'), 'warn');
      return;
    }
    const ch = this.weeklyState?.challenge;
    if (!ch) return;
    const score = this.deps.getBestScoreForGame(ch.gameName);
    if (!score || score <= 0) {
      this.deps.onStatus(this.t('weeklyStatusPlayFirst', { game: ch.gameName }), 'warn');
      return;
    }
    const base = (this.deps.getServerUrl() || 'https://mrtcade.online').replace(/\/+$/, '');
    try {
      const res = await fetch(`${base}/api/challenges/weekly/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ score, gameName: ch.gameName, consoleType: ch.consoleType }),
      });
      const data = await res.json();
      if (res.ok && data?.ok) {
        this.deps.onStatus(
          data.newlyClearedTarget
            ? this.t('weeklyStatusCleared', { xp: ch.rewardXp })
            : this.t('weeklyStatusSubmitted', { score: score.toLocaleString() }),
          'ok'
        );
        void this.refreshWeekly();
      } else {
        this.deps.onStatus(data?.error || this.t('weeklyStatusSubmitErr'), 'err');
      }
    } catch {
      this.deps.onStatus(this.t('weeklyStatusNetErr'), 'err');
    }
  }
}
