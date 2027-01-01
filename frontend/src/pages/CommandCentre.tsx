import React, { useEffect, useState } from 'react';
import { Trophy, Activity, Database, ArrowRight } from 'lucide-react';
import { api } from '../services/api';
import { StatCard } from '../components/cricket/CricketVisuals';

export default function CommandCentre({
  datasetGroup,
  onNavigate,
  onOpenMatch,
}: {
  datasetGroup: string;
  onNavigate: (page: string) => void;
  onOpenMatch: (matchId: string) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [summary, setSummary] = useState<any>(null);
  const [liveMatches, setLiveMatches] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    Promise.all([
      api.commandCentre(datasetGroup).catch(() => null),
      api.datasetSummary().catch(() => null),
      api.matches().catch(() => []),
    ])
      .then(([cc, ds, lm]) => {
        setData(cc);
        setSummary(ds);
        setLiveMatches(lm || []);
      })
      .finally(() => setLoading(false));
  }, [datasetGroup]);

  if (loading) {
    return <div className="flex h-64 items-center justify-center text-slate-400">Loading IPL Vision intelligence…</div>;
  }

  const kpis = data?.kpis || {};
  const featuredLive = liveMatches[0];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0d1f17] via-[#0f172a] to-[#0b1930] p-6">
        <div className="flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
              <Database className="h-3.5 w-3.5" />
              {summary?.ready
                ? `${summary.metadata?.total_matches_ingested || 0} Matches Indexed (IPL + International)`
                : 'Dataset Indexing in Progress'}
            </div>
            <h1 className="mt-3 text-2xl font-bold text-white md:text-3xl">
              Command Centre — <span className="text-emerald-400">Beyond the Scoreboard</span>
            </h1>
            <p className="mt-1 text-sm text-slate-400">
              Unified live scoring, historical intelligence, ML win probability, and Monte Carlo simulation.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => onNavigate('scoring')}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-500"
            >
              <Activity className="h-4 w-4" /> Open Live Scorer
            </button>
            <button
              onClick={() => onNavigate('simulator')}
              className="inline-flex items-center gap-2 rounded-lg border border-blue-500/40 bg-blue-500/10 px-4 py-2 text-sm font-semibold text-blue-300 hover:bg-blue-500/20"
            >
              Simulate Chase <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* KPI Row */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatCard label="Indexed Matches" value={kpis.total_matches?.toLocaleString() || '0'} sub={`Filter: ${datasetGroup}`} accent="green" />
        <StatCard label="Avg 1st Innings" value={kpis.avg_first_innings || '—'} sub="Across selected dataset" accent="blue" />
        <StatCard label="Chase Win %" value={kpis.chase_win_pct ? `${kpis.chase_win_pct}%` : '—'} sub="Successful chases" accent="amber" />
        <StatCard label="Venues Covered" value={kpis.total_venues || '0'} sub={`${kpis.total_teams || 0} teams active`} accent="purple" />
      </div>

      {/* Featured Live Match Card */}
      {featuredLive && (
        <div className="rounded-xl border border-emerald-500/30 bg-[#111827] p-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-emerald-400">
                <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                Live Match Console
              </div>
              <h2 className="mt-1 text-lg font-bold text-white">{featuredLive.title}</h2>
              <p className="text-xs text-slate-400">{featuredLive.venue} · {featuredLive.match_format} ({featuredLive.overs_limit} overs)</p>
            </div>
            <div className="flex items-center gap-6">
              {featuredLive.scores?.map((s: any) => (
                <div key={s.innings_number} className="text-right">
                  <div className="text-xs text-slate-400">Innings {s.innings_number}</div>
                  <div className="text-2xl font-bold text-white tabular-nums">
                    {s.runs}/{s.wickets} <span className="text-sm font-normal text-slate-400">({s.overs})</span>
                  </div>
                </div>
              ))}
              <button
                onClick={() => onNavigate('live')}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold text-emerald-300 hover:bg-slate-700"
              >
                Watch Live
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Leaderboards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="h-4 w-4 text-emerald-400" /> Top Run Scorers ({datasetGroup})
            </h3>
            <button onClick={() => onNavigate('batsman')} className="text-xs text-blue-400 hover:underline">
              Batsman Studio →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2">Batter</th>
                  <th className="py-2 text-right">Mat</th>
                  <th className="py-2 text-right">Runs</th>
                  <th className="py-2 text-right">Avg</th>
                  <th className="py-2 text-right">SR</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {(data?.top_batters || []).map((b: any) => (
                  <tr key={b.batter} className="hover:bg-slate-800/40">
                    <td className="py-2 font-medium text-white">{b.batter}</td>
                    <td className="py-2 text-right text-slate-400">{b.matches}</td>
                    <td className="py-2 text-right font-semibold text-emerald-400">{b.runs.toLocaleString()}</td>
                    <td className="py-2 text-right text-slate-300">{b.average}</td>
                    <td className="py-2 text-right text-slate-300">{b.strike_rate}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Trophy className="h-4 w-4 text-blue-400" /> Top Wicket Takers ({datasetGroup})
            </h3>
            <button onClick={() => onNavigate('bowler')} className="text-xs text-blue-400 hover:underline">
              Bowler Studio →
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr>
                  <th className="py-2">Bowler</th>
                  <th className="py-2 text-right">Mat</th>
                  <th className="py-2 text-right">Wkts</th>
                  <th className="py-2 text-right">Econ</th>
                  <th className="py-2 text-right">Avg</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 tabular-nums">
                {(data?.top_bowlers || []).map((b: any) => (
                  <tr key={b.bowler} className="hover:bg-slate-800/40">
                    <td className="py-2 font-medium text-white">{b.bowler}</td>
                    <td className="py-2 text-right text-slate-400">{b.matches}</td>
                    <td className="py-2 text-right font-semibold text-blue-400">{b.wickets}</td>
                    <td className="py-2 text-right text-slate-300">{b.economy}</td>
                    <td className="py-2 text-right text-slate-300">{b.average}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Results & Standings */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5 lg:col-span-2">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Recent Historical Matches</h3>
            <button onClick={() => onNavigate('explorer')} className="text-xs text-blue-400 hover:underline">
              Explore All →
            </button>
          </div>
          <div className="space-y-2">
            {(data?.recent_matches || []).slice(0, 7).map((m: any) => (
              <div
                key={m.match_id}
                onClick={() => onOpenMatch(m.match_id)}
                className="flex cursor-pointer flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800/80 bg-slate-900/60 px-3 py-2.5 text-xs transition hover:border-blue-500/40 hover:bg-slate-800/60"
              >
                <div>
                  <span className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold ${m.dataset_group === 'IPL' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-blue-500/20 text-blue-300'}`}>
                    {m.dataset_group === 'IPL' ? 'IPL' : m.match_type}
                  </span>
                  <span className="font-semibold text-white">{m.team1}</span>
                  <span className="mx-1.5 text-slate-500">vs</span>
                  <span className="font-semibold text-white">{m.team2}</span>
                  <span className="ml-2 text-slate-500">{m.match_date}</span>
                </div>
                <div className="tabular-nums text-slate-300">
                  {m.team1_score}/{m.team1_wickets} — {m.team2_score}/{m.team2_wickets}
                  {m.winner && <span className="ml-2 text-emerald-400">({m.winner})</span>}
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Team Win Leaderboard</h3>
          <div className="space-y-2 text-xs">
            {(data?.standings || []).slice(0, 9).map((t: any, i: number) => (
              <div key={t.team} className="flex items-center justify-between rounded-lg bg-slate-900/50 px-3 py-2">
                <div className="flex items-center gap-2 truncate">
                  <span className="w-4 text-slate-500">{i + 1}</span>
                  <span className="truncate font-medium text-slate-200">{t.team}</span>
                </div>
                <div className="flex items-center gap-3 tabular-nums">
                  <span className="text-slate-400">{t.won}/{t.played}</span>
                  <span className="w-11 text-right font-semibold text-emerald-400">{t.win_pct}%</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
