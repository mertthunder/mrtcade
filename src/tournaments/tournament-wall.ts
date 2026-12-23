import type { LobbyRoomItem } from '../network/room-signaling';

export interface TournamentTeam {
  id: string;
  name: string;
  members: Array<{ userId: string; nick: string }>;
}

export interface TournamentMatch {
  matchId: string;
  round: number;
  slot: number;
  teamAId: string | null;
  teamBId: string | null;
  roomCode: string;
  winnerTeamId: string | null;
  status: 'pending' | 'ready' | 'live' | 'done' | 'bye';
  scoreA?: number;
  scoreB?: number;
  startedAt?: number;
  endsAt?: number;
  finishedA?: boolean;
  finishedB?: boolean;
}

export interface TournamentItem {
  id: string;
  name: string;
  game: string;
  consoleType: string;
  format: 'single-elim' | 'round-robin';
  maxTeams: number;
  playersPerTeam: 1 | 2;
  matchMode?: 'normal-1v1' | 'score-race-1v1' | 'coop-2v2';
  raceDurationSec?: number;
  status: 'open' | 'active' | 'finished';
  hostNick: string;
  hostUserId: string;
  teamCount: number;
  teams: TournamentTeam[];
  matches: TournamentMatch[];
  winnerTeamId: string | null;
  createdAt: number;
}

export class TournamentClient {
  private baseUrl: string;
  private getToken: () => string;

  constructor(baseUrl: string, getToken: () => string) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.getToken = getToken;
  }

  public setBaseUrl(url: string): void {
    this.baseUrl = url.replace(/\/+$/, '');
  }

  private headers(): Record<string, string> {
    const h: Record<string, string> = { 'Content-Type': 'application/json' };
    const tok = this.getToken();
    if (tok) h['Authorization'] = `Bearer ${tok}`;
    return h;
  }

  public async list(): Promise<TournamentItem[]> {
    const r = await fetch(`${this.baseUrl}/api/tournaments`, { cache: 'no-store' });
    const d = await r.json();
    return Array.isArray(d?.items) ? d.items : [];
  }

  public async create(payload: {
    name: string;
    game: string;
    consoleType: string;
    format?: 'single-elim' | 'round-robin';
    maxTeams?: number;
    playersPerTeam?: 1 | 2;
    matchMode?: 'normal-1v1' | 'score-race-1v1' | 'coop-2v2';
    raceDurationSec?: number;
  }): Promise<TournamentItem> {
    const r = await fetch(`${this.baseUrl}/api/tournaments`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(payload),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not create tournament');
    return d.tournament;
  }

  public async join(id: string, teamName = ''): Promise<TournamentItem> {
    const r = await fetch(`${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/join`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ teamName }),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not join tournament');
    return d.tournament;
  }

  public async start(id: string): Promise<TournamentItem> {
    const r = await fetch(`${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/start`, {
      method: 'POST',
      headers: this.headers(),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not start tournament');
    return d.tournament;
  }

  public async leave(id: string): Promise<TournamentItem> {
    const r = await fetch(`${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/leave`, {
      method: 'POST',
      headers: this.headers(),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not leave tournament');
    return d.tournament;
  }

  public async delete(id: string): Promise<boolean> {
    const r = await fetch(`${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/delete`, {
      method: 'POST',
      headers: this.headers(),
    });
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not delete tournament');
    return true;
  }

  public async bindMatchRoom(id: string, matchId: string, roomCode: string): Promise<TournamentItem> {
    const r = await fetch(
      `${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/match/${encodeURIComponent(matchId)}/room`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ roomCode }),
      }
    );
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not bind room to match');
    return d.tournament;
  }

  public async clearMatchRoom(id: string, matchId: string): Promise<TournamentItem> {
    const r = await fetch(
      `${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/match/${encodeURIComponent(matchId)}/clear`,
      {
        method: 'POST',
        headers: this.headers(),
      }
    );
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not reset match room');
    return d.tournament;
  }

  public async reportMatchScore(
    id: string,
    matchId: string,
    score: number,
    finished = false
  ): Promise<TournamentItem> {
    const r = await fetch(
      `${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/match/${encodeURIComponent(matchId)}/score`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ score, finished }),
      }
    );
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not report match score');
    return d.tournament;
  }

  public async reportResult(id: string, matchId: string, winnerTeamId: string): Promise<TournamentItem> {
    const r = await fetch(
      `${this.baseUrl}/api/tournaments/${encodeURIComponent(id)}/match/${encodeURIComponent(matchId)}/result`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({ winnerTeamId }),
      }
    );
    const d = await r.json();
    if (!r.ok || !d.ok) throw new Error(d?.error || 'Could not report match winner');
    return d.tournament;
  }

  public getLiveMatches(t: TournamentItem): TournamentMatch[] {
    return (t.matches || []).filter((m) => Boolean(m.roomCode) && m.status !== 'done');
  }

  public toLobbyRooms(t: TournamentItem): LobbyRoomItem[] {
    const teamName = (id: string | null) => t.teams.find((x) => x.id === id)?.name || 'TBD';
    return this.getLiveMatches(t).map((m) => ({
      roomCode: m.roomCode,
      hostFakeIp: '',
      hostNick: teamName(m.teamAId),
      guestNick: teamName(m.teamBId),
      romName: `${t.name} · ${t.game}`,
      consoleType: t.consoleType as any,
      state: 'playing',
      players: 2,
      hasPassword: false,
      isDemo: false,
    }));
  }
}

/**
 * Multi-view Tournament Spectator Wall (1 / 2 / 4 / 8 tiles, click to focus audio).
 */
export function buildTournamentWallSlots(
  matches: TournamentMatch[],
  maxTiles: 1 | 2 | 4 | 8 = 4
): Array<{ matchId: string; roomCode: string; muted: boolean }> {
  return matches.slice(0, maxTiles).map((m, idx) => ({
    matchId: m.matchId,
    roomCode: m.roomCode,
    muted: idx !== 0,
  }));
}
