import React, { useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
import { api } from '../services/api';
import { StatCard } from '../components/cricket/CricketVisuals';

export default function MatchSimulator() {
  const [inningsType, setInningsType] = useState<'chase' | 'first'>('chase');
  const [currentScore, setCurrentScore] = useState(92);
  const [wicketsLost, setWicketsLost] = useState(3);
  const [oversCompleted, setOversCompleted] = useState(10.0);
  const [targetScore, setTargetScore] = useState(185);
  const [sims, setSims] = useState(1500);
  const [res, setRes] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setBusy(true);
    try {
      const out = await api.simulate({
        innings_type: inningsType,
        current_score: currentScore,
        wickets_lost: wicketsLost,
        overs_completed: oversCompleted,
        overs_limit: 20,
        target_score: targetScore,
        num_simulations: sims,
      });
      setRes(out);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-white">Monte Carlo Match Simulator</h1>
        <p className="text-xs text-slate-400">Simulate thousands of ball-by-ball endings to estimate outcome distributions and win probability.</p>
      </div>

      <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-800 bg-[#111827] p-5 md:grid-cols-6">
        <div>
          <label className="text-[10px] uppercase text-slate-400">Scenario</label>
          <select value={inningsType} onChange={(e) => setInningsType(e.target.value as any)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white">
            <option value="chase">2nd Inn Chase</option>
            <option value="first">1st Inn Total</option>
          </select>
        </div>
        <div>
          <label className="text-[10px] uppercase text-slate-400">Score</label>
          <input type="number" value={currentScore} onChange={(e) => setCurrentScore(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white" />
        </div>
        <div>
          <label className="text-[10px] uppercase text-slate-400">Wickets</label>
          <input type="number" min={0} max={9} value={wicketsLost} onChange={(e) => setWicketsLost(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white" />
        </div>
        <div>
          <label className="text-[10px] uppercase text-slate-400">Overs Done</label>
          <input type="number" step="0.1" min={0} max={19.5} value={oversCompleted} onChange={(e) => setOversCompleted(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white" />
        </div>
        <div>
          <label className="text-[10px] uppercase text-slate-400">Target</label>
          <input type="number" disabled={inningsType === 'first'} value={targetScore} onChange={(e) => setTargetScore(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-xs text-white disabled:opacity-40" />
        </div>
        <div className="flex items-end">
          <button onClick={run} disabled={busy} className="w-full rounded-lg bg-blue-600 py-2 text-xs font-semibold text-white hover:bg-blue-500">
            {busy ? 'Simulating…' : `Run ${sims}`}
          </button>
        </div>
      </div>

      {res && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {res.win_probability != null ? (
              <StatCard label="Win Probability" value={`${res.win_probability}%`} sub={`Tie ${res.tie_probability}% · Loss ${res.loss_probability}%`} accent="green" />
            ) : (
              <StatCard label="Projected Mean" value={res.mean_score} sub={`Median ${res.median_score}`} accent="green" />
            )}
            <StatCard label="Mean Final Score" value={res.mean_score} sub={`±${res.std_dev} std dev`} accent="blue" />
            <StatCard label="10th – 90th Pct" value={`${res.p10_score} – ${res.p90_score}`} sub={`IQR ${res.p25_score}–${res.p75_score}`} accent="amber" />
            <StatCard label="Avg Wickets Lost" value={res.avg_wickets_lost} sub={`${res.balls_remaining} balls left`} accent="rose" />
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Simulated Final Score Distribution ({res.num_simulations} runs)</h3>
            <div className="h-72">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={res.distribution || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                  <XAxis dataKey="range" stroke="#94a3b8" fontSize={11} />
                  <YAxis stroke="#94a3b8" fontSize={11} />
                  <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                  <Bar dataKey="count" fill="#0A84FF" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
