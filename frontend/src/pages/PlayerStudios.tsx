import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
} from 'recharts';
import { api } from '../services/api';
import { StatCard } from '../components/cricket/CricketVisuals';

export default function PlayerStudios({
  mode,
  datasetGroup,
}: {
  mode: 'batsman' | 'bowler';
  datasetGroup: string;
}) {
  const defaultPlayer = mode === 'batsman' ? 'V Kohli' : 'JJ Bumrah';
  const [query, setQuery] = useState(defaultPlayer);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [selected, setSelected] = useState(defaultPlayer);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setQuery(defaultPlayer);
    setSelected(defaultPlayer);
  }, [mode, defaultPlayer]);

  useEffect(() => {
    setLoading(true);
    const fn = mode === 'batsman' ? api.batsmanStudio : api.bowlerStudio;
    fn(selected, datasetGroup)
      .then(setData)
      .finally(() => setLoading(false));
  }, [selected, mode, datasetGroup]);

  useEffect(() => {
    if (!query || query.length < 2) return;
    const t = setTimeout(() => {
      api.searchPlayers(query, mode === 'batsman' ? 'batter' : 'bowler').then(setSuggestions).catch(() => {});
    }, 200);
    return () => clearTimeout(t);
  }, [query, mode]);

  const s = data?.summary || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white">
            {mode === 'batsman' ? 'Batsman Studio' : 'Bowler Studio'}
          </h1>
          <p className="text-xs text-slate-400">
            Phase-wise breakdown, career trend, matchups & visual shot/line-length analysis ({datasetGroup}).
          </p>
        </div>

        <div className="relative w-72">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-900 py-2 pl-9 pr-3 text-xs text-white focus:border-emerald-500 focus:outline-none"
            placeholder={`Search ${mode}…`}
          />
          {suggestions.length > 0 && query !== selected && (
            <div className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-slate-700 bg-slate-900 shadow-xl">
              {suggestions.map((sg) => (
                <button
                  key={sg.name}
                  onClick={() => { setSelected(sg.name); setQuery(sg.name); setSuggestions([]); }}
                  className="flex w-full justify-between px-3 py-2 text-left text-xs text-slate-200 hover:bg-slate-800"
                >
                  <span>{sg.name}</span>
                  <span className="text-slate-500">{sg.metric}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-slate-400">Analyzing {selected}…</div>
      ) : !data?.found ? (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-8 text-center text-sm text-slate-400">
          No {mode} data found for "{selected}" in {datasetGroup}. Try searching another player name (e.g. Cricsheet format like "V Kohli", "RG Sharma", "JJ Bumrah", "Rashid Khan").
        </div>
      ) : (
        <>
          {mode === 'batsman' ? (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Runs" value={s.runs?.toLocaleString()} sub={`${s.matches} matches · HS ${s.high_score}`} accent="green" />
              <StatCard label="Strike Rate" value={s.strike_rate} sub={`${s.balls?.toLocaleString()} balls faced`} accent="blue" />
              <StatCard label="Average" value={s.average} sub={`${s.fifties}×50 · ${s.hundreds}×100`} accent="amber" />
              <StatCard label="Boundary %" value={`${s.boundary_pct}%`} sub={`${s.fours} fours · ${s.sixes} sixes`} accent="purple" />
              <StatCard label="Dot %" value={`${s.dot_pct}%`} sub={`${s.dots} dot balls`} accent="rose" />
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Wickets" value={s.wickets} sub={`${s.matches} matches · ${s.overs} ov`} accent="blue" />
              <StatCard label="Economy" value={s.economy} sub={`${s.runs_conceded?.toLocaleString()} runs conceded`} accent="green" />
              <StatCard label="Average" value={s.average} sub={`SR ${s.strike_rate}`} accent="amber" />
              <StatCard label="Dot %" value={`${s.dot_pct}%`} sub={`${s.dots} dots`} accent="purple" />
              <StatCard label="Extras" value={(s.wides || 0) + (s.noballs || 0)} sub={`${s.wides} wd · ${s.noballs} nb`} accent="rose" />
            </div>
          )}

          {/* Real Data Phase Table + Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Phase Breakdown (Real Data)</h3>
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2">Phase</th>
                    <th className="py-2 text-right">Runs</th>
                    <th className="py-2 text-right">Balls</th>
                    {mode === 'bowler' && <th className="py-2 text-right">Wkts</th>}
                    <th className="py-2 text-right">{mode === 'batsman' ? 'SR' : 'Econ'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data.phases || []).map((p: any) => (
                    <tr key={p.phase}>
                      <td className="py-3 font-medium text-white">{p.phase}</td>
                      <td className="py-3 text-right text-slate-200">{p.runs?.toLocaleString()}</td>
                      <td className="py-3 text-right text-slate-400">{p.balls?.toLocaleString()}</td>
                      {mode === 'bowler' && <td className="py-3 text-right font-semibold text-blue-400">{p.wickets}</td>}
                      <td className="py-3 text-right font-semibold text-emerald-400">{p.strike_rate ?? p.economy}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">
                Phase Performance ({mode === 'batsman' ? 'Strike Rate' : 'Economy'})
              </h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.phases || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="phase" stroke="#94a3b8" fontSize={12} />
                    <YAxis stroke="#94a3b8" fontSize={12} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Bar dataKey={mode === 'batsman' ? 'strike_rate' : 'economy'} fill={mode === 'batsman' ? '#00C853' : '#0A84FF'} radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">
                Yearly Trend ({mode === 'batsman' ? 'Runs' : 'Wickets'})
              </h3>
              <div className="h-60">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.yearly_trend || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="year" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Line type="monotone" dataKey={mode === 'batsman' ? 'runs' : 'wickets'} stroke="#0A84FF" strokeWidth={2.5} dot={{ r: 3 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Matchups Table */}
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">
              {mode === 'batsman' ? 'Batter vs Bowlers Matchups (min 12 balls)' : 'Bowler vs Batters Matchups (min 12 balls)'}
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-2">{mode === 'batsman' ? 'Bowler' : 'Batter'}</th>
                    <th className="py-2 text-right">Runs</th>
                    <th className="py-2 text-right">Balls</th>
                    <th className="py-2 text-right">{mode === 'batsman' ? 'SR' : 'Econ'}</th>
                    <th className="py-2 text-right">{mode === 'batsman' ? 'Dismissals' : 'Wickets'}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(mode === 'batsman' ? data.vs_bowlers : data.vs_batters)?.map((r: any) => (
                    <tr key={r.bowler || r.batter} className="hover:bg-slate-800/40">
                      <td className="py-2 font-medium text-white">{r.bowler || r.batter}</td>
                      <td className="py-2 text-right text-slate-200">{r.runs}</td>
                      <td className="py-2 text-right text-slate-400">{r.balls}</td>
                      <td className="py-2 text-right text-emerald-400">{r.strike_rate ?? r.economy}</td>
                      <td className="py-2 text-right font-semibold text-rose-400">{r.dismissals ?? r.wickets}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
