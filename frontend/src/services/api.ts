const BASE = import.meta.env.VITE_API_URL || '';

async function req<T = any>(path: string, options?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(text || `HTTP ${res.status}`);
  }
  return res.json();
}

export const api = {
  // Datasets & Command Centre
  datasetSummary: () => req('/api/datasets/summary'),
  commandCentre: (group?: string) =>
    req(`/api/command-centre${group && group !== 'ALL' ? `?dataset_group=${group}` : ''}`),

  // Analytics
  searchPlayers: (q: string, role: 'batter' | 'bowler' = 'batter') =>
    req(`/api/analytics/players/search?q=${encodeURIComponent(q)}&role=${role}`),
  batsmanStudio: (name: string, group?: string) =>
    req(`/api/analytics/batsman/${encodeURIComponent(name)}${group && group !== 'ALL' ? `?dataset_group=${group}` : ''}`),
  bowlerStudio: (name: string, group?: string) =>
    req(`/api/analytics/bowler/${encodeURIComponent(name)}${group && group !== 'ALL' ? `?dataset_group=${group}` : ''}`),
  matchBreakdown: (matchId: string) => req(`/api/analytics/match/${encodeURIComponent(matchId)}`),
  chasingIntel: (params: { team?: string; opponent?: string; venue?: string; target?: number }) => {
    const qs = new URLSearchParams();
    if (params.team) qs.set('team', params.team);
    if (params.opponent) qs.set('opponent', params.opponent);
    if (params.venue) qs.set('venue', params.venue);
    if (params.target) qs.set('target', String(params.target));
    return req(`/api/analytics/chasing?${qs.toString()}`);
  },
  comparePlayers: (p1: string, p2: string, mode: 'batting' | 'bowling', group?: string) =>
    req(
      `/api/analytics/compare?player1=${encodeURIComponent(p1)}&player2=${encodeURIComponent(p2)}&mode=${mode}${
        group && group !== 'ALL' ? `&dataset_group=${group}` : ''
      }`
    ),

  // Explorer
  explorerFilters: () => req('/api/explorer/filters'),
  explorerMatches: (filters: Record<string, string>) => {
    const qs = new URLSearchParams();
    Object.entries(filters).forEach(([k, v]) => {
      if (v && v !== 'ALL') qs.set(k, v);
    });
    return req(`/api/explorer/matches?${qs.toString()}`);
  },

  // ML & Simulation
  mlInfo: () => req('/api/ml/info'),
  mlTeams: () => req('/api/ml/teams'),
  mlSquad: (team: string) => req(`/api/ml/squad/${encodeURIComponent(team)}`),
  predictWin: (body: any) => req('/api/ml/predict-win', { method: 'POST', body: JSON.stringify(body) }),
  xiCompare: (body: any) => req('/api/ml/xi-compare', { method: 'POST', body: JSON.stringify(body) }),
  simulate: (body: any) => req('/api/simulate', { method: 'POST', body: JSON.stringify(body) }),

  // Operations
  players: () => req('/api/players'),
  createPlayer: (body: any) => req('/api/players', { method: 'POST', body: JSON.stringify(body) }),
  teams: () => req('/api/teams'),
  createTeam: (body: any) => req('/api/teams', { method: 'POST', body: JSON.stringify(body) }),
  tournaments: () => req('/api/tournaments'),
  createTournament: (body: any) => req('/api/tournaments', { method: 'POST', body: JSON.stringify(body) }),
  tournamentDetail: (id: string) => req(`/api/tournaments/${encodeURIComponent(id)}`),
  tournamentStandings: (id: string) => req(`/api/tournaments/${encodeURIComponent(id)}/standings`),
  addTeamToTournament: (id: string, body: any) =>
    req(`/api/tournaments/${encodeURIComponent(id)}/teams`, { method: 'POST', body: JSON.stringify(body) }),
  removeTeamFromTournament: (id: string, teamId: string) =>
    req(`/api/tournaments/${encodeURIComponent(id)}/teams/${encodeURIComponent(teamId)}`, { method: 'DELETE' }),
  teamSquad: (teamId: string) => req(`/api/teams/${encodeURIComponent(teamId)}/squad`),
  addPlayerToSquad: (teamId: string, playerId: string, season = '2026') =>
    req(`/api/teams/${encodeURIComponent(teamId)}/squad`, {
      method: 'POST',
      body: JSON.stringify({ player_id: playerId, season }),
    }),
  removePlayerFromSquad: (teamId: string, playerId: string) =>
    req(`/api/teams/${encodeURIComponent(teamId)}/squad/${encodeURIComponent(playerId)}`, { method: 'DELETE' }),
  matches: () => req('/api/matches'),
  createMatch: (body: any) => req('/api/matches', { method: 'POST', body: JSON.stringify(body) }),
  matchState: (matchId: string) => req(`/api/matches/${encodeURIComponent(matchId)}`),
  startSecondInnings: (matchId: string) =>
    req(`/api/matches/${encodeURIComponent(matchId)}/start-second-innings`, { method: 'POST' }),
  updateMatchStatus: (matchId: string, body: any) =>
    req(`/api/matches/${encodeURIComponent(matchId)}/status`, { method: 'POST', body: JSON.stringify(body) }),
  recordDelivery: (matchId: string, body: any) =>
    req(`/api/matches/${encodeURIComponent(matchId)}/deliveries`, { method: 'POST', body: JSON.stringify(body) }),
  undoDelivery: (matchId: string, deliveryId: string, reason = 'Undo last delivery') =>
    req(`/api/matches/${encodeURIComponent(matchId)}/deliveries/${encodeURIComponent(deliveryId)}?reason=${encodeURIComponent(reason)}`, {
      method: 'DELETE',
    }),
};
