import React, { useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { api } from '../services/api';
import { StatCard } from '../components/cricket/CricketVisuals';

export default function PlayingXILab() {
  const [teams, setTeams] = useState<string[]>([]);
  const [venues, setVenues] = useState<string[]>([]);
  const [t1, setT1] = useState('Chennai Super Kings');
  const [t2, setT2] = useState('Mumbai Indians');
  const [venue, setVenue] = useState('');
  const [s1, setS1] = useState<string[]>([]);
  const [s2, setS2] = useState<string[]>([]);
  const [xi1, setXi1] = useState<string[]>([]);
  const [xi2, setXi2] = useState<string[]>([]);
  const [q1, setQ1] = useState('');
  const [q2, setQ2] = useState('');
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api.mlTeams().then((res) => {
      const ts = res.teams || [];
      const vs = res.venues || [];
      setTeams(ts);
      setVenues(vs);
      if (vs.length) setVenue(vs[0]);
      if (ts.length >= 2) {
        if (!ts.includes(t1)) setT1(ts[0]);
        if (!ts.includes(t2)) setT2(ts[1]);
      }
    });
  }, []);

  useEffect(() => {
    if (t1) api.mlSquad(t1).then((r) => { setS1(r.players || []); setXi1((r.players || []).slice(0, 11)); });
  }, [t1]);

  useEffect(() => {
    if (t2) api.mlSquad(t2).then((r) => { setS2(r.players || []); setXi2((r.players || []).slice(0, 11)); });
  }, [t2]);

  const toggle = (list: string[], setList: (v: string[]) => void, p: string) => {
    if (list.includes(p)) setList(list.filter((x) => x !== p));
    else if (list.length < 11) setList([...list, p]);
  };

  const evaluate = async () => {
    setBusy(true);
    try {
      const res = await api.xiCompare({ team1: t1, team2: t2, venue, team1_xi: xi1, team2_xi: xi2 });
      setResult(res.prediction);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Playing XI Lab</h1>
          <p className="text-xs text-slate-400">Configure Playing XIs and evaluate team balance & win probability using your trained ML ensemble.</p>
        </div>
        <button onClick={evaluate} disabled={busy} className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
          {busy ? 'Evaluating…' : 'Evaluate XI Strength'}
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <select value={t1} onChange={(e) => setT1(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
          {teams.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={t2} onChange={(e) => setT2(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
          {teams.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={venue} onChange={(e) => setVenue(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
          {venues.map((v) => <option key={v}>{v}</option>)}
        </select>
      </div>

      {result && (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-500/30 bg-[#111827] p-5">
            <div className="mb-2 flex justify-between text-sm font-bold">
              <span className="text-emerald-400">{result.team1}: {result.team1_win_prob}%</span>
              <span className="text-xs font-normal text-slate-400">{result.model_used}</span>
              <span className="text-blue-400">{result.team2}: {result.team2_win_prob}%</span>
            </div>
            <div className="flex h-3 overflow-hidden rounded-full bg-slate-800">
              <div className="bg-emerald-500" style={{ width: `${result.team1_win_prob}%` }} />
              <div className="bg-blue-500" style={{ width: `${result.team2_win_prob}%` }} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label={`${t1} Bat Depth`} value={result.team1_strength?.batting_depth_score} sub={`Avg ${result.team1_strength?.bat_avg} · SR ${result.team1_strength?.bat_sr}`} accent="green" />
            <StatCard label={`${t1} Bowl Strength`} value={result.team1_strength?.bowling_strength_score} sub={`Econ ${result.team1_strength?.bowl_econ}`} accent="green" />
            <StatCard label={`${t2} Bat Depth`} value={result.team2_strength?.batting_depth_score} sub={`Avg ${result.team2_strength?.bat_avg} · SR ${result.team2_strength?.bat_sr}`} accent="blue" />
            <StatCard label={`${t2} Bowl Strength`} value={result.team2_strength?.bowling_strength_score} sub={`Econ ${result.team2_strength?.bowl_econ}`} accent="blue" />
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {[[t1, s1, xi1, setXi1, q1, setQ1, 'emerald'], [t2, s2, xi2, setXi2, q2, setQ2, 'blue']].map(([team, squad, xi, setXi, q, setQ, col]: any) => {
          const filtered = (squad || []).filter((p: string) =>
            p.toLowerCase().includes((q || '').trim().toLowerCase())
          );
          return (
            <div key={team} className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <div className="mb-2 flex items-center justify-between text-sm font-semibold text-white">
                <span>{team} Squad</span>
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-400">Selected: {xi.length}/11</span>
                  {xi.length > 0 && (
                    <button
                      onClick={() => setXi([])}
                      className="text-[11px] font-medium text-rose-400 hover:underline"
                    >
                      Clear
                    </button>
                  )}
                </div>
              </div>
              <div className="relative mb-3">
                <Search className="pointer-events-none absolute left-3 top-2 h-3.5 w-3.5 text-slate-500" />
                <input
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder={`Search ${team} players…`}
                  className="w-full rounded-lg border border-slate-700 bg-slate-900 py-1.5 pl-8 pr-8 text-xs text-white focus:border-emerald-500 focus:outline-none"
                />
                {q && (
                  <button
                    onClick={() => setQ('')}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              <div className="flex max-h-64 flex-wrap gap-1.5 overflow-y-auto">
                {filtered.length === 0 ? (
                  <span className="text-xs text-slate-500">No players match "{q}".</span>
                ) : (
                  filtered.map((p: string) => {
                    const active = xi.includes(p);
                    return (
                      <button
                        key={p}
                        onClick={() => toggle(xi, setXi, p)}
                        className={`rounded-full border px-2.5 py-1 text-[11px] transition ${
                          active
                            ? col === 'emerald'
                              ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                              : 'border-blue-500 bg-blue-500/20 text-blue-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400 hover:bg-slate-800'
                        }`}
                      >
                        {p}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
