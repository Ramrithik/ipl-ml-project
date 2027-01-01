import React, { useState } from 'react';
import {
  Radar, RadarChart, PolarGrid, PolarAngleAxis, ResponsiveContainer, Legend, Tooltip,
} from 'recharts';
import { api } from '../services/api';

export default function PlayerComparison({ datasetGroup }: { datasetGroup: string }) {
  const [mode, setMode] = useState<'batting' | 'bowling'>('batting');
  const [p1, setP1] = useState('V Kohli');
  const [p2, setP2] = useState('RG Sharma');
  const [result, setResult] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  const runCompare = async () => {
    setLoading(true);
    try {
      const res = await api.comparePlayers(p1, p2, mode, datasetGroup);
      setResult(res);
    } finally {
      setLoading(false);
    }
  };

  const s1 = result?.player1?.summary;
  const s2 = result?.player2?.summary;

  const radarData = s1 && s2
    ? mode === 'batting'
      ? [
          { metric: 'Average', A: Math.min(100, s1.average * 1.8), B: Math.min(100, s2.average * 1.8) },
          { metric: 'Strike Rate', A: Math.min(100, s1.strike_rate / 1.8), B: Math.min(100, s2.strike_rate / 1.8) },
          { metric: 'Boundary %', A: Math.min(100, s1.boundary_pct * 4), B: Math.min(100, s2.boundary_pct * 4) },
          { metric: 'Volume', A: Math.min(100, (s1.runs / 8000) * 100), B: Math.min(100, (s2.runs / 8000) * 100) },
          { metric: 'Rotation', A: Math.max(0, 100 - s1.dot_pct), B: Math.max(0, 100 - s2.dot_pct) },
        ]
      : [
          { metric: 'Wickets', A: Math.min(100, (s1.wickets / 200) * 100), B: Math.min(100, (s2.wickets / 200) * 100) },
          { metric: 'Economy', A: Math.max(0, 100 - s1.economy * 8), B: Math.max(0, 100 - s2.economy * 8) },
          { metric: 'Dot %', A: Math.min(100, s1.dot_pct * 1.8), B: Math.min(100, s2.dot_pct * 1.8) },
          { metric: 'Strike Rate', A: Math.max(0, 100 - s1.strike_rate * 2), B: Math.max(0, 100 - s2.strike_rate * 2) },
          { metric: 'Average', A: Math.max(0, 100 - s1.average * 2), B: Math.max(0, 100 - s2.average * 2) },
        ]
    : [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Player Comparison</h1>
        <p className="text-xs text-slate-400">Side-by-side multi-metric radar & statistical comparison across {datasetGroup}.</p>
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-800 bg-[#111827] p-5">
        <div>
          <label className="text-[11px] uppercase text-slate-400">Mode</label>
          <select
            value={mode}
            onChange={(e) => {
              const m = e.target.value as 'batting' | 'bowling';
              setMode(m);
              if (m === 'bowling') { setP1('JJ Bumrah'); setP2('Rashid Khan'); }
              else { setP1('V Kohli'); setP2('RG Sharma'); }
            }}
            className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white"
          >
            <option value="batting">Batting</option>
            <option value="bowling">Bowling</option>
          </select>
        </div>
        <div>
          <label className="text-[11px] uppercase text-slate-400">Player 1</label>
          <input value={p1} onChange={(e) => setP1(e.target.value)} className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
        </div>
        <div>
          <label className="text-[11px] uppercase text-slate-400">Player 2</label>
          <input value={p2} onChange={(e) => setP2(e.target.value)} className="mt-1 block rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-xs text-white" />
        </div>
        <button onClick={runCompare} disabled={loading} className="rounded-lg bg-emerald-600 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-500">
          {loading ? 'Comparing…' : 'Compare'}
        </button>
      </div>

      {s1 && s2 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Performance Radar</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#334155" />
                  <PolarAngleAxis dataKey="metric" stroke="#94a3b8" fontSize={12} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Legend />
                  <Radar name={p1} dataKey="A" stroke="#00C853" fill="#00C853" fillOpacity={0.35} />
                  <Radar name={p2} dataKey="B" stroke="#0A84FF" fill="#0A84FF" fillOpacity={0.35} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Head-to-Head Metrics</h3>
            <table className="w-full text-left text-xs tabular-nums">
              <thead className="border-b border-slate-800 text-slate-400">
                <tr><th className="py-2">Metric</th><th className="py-2 text-right text-emerald-400">{p1}</th><th className="py-2 text-right text-blue-400">{p2}</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60">
                {(mode === 'batting'
                  ? [['Matches', 'matches'], ['Runs', 'runs'], ['Average', 'average'], ['Strike Rate', 'strike_rate'], ['Fours', 'fours'], ['Sixes', 'sixes'], ['Boundary %', 'boundary_pct'], ['Dot %', 'dot_pct']]
                  : [['Matches', 'matches'], ['Wickets', 'wickets'], ['Overs', 'overs'], ['Economy', 'economy'], ['Average', 'average'], ['Strike Rate', 'strike_rate'], ['Dot %', 'dot_pct']]
                ).map(([label, key]) => (
                  <tr key={key}>
                    <td className="py-2 text-slate-300">{label}</td>
                    <td className="py-2 text-right font-semibold text-white">{s1[key]}</td>
                    <td className="py-2 text-right font-semibold text-white">{s2[key]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
