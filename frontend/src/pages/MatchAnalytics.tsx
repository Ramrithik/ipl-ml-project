import React, { useEffect, useState } from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Legend,
} from 'recharts';
import { api } from '../services/api';
import { StatCard } from '../components/cricket/CricketVisuals';

export default function MatchAnalytics({ initialMatchId }: { initialMatchId?: string }) {
  const [recent, setRecent] = useState<any[]>([]);
  const [matchId, setMatchId] = useState(initialMatchId || '');
  const [data, setData] = useState<any>(null);
  const [chasing, setChasing] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.explorerMatches({ limit: '25' }).then((res) => {
      const list = res.matches || [];
      setRecent(list);
      const id = initialMatchId || (list[0]?.match_id ?? '');
      setMatchId(id);
    });
  }, [initialMatchId]);

  useEffect(() => {
    if (!matchId) return;
    setLoading(true);
    api.matchBreakdown(matchId)
      .then((res) => {
        setData(res);
        if (res?.match) {
          api.chasingIntel({
            team: res.match.team2,
            opponent: res.match.team1,
            venue: res.match.venue,
            target: res.match.target_score || 175,
          }).then(setChasing).catch(() => {});
        }
      })
      .finally(() => setLoading(false));
  }, [matchId]);

  const m = data?.match;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">Match Analytics & Chasing Intelligence</h1>
          <p className="text-xs text-slate-400">Worm graph, Manhattan chart, historical chasing records & full scorecards.</p>
        </div>
        <select
          value={matchId}
          onChange={(e) => setMatchId(e.target.value)}
          className="max-w-md rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
        >
          {recent.map((r) => (
            <option key={r.match_id} value={r.match_id}>
              [{r.dataset_group === 'IPL' ? 'IPL' : r.match_type}] {r.team1} vs {r.team2} ({r.match_date})
            </option>
          ))}
        </select>
      </div>

      {loading || !m ? (
        <div className="py-12 text-center text-slate-400">Loading match breakdown…</div>
      ) : (
        <>
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="text-xs text-emerald-400">{m.event_name || m.match_type} · {m.match_date}</div>
                <h2 className="text-xl font-bold text-white">{m.team1} vs {m.team2}</h2>
                <div className="text-xs text-slate-400">{m.venue} · Winner: <span className="font-semibold text-emerald-400">{m.winner || 'No Result'}</span></div>
              </div>
              <div className="flex gap-6 tabular-nums">
                {data.innings?.map((inn: any) => (
                  <div key={inn.innings_number} className="text-right">
                    <div className="text-xs text-slate-400">{inn.batting_team}</div>
                    <div className="text-2xl font-bold text-white">{inn.total_runs}/{inn.total_wickets}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Worm & Manhattan Charts */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Worm Graph (Cumulative Runs)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={data.over_chart || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="over" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Line name="Innings 1" type="monotone" dataKey="inn1_cum" stroke="#00C853" strokeWidth={2.5} dot={false} />
                    <Line name="Innings 2" type="monotone" dataKey="inn2_cum" stroke="#0A84FF" strokeWidth={2.5} dot={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Manhattan Chart (Runs Per Over)</h3>
              <div className="h-64">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={data.over_chart || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                    <XAxis dataKey="over" stroke="#94a3b8" fontSize={11} />
                    <YAxis stroke="#94a3b8" fontSize={11} />
                    <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                    <Legend wrapperStyle={{ fontSize: 12 }} />
                    <Bar name="Innings 1" dataKey="inn1_runs" fill="#00C853" radius={[3, 3, 0, 0]} />
                    <Bar name="Innings 2" dataKey="inn2_runs" fill="#0A84FF" radius={[3, 3, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Chasing Intelligence */}
          {chasing?.ready && (
            <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
              <StatCard
                label="Venue Avg 1st Inn"
                value={chasing.venue_records?.avg_first_innings || '—'}
                sub={`n=${chasing.venue_records?.matches || 0} matches`}
                accent="blue"
              />
              <StatCard
                label="Highest Venue Chase"
                value={chasing.venue_records?.highest_chase || '—'}
                sub={`${chasing.venue_records?.chase_wins || 0} chase wins`}
                accent="green"
              />
              <StatCard
                label={`Similar Targets (${chasing.similar_target_range?.range})`}
                value={chasing.similar_target_range?.chase_win_pct != null ? `${chasing.similar_target_range.chase_win_pct}%` : '—'}
                sub={`n=${chasing.similar_target_range?.sample_size || 0} historical chases`}
                accent="amber"
              />
              <StatCard
                label="Head-to-Head"
                value={`${chasing.head_to_head?.team_wins || 0} - ${chasing.head_to_head?.opponent_wins || 0}`}
                sub={`n=${chasing.head_to_head?.matches || 0} meetings`}
                accent="purple"
              />
            </div>
          )}

          {/* Top performers */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Batting Scorecard</h3>
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-1.5">Batter</th><th className="py-1.5">Team</th>
                    <th className="py-1.5 text-right">R</th><th className="py-1.5 text-right">B</th>
                    <th className="py-1.5 text-right">4s/6s</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data.batting || []).slice(0, 14).map((b: any, i: number) => (
                    <tr key={i}>
                      <td className="py-1.5 font-medium text-white">{b.batter}</td>
                      <td className="py-1.5 text-slate-400">{b.batting_team}</td>
                      <td className="py-1.5 text-right font-semibold text-emerald-400">{b.runs}</td>
                      <td className="py-1.5 text-right text-slate-300">{b.balls}</td>
                      <td className="py-1.5 text-right text-slate-400">{b.fours}/{b.sixes}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
              <h3 className="mb-3 text-sm font-semibold text-white">Bowling Scorecard</h3>
              <table className="w-full text-left text-xs tabular-nums">
                <thead className="border-b border-slate-800 text-slate-400">
                  <tr>
                    <th className="py-1.5">Bowler</th><th className="py-1.5">Team</th>
                    <th className="py-1.5 text-right">O</th><th className="py-1.5 text-right">R</th>
                    <th className="py-1.5 text-right">W</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60">
                  {(data.bowling || []).slice(0, 14).map((b: any, i: number) => (
                    <tr key={i}>
                      <td className="py-1.5 font-medium text-white">{b.bowler}</td>
                      <td className="py-1.5 text-slate-400">{b.bowling_team}</td>
                      <td className="py-1.5 text-right text-slate-300">{Math.floor(b.legal_balls / 6)}.{b.legal_balls % 6}</td>
                      <td className="py-1.5 text-right text-slate-300">{b.runs_conceded}</td>
                      <td className="py-1.5 text-right font-semibold text-blue-400">{b.wickets}</td>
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
