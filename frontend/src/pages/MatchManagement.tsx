import React, { useEffect, useState } from 'react';
import { Plus, Users, Shield, Trophy } from 'lucide-react';
import { api } from '../services/api';

export default function MatchManagement({ onNavigate }: { onNavigate: (p: string) => void }) {
  const [teams, setTeams] = useState<any[]>([]);
  const [players, setPlayers] = useState<any[]>([]);
  const [matches, setMatches] = useState<any[]>([]);
  const [tab, setTab] = useState<'matches' | 'teams' | 'players'>('matches');
  const [msg, setMsg] = useState('');

  // Match form
  const [title, setTitle] = useState('New IPL Vision Clash');
  const [venue, setVenue] = useState('Wankhede Stadium, Mumbai');
  const [t1, setT1] = useState('');
  const [t2, setT2] = useState('');
  const [overs, setOvers] = useState(20);

  // Team form
  const [teamName, setTeamName] = useState('');
  const [shortName, setShortName] = useState('');

  // Player form
  const [playerName, setPlayerName] = useState('');
  const [role, setRole] = useState('Batter');

  const refresh = () => {
    Promise.all([api.teams(), api.players(), api.matches()]).then(([ts, ps, ms]) => {
      setTeams(ts || []);
      setPlayers(ps || []);
      setMatches(ms || []);
      if (ts?.length >= 2 && !t1) {
        setT1(ts[0].id);
        setT2(ts[1].id);
      }
    });
  };

  useEffect(() => {
    refresh();
  }, []);

  const createMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.createMatch({
        title,
        venue,
        team1_id: t1,
        team2_id: t2,
        overs_limit: overs,
        match_format: overs === 20 ? 'T20' : overs === 50 ? 'ODI' : 'Custom',
        toss_winner_id: t1,
        toss_decision: 'bat',
      });
      setMsg('Match created! Opening Live Scorer…');
      refresh();
      setTimeout(() => onNavigate('scoring'), 500);
    } catch (err: any) {
      setMsg(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Match, Team & Player Management</h1>
          <p className="text-xs text-slate-400">Create fixtures, register teams and players independently, and launch live scoring.</p>
        </div>
        <div className="flex gap-2">
          {(['matches', 'teams', 'players'] as const).map((k) => (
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

      {msg && <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2 text-xs text-emerald-300">{msg}</div>}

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
            <input type="number" min={1} max={50} value={overs} onChange={(e) => setOvers(Number(e.target.value))} className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
            <button type="submit" className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-500">Create & Start Scoring</button>
          </form>

          <div className="space-y-2 rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-2">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white"><Trophy className="h-4 w-4 text-blue-400" /> Active & Recorded Matches</h3>
            {matches.map((m) => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-900/60 px-4 py-3 text-xs">
                <div>
                  <div className="font-semibold text-white">{m.title}</div>
                  <div className="text-slate-400">{m.venue} · {m.overs_limit} ov · <span className="uppercase text-emerald-400">{m.status}</span></div>
                </div>
                <button onClick={() => onNavigate('scoring')} className="rounded bg-slate-800 px-3 py-1.5 font-medium text-emerald-300 hover:bg-slate-700">Open Scorer</button>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'teams' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createTeam({ name: teamName, short_name: shortName });
              setTeamName(''); setShortName(''); setMsg('Team registered!'); refresh();
            }}
            className="space-y-3 rounded-xl border border-slate-800 bg-[#111827] p-5"
          >
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white"><Shield className="h-4 w-4 text-blue-400" /> Register Team</h3>
            <input value={teamName} onChange={(e) => setTeamName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Team Name" />
            <input value={shortName} onChange={(e) => setShortName(e.target.value)} required className="w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" placeholder="Short Code (e.g. SRH)" />
            <button type="submit" className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500">Add Team</button>
          </form>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-2">
            {teams.map((t) => (
              <div key={t.id} className="rounded-xl border border-slate-800 bg-[#111827] p-4">
                <div className="text-sm font-bold text-white">{t.name}</div>
                <div className="text-xs text-slate-400">{t.short_name} · {t.home_venue || 'Home venue TBD'}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'players' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await api.createPlayer({ full_name: playerName, playing_role: role });
              setPlayerName(''); setMsg('Player registered!'); refresh();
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
