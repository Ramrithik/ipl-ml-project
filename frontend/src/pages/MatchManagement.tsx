import React, { useEffect, useState, useCallback } from 'react';
import { Plus, Users, Shield, Trophy, UserPlus, X } from 'lucide-react';
import { api } from '../services/api';

export default function MatchManagement({ onNavigate }: { onNavigate: (p: string) => void }) {
  const [teams, setTeams] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [tournaments, setTournaments] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [tab, setTab] = useState<'matches' | 'tournaments' | 'teams' | 'players'>('tournaments');
  const [msg, setMsg] = useState('');

  // Selected tournament builder state
  const [selectedTourneyId, setSelectedTourneyId] = useState('');
  const [tourneyDetail, setTourneyDetail] = useState<any>(null);
  const [standings, setStandings] = useState<any[]>([]);
  const [existingTeamToAdd, setExistingTeamToAdd] = useState('');
  const [newTourneyTeamName, setNewTourneyTeamName] = useState('');
  const [newTourneyTeamShort, setNewTourneyTeamShort] = useState('');
  const [newTourneyTeamGroup, setNewTourneyTeamGroup] = useState('Group A');
  const [playerPickByTeam, setPlayerPickByTeam] = useState<Record<string, string>>({});

  // Standalone team squad state
  const [selectedTeamId, setSelectedTeamId] = useState('');
  const [selectedTeamSquad, setSelectedTeamSquad] = useState<any[]>([]);

  // Match form
  const [title, setTitle] = useState('New IPL Vision Clash');
  const [venue, setVenue] = useState('Wankhede Stadium, Mumbai');
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [tourneyId, setTourneyId] = useState('');
  const [overs, setOvers] = useState(20);
  const [mainUmpire, setMainUmpire] = useState('Nitin Menon');
  const [squareLegUmpire, setSquareLegUmpire] = useState('Rod Tucker');
  const [scorerName, setScorerName] = useState('Official Scorer');

  // Tournament form
  const [tourneyName, setTourneyName] = useState('');
  const [tourneyFormat, setTourneyFormat] = useState('T20');
  const [tourneySeason, setTourneySeason] = useState('2026');
  const [tourneyOvers, setTourneyOvers] = useState(20);

  // Team form
  const [teamName, setTeamName] = useState('');
  const [shortName, setShortName] = useState('');

  // Player form
  const [playerName, setPlayerName] = useState('');
  const [role, setRole] = useState('Batter');

  const loadTourneyDetail = useCallback(async (id: string) => {
    if (!id) { setTourneyDetail(null); setStandings([]); return; }
    try {
      const [detail, st] = await Promise.all([
        api.tournamentDetail(id),
        api.tournamentStandings(id).catch(() => ({ standings: [] })),
      ]);
      setTourneyDetail(detail);
      setStandings(st.standings || []);
    } catch {
      setTourneyDetail(null);
      setStandings([]);
    }
  }, []);

  const loadTeamSquad = useCallback(async (teamId: string) => {
    if (!teamId) { setSelectedTeamSquad([]); return; }
    try {
      const res = await api.teamSquad(teamId);
      setSelectedTeamSquad(res.players || []);
    } catch {
      setSelectedTeamSquad([]);
    }
  }, []);

  const refresh = useCallback(() => {
    Promise.all([api.teams(), api.players(), api.matches(), api.tournaments()]).then(([ts, ps, ms, trs]) => {
      setTeams(ts || []);
      setPlayers(ps || []);
      setMatches(ms || []);
      setTournaments(trs || []);
      if (ts?.length >= 2 && !t1) {
        setT1(ts[0].id);
        setT2(ts[1].id);
      }
      if (ts?.length >= 1 && !selectedTeamId) {
        setSelectedTeamId(ts[0].id);
      }
      if (trs?.length >= 1) {
        if (!tourneyId) setTourneyId(trs[0].id);
        if (!selectedTourneyId) setSelectedTourneyId(trs[0].id);
      }
    });
  }, [t1, tourneyId, selectedTourneyId, selectedTeamId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (selectedTourneyId) loadTourneyDetail(selectedTourneyId);
  }, [selectedTourneyId, loadTourneyDetail]);

  useEffect(() => {
    if (selectedTeamId) loadTeamSquad(selectedTeamId);
  }, [selectedTeamId, loadTeamSquad]);

  const createMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const officials = [
        mainUmpire.trim() ? { name: mainUmpire.trim(), role: 'main_umpire' } : null,
        squareLegUmpire.trim() ? { name: squareLegUmpire.trim(), role: 'square_leg_umpire' } : null,
        scorerName.trim() ? { name: scorerName.trim(), role: 'scorer' } : null,
      ].filter(Boolean);

      await api.createMatch({
        title,
        venue,
        team1_id: t1,
        team2_id: t2,
        tournament_id: tourneyId || undefined,
        overs_limit: overs,
        match_format: overs === 20 ? 'T20' : overs === 50 ? 'ODI' : 'Custom',
        toss_winner_id: t1,
        toss_decision: 'bat',
        officials,
      });
      setMsg('Match & officials created! Opening Live Scorer…');
      refresh();
      setTimeout(() => onNavigate('scoring'), 500);
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  const handleAddPlayerToTeam = async (teamId: string) => {
    const pid = playerPickByTeam[teamId];
    if (!pid) return;
    await api.addPlayerToSquad(teamId, pid, tourneyDetail?.tournament?.season || '2026');
    setPlayerPickByTeam((prev) => ({ ...prev, [teamId]: '' }));
    setMsg('Registered player added to team squad!');
    if (selectedTourneyId) await loadTourneyDetail(selectedTourneyId);
    if (selectedTeamId === teamId) await loadTeamSquad(teamId);
  };

  const handleRemovePlayerFromTeam = async (teamId: string, playerId: string) => {
    await api.removePlayerFromSquad(teamId, playerId);
    setMsg('Player removed from active squad (historical records preserved).');
    if (selectedTourneyId) await loadTourneyDetail(selectedTourneyId);
    if (selectedTeamId === teamId) await loadTeamSquad(teamId);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Match, Tournament, Team & Player Management</h1>
          <p className="text-xs text-slate-400">
            Create tournaments, add or create teams inside them, assign already-registered players, and launch matches.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {(['tournaments', 'teams', 'players', 'matches'] as const).map((k) => (
            <button
              key={k}
              onClick={() => setTab(k)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold capitalize ${
                tab === k ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              {k}
            </button>
          ))}
        </div>
      </div>

      {msg && (
        <div className="flex items-center justify-between rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">
          <span>{msg}</span>
          <button onClick={() => setMsg('')}><X className="h-3.5 w-3.5" /></button>
        </div>
      )}

      {/* ---------------- TOURNAMENTS BUILDER TAB ---------------- */}
      {tab === 'tournaments' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Left column: Create + List Tournaments */}
          <div className="space-y-4">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const created = await api.createTournament({
                  name: tourneyName,
                  format: tourneyFormat,
                  overs_per_innings: tourneyOvers,
                  season: tourneySeason,
                });
                setTourneyName('');
                setMsg('Tournament created! Now add teams below.');
                refresh();
                if (created?.id) setSelectedTourneyId(created.id);
              }}
              className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5"
            >
              <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                <Trophy className="h-4 w-4 text-amber-400" /> Step 1: Create Tournament
              </h3>
              <input value={tourneyName} onChange={(e) => setTourneyName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Tournament Name (e.g. Amrita Cup 2026)" />
              <select value={tourneyFormat} onChange={(e) => {
                const fmt = e.target.value;
                setTourneyFormat(fmt);
                setTourneyOvers(fmt === 'ODI' ? 50 : fmt === 'T20' ? 20 : 10);
              }} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
                <option value="T20">T20 (20 overs)</option>
                <option value="ODI">ODI (50 overs)</option>
                <option value="Custom">Custom Limited-Overs</option>
              </select>
              <div className="grid grid-cols-2 gap-2">
                <input value={tourneySeason} onChange={(e) => setTourneySeason(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Season" />
                <input type="number" min={1} max={90} value={tourneyOvers} onChange={(e) => setTourneyOvers(Number(e.target.value))} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Overs" />
              </div>
              <button type="submit" className="w-full rounded-lg bg-amber-600 py-2 text-xs font-semibold text-white hover:bg-amber-500">
                Create Tournament
              </button>
            </form>

            <div className="space-y-2 rounded-xl border border-slate-800 bg-[#111827] p-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Select Tournament</div>
              {tournaments.map((tr) => (
                <button
                  key={tr.id}
                  onClick={() => setSelectedTourneyId(tr.id)}
                  className={`w-full rounded-lg border p-3 text-left transition ${
                    selectedTourneyId === tr.id
                      ? 'border-emerald-500/50 bg-emerald-500/10'
                      : 'border-slate-800 bg-slate-900/60 hover:bg-slate-800/60'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white">{tr.name}</span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-emerald-300">
                      {tr.team_count ?? 0} teams
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">
                    {tr.format} · {tr.overs_per_innings} ov · Season {tr.season}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Right 2 columns: Add Teams & Squad Players to Selected Tournament */}
          <div className="space-y-4 lg:col-span-2">
            {!tourneyDetail ? (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
                Select or create a tournament on the left to add teams and assign registered players.
              </div>
            ) : (
              <>
                <div className="rounded-xl border border-emerald-500/30 bg-[#111827] p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-400">
                        Step 2: Teams in Tournament
                      </div>
                      <h2 className="text-lg font-bold text-white">{tourneyDetail.tournament.name}</h2>
                      <p className="text-xs text-slate-400">
                        {tourneyDetail.tournament.format} · {tourneyDetail.tournament.overs_per_innings} overs/inn · Season {tourneyDetail.tournament.season}
                      </p>
                    </div>
                  </div>

                  {/* Create New Team inside Tournament */}
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const detail = await api.addTeamToTournament(selectedTourneyId, {
                        name: newTourneyTeamName,
                        short_name: newTourneyTeamShort,
                        group_name: newTourneyTeamGroup,
                      });
                      setTourneyDetail(detail);
                      setNewTourneyTeamName('');
                      setNewTourneyTeamShort('');
                      setMsg('New team created & added to tournament!');
                      refresh();
                    }}
                    className="mt-4 grid grid-cols-1 gap-2 rounded-lg border border-slate-800 bg-slate-900/60 p-3 sm:grid-cols-4"
                  >
                    <input value={newTourneyTeamName} onChange={(e) => setNewTourneyTeamName(e.target.value)} required placeholder="New Team Name" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />
                    <input value={newTourneyTeamShort} onChange={(e) => setNewTourneyTeamShort(e.target.value)} required placeholder="Code (e.g. AK)" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />
                    <input value={newTourneyTeamGroup} onChange={(e) => setNewTourneyTeamGroup(e.target.value)} placeholder="Group A" className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white" />
                    <button type="submit" className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-500">
                      <Plus className="h-3.5 w-3.5" /> Create & Add Team
                    </button>
                  </form>

                  {/* Or Link Existing Team */}
                  <div className="mt-2 flex flex-wrap gap-2">
                    <select
                      value={existingTeamToAdd}
                      onChange={(e) => setExistingTeamToAdd(e.target.value)}
                      className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                    >
                      <option value="">Or pick an already-registered team…</option>
                      {teams
                        .filter((t) => !(tourneyDetail.teams || []).some((tt: any) => tt.id === t.id))
                        .map((t) => (
                          <option key={t.id} value={t.id}>{t.name} ({t.short_name})</option>
                        ))}
                    </select>
                    <button
                      disabled={!existingTeamToAdd}
                      onClick={async () => {
                        const detail = await api.addTeamToTournament(selectedTourneyId, { team_id: existingTeamToAdd });
                        setTourneyDetail(detail);
                        setExistingTeamToAdd('');
                        setMsg('Existing team added to tournament!');
                        refresh();
                      }}
                      className="rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-1.5 text-xs font-semibold text-blue-300 hover:bg-blue-500/20 disabled:opacity-40"
                    >
                      Add Existing Team
                    </button>
                  </div>
                </div>

                {/* Tournament Points Table & NRR */}
                {standings.length > 0 && (
                  <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                    <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
                      <Trophy className="h-4 w-4 text-amber-400" /> Points Table & Net Run Rate (NRR)
                    </h3>
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs tabular-nums">
                        <thead className="border-b border-slate-800 text-slate-400">
                          <tr>
                            <th className="py-2">#</th>
                            <th className="py-2">Team</th>
                            <th className="py-2 text-right">P</th>
                            <th className="py-2 text-right">W</th>
                            <th className="py-2 text-right">L</th>
                            <th className="py-2 text-right">T</th>
                            <th className="py-2 text-right">NRR</th>
                            <th className="py-2 text-right">Pts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-800/60">
                          {standings.map((row: any, idx: number) => (
                            <tr key={row.team_id}>
                              <td className="py-2 text-slate-500">{idx + 1}</td>
                              <td className="py-2 font-medium text-white">{row.team} <span className="text-slate-500">({row.short_name})</span></td>
                              <td className="py-2 text-right text-slate-300">{row.played}</td>
                              <td className="py-2 text-right text-emerald-400">{row.won}</td>
                              <td className="py-2 text-right text-rose-400">{row.lost}</td>
                              <td className="py-2 text-right text-slate-400">{row.tied}</td>
                              <td className={`py-2 text-right font-medium ${row.nrr >= 0 ? 'text-emerald-300' : 'text-rose-300'}`}>
                                {row.nrr >= 0 ? `+${row.nrr.toFixed(3)}` : row.nrr.toFixed(3)}
                              </td>
                              <td className="py-2 text-right font-bold text-white">{row.points}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Step 3: Team Squads (Add Registered Players) */}
                <div className="space-y-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Step 3: Add Registered Players to Tournament Teams ({tourneyDetail.teams?.length || 0})
                  </div>
                  {(tourneyDetail.teams || []).length === 0 ? (
                    <div className="rounded-xl border border-slate-800 bg-[#111827] p-6 text-center text-xs text-slate-500">
                      No teams added yet. Create a team above or link an existing one!
                    </div>
                  ) : (
                    (tourneyDetail.teams || []).map((team: any) => {
                      const squadIds = new Set((team.squad || []).map((p: any) => p.id));
                      const availablePlayers = players.filter((p) => !squadIds.has(p.id));
                      return (
                        <div key={team.id} className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <span className="text-sm font-bold text-white">{team.name}</span>
                              <span className="ml-2 rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">{team.short_name}</span>
                              <span className="ml-2 rounded bg-blue-500/15 px-2 py-0.5 text-[10px] text-blue-300">{team.group_name}</span>
                            </div>
                            <button
                              onClick={async () => {
                                const detail = await api.removeTeamFromTournament(selectedTourneyId, team.id);
                                setTourneyDetail(detail);
                                refresh();
                              }}
                              className="text-[11px] text-rose-400 hover:underline"
                            >
                              Remove from tournament
                            </button>
                          </div>

                          {/* Squad chips */}
                          <div className="mt-3 flex flex-wrap gap-1.5">
                            {(team.squad || []).length === 0 ? (
                              <span className="text-[11px] text-slate-500">No players assigned yet.</span>
                            ) : (
                              (team.squad || []).map((p: any) => (
                                <span
                                  key={p.id}
                                  className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-[11px] text-emerald-300"
                                >
                                  {p.full_name} <span className="text-[10px] text-slate-400">({p.playing_role})</span>
                                  <button onClick={() => handleRemovePlayerFromTeam(team.id, p.id)} className="text-slate-400 hover:text-rose-400">
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))
                            )}
                          </div>

                          {/* Add registered player dropdown */}
                          <div className="mt-3 flex flex-wrap gap-2">
                            <select
                              value={playerPickByTeam[team.id] || ''}
                              onChange={(e) => setPlayerPickByTeam((prev) => ({ ...prev, [team.id]: e.target.value }))}
                              className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                            >
                              <option value="">Select already-registered player to add…</option>
                              {availablePlayers.map((p) => (
                                <option key={p.id} value={p.id}>{p.full_name} ({p.playing_role})</option>
                              ))}
                            </select>
                            <button
                              disabled={!playerPickByTeam[team.id]}
                              onClick={() => handleAddPlayerToTeam(team.id)}
                              className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                            >
                              <UserPlus className="h-3.5 w-3.5" /> Add Player
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* ---------------- MATCHES TAB ---------------- */}
      {tab === 'matches' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form onSubmit={createMatch} className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Plus className="h-4 w-4 text-emerald-400" /> Create Match</h3>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Match Title" />
            <input value={venue} onChange={(e) => setVenue(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Venue" />
            <select value={t1} onChange={(e) => setT1(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={t2} onChange={(e) => setT2(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
              {teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={tourneyId} onChange={(e) => setTourneyId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
              <option value="">No Tournament</option>
              {tournaments.map((tr) => <option key={tr.id} value={tr.id}>{tr.name}</option>)}
            </select>
            <input type="number" min={1} max={50} value={overs} onChange={(e) => setOvers(Number(e.target.value))} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Overs limit" />
            <div className="border-t border-slate-800 pt-2">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Match Officials</div>
              <div className="space-y-2">
                <input value={mainUmpire} onChange={(e) => setMainUmpire(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" placeholder="Main Umpire" />
                <input value={squareLegUmpire} onChange={(e) => setSquareLegUmpire(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" placeholder="Square-Leg Umpire" />
                <input value={scorerName} onChange={(e) => setScorerName(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white" placeholder="Official Scorer" />
              </div>
            </div>
            <button type="submit" className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500">Create & Start Scoring</button>
          </form>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-2">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Trophy className="h-4 w-4 text-blue-400" /> Active & Recorded Matches</h3>
            {matches.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs">
                <div>
                  <div className="font-semibold text-white">{m.title}</div>
                  <div className="text-slate-400">
                    {m.venue} · {m.overs_limit} ov ·{' '}
                    <span className={m.status === 'completed' ? 'uppercase text-amber-400' : 'uppercase text-emerald-400'}>{m.status}</span>
                    {m.result_summary && <span className="ml-2 text-emerald-300">({m.result_summary})</span>}
                  </div>
                </div>
                <button onClick={() => onNavigate('scoring')} className="rounded bg-slate-800 px-3 py-1.5 font-medium text-emerald-300 hover:bg-slate-700">Open Scorer</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ---------------- TEAMS TAB ---------------- */}
      {tab === 'teams' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const created = await api.createTeam({ name: teamName, short_name: shortName });
              setTeamName(''); setShortName(''); setMsg('Team registered!'); refresh();
              if (created?.id) setSelectedTeamId(created.id);
            }}
            className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Shield className="h-4 w-4 text-blue-400" /> Register Team</h3>
            <input value={teamName} onChange={(e) => setTeamName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Team Name" />
            <input value={shortName} onChange={(e) => setShortName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Short Code (e.g. SRH)" />
            <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500">Add Team</button>
          </form>

          <div className="space-y-4 lg:col-span-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {teams.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSelectedTeamId(t.id)}
                  className={`rounded-xl border p-4 text-left transition ${
                    selectedTeamId === t.id ? 'border-blue-500/50 bg-blue-500/10' : 'border-slate-800 bg-[#111827] hover:bg-slate-800/50'
                  }`}
                >
                  <div className="text-sm font-bold text-white">{t.name}</div>
                  <div className="text-xs text-slate-400">{t.short_name} · {t.home_venue || 'Home venue TBD'}</div>
                </button>
              ))}
            </div>

            {selectedTeamId && (
              <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
                <h3 className="mb-3 text-sm font-semibold text-white">
                  Manage Squad — {teams.find((t) => t.id === selectedTeamId)?.name}
                </h3>
                <div className="mb-3 flex flex-wrap gap-1.5">
                  {selectedTeamSquad.length === 0 ? (
                    <span className="text-xs text-slate-500">No players in this squad yet.</span>
                  ) : (
                    selectedTeamSquad.map((p) => (
                      <span key={p.id} className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs text-emerald-300">
                        {p.full_name}
                        <button onClick={() => handleRemovePlayerFromTeam(selectedTeamId, p.id)} className="text-slate-400 hover:text-rose-400">
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))
                  )}
                </div>
                <div className="flex gap-2">
                  <select
                    value={playerPickByTeam[selectedTeamId] || ''}
                    onChange={(e) => setPlayerPickByTeam((prev) => ({ ...prev, [selectedTeamId]: e.target.value }))}
                    className="flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
                  >
                    <option value="">Select registered player…</option>
                    {players
                      .filter((p) => !selectedTeamSquad.some((sp) => sp.id === p.id))
                      .map((p) => <option key={p.id} value={p.id}>{p.full_name} ({p.playing_role})</option>)}
                  </select>
                  <button
                    disabled={!playerPickByTeam[selectedTeamId]}
                    onClick={() => handleAddPlayerToTeam(selectedTeamId)}
                    className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
                  >
                    Add Player
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ---------------- PLAYERS TAB ---------------- */}
      {tab === 'players' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createPlayer({ full_name: playerName, playing_role: role });
              setPlayerName(''); setMsg('Player registered! You can now add them to any team.'); refresh();
            }}
            className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Users className="h-4 w-4 text-emerald-400" /> Register Player</h3>
            <input value={playerName} onChange={(e) => setPlayerName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Full Name" />
            <select value={role} onChange={(e) => setRole(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
              <option>Batter</option><option>Bowler</option><option>All-rounder</option><option>Wicketkeeper</option>
            </select>
            <button type="submit" className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500">Add Player</button>
          </form>
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-2">
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {players.map((p) => (
                <div key={p.id} className="flex items-center justify-between rounded-lg bg-slate-900/60 px-3 py-2 text-xs">
                  <div>
                    <div className="font-semibold text-white">{p.full_name}</div>
                    <div className="text-slate-400">{p.playing_role} · {p.country}</div>
                  </div>
                  <span className="rounded bg-slate-800 px-2 py-0.5 text-[10px] text-slate-300">#{p.jersey_number ?? '—'}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
