import React, { useEffect, useState } from 'react';
import { api } from '../services/api';

export default function StatisticsExplorer({
  datasetGroup,
  onOpenMatch,
}: {
  datasetGroup: string;
  onOpenMatch: (matchId: string) => void;
}) {
  const [filters, setFilters] = useState<any>({ teams: [], venues: [], seasons: [], match_types: [] });
  const [matchType, setMatchType] = useState('ALL');
  const [season, setSeason] = useState('ALL');
  const [team, setTeam] = useState('');
  const [venue, setVenue] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    api.explorerFilters().then(setFilters).catch(() => {});
  }, []);

  useEffect(() => {
    api
      .explorerMatches({ dataset_group: datasetGroup, match_type: matchType, season, team, venue, limit: '60' })
      .then((res) => {
        setRows(res.matches || []);
        setTotal(res.total || 0);
      });
  }, [datasetGroup, matchType, season, team, venue]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Statistics Explorer</h1>
        <p className="text-xs text-slate-400">Filter {total.toLocaleString()} historical IPL & International matches. Click any match for full analytics.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#111827] p-4 md:grid-cols-4">
        <select value={matchType} onChange={(e) => setMatchType(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
          <option value="ALL">All Formats</option>
          {filters.match_types?.map((mt: string) => <option key={mt} value={mt}>{mt}</option>)}
        </select>
        <select value={season} onChange={(e) => setSeason(e.target.value)} className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white">
          <option value="ALL">All Seasons</option>
          {filters.seasons?.map((s: string) => <option key={s} value={s}>{s}</option>)}
        </select>
        <input value={team} onChange={(e) => setTeam(e.target.value)} placeholder="Filter by team…" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
        <input value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="Filter by venue…" className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
      </div>

      <div className="overflow-x-auto rounded-xl border border-slate-800 bg-[#111827] p-4">
        <table className="w-full text-left text-xs tabular-nums">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2">Date</th>
              <th className="py-2">Type</th>
              <th className="py-2">Match</th>
              <th className="py-2">Venue</th>
              <th className="py-2 text-right">Scores</th>
              <th className="py-2">Winner</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/60">
            {rows.map((m) => (
              <tr
                key={m.match_id}
                onClick={() => onOpenMatch(m.match_id)}
                className="cursor-pointer hover:bg-slate-800/50"
              >
                <td className="py-2 text-slate-400">{m.match_date}</td>
                <td className="py-2">
                  <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${m.dataset_group === 'IPL' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    {m.dataset_group === 'IPL' ? 'IPL' : m.match_type}
                  </span>
                </td>
                <td className="py-2 font-medium text-white">{m.team1} vs {m.team2}</td>
                <td className="max-w-xs truncate py-2 text-slate-400">{m.venue}</td>
                <td className="py-2 text-right text-slate-200">{m.team1_score}/{m.team1_wickets} — {m.team2_score}/{m.team2_wickets}</td>
                <td className="py-2 text-emerald-400">{m.winner || 'NR'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
