import React, { useEffect, useState, useCallback } from 'react';
import { Undo2, Award, ShieldAlert, PlayCircle, RefreshCw, Activity, ArrowLeftRight, Download } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts';
import { api } from '../services/api';
import { BallBadge, StatCard } from '../components/cricket/CricketVisuals';

const WICKET_TYPES = [
  'bowled', 'caught', 'caught and bowled', 'lbw', 'run out', 'stumped', 'hit wicket', 'retired hurt', 'retired out',
];

export default function LiveMatchAndScoring({ mode }: { mode: 'live' | 'scoring' }) {
  const [matches, setMatches] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [state, setState] = useState<any>(null);
  const [winProb, setWinProb] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // Scorer form inputs
  const [batter, setBatter] = useState('');
  const [nonStriker, setNonStriker] = useState('');
  const [bowler, setBowler] = useState('');
  const [extrasType, setExtrasType] = useState<string>('');
  const [extraRuns, setExtraRuns] = useState<number>(1);
  const [wicketType, setWicketType] = useState<string>('');
  const [fielder, setFielder] = useState('');
  const [msg, setMsg] = useState('');
  const [battingPlayers, setBattingPlayers] = useState<string[]>([]);
  const [bowlingPlayers, setBowlingPlayers] = useState<string[]>([]);

  const loadSquadsForInnings = useCallback(async (s: any, activeInn: any) => {
    if (!s || !activeInn) return;
    try {
      const [batRes, bowlRes] = await Promise.all([
        api.teamSquad(activeInn.batting_team_id).catch(() => ({ players: [] })),
        api.teamSquad(activeInn.bowling_team_id).catch(() => ({ players: [] })),
      ]);
      const batIsT1 = activeInn.batting_team_id === s.match.team1?.id;
      const batXi: string[] = batIsT1 ? (s.playing_xi?.team1 || []) : (s.playing_xi?.team2 || []);
      const bowlXi: string[] = batIsT1 ? (s.playing_xi?.team2 || []) : (s.playing_xi?.team1 || []);

      const batList = Array.from(new Set([...(batRes.players || []).map((p: any) => p.full_name), ...batXi]));
      const bowlList = Array.from(new Set([...(bowlRes.players || []).map((p: any) => p.full_name), ...bowlXi]));
      setBattingPlayers(batList);
      setBowlingPlayers(bowlList);
    } catch {
      setBattingPlayers([]);
      setBowlingPlayers([]);
    }
  }, []);

  const loadState = useCallback(async (id: string) => {
    if (!id) return;
    const s = await api.matchState(id);
    setState(s);
    const activeInn = s.innings?.[s.innings.length - 1];
    if (activeInn) {
      loadSquadsForInnings(s, activeInn);
      if ((activeInn.timeline || []).length > 0) {
        setBatter(activeInn.next_striker ?? '');
        setNonStriker(activeInn.next_non_striker ?? '');
      } else {
        setBatter('');
        setNonStriker('');
      }
      const justFinishedOver = (activeInn.legal_balls || 0) > 0 && (activeInn.legal_balls || 0) % 6 === 0;
      setBowler(justFinishedOver ? '' : (activeInn.last_bowler || ''));

      // Live ML win probability
      api.predictWin({
        team1: s.match.team1.name,
        team2: s.match.team2.name,
        venue: s.match.venue,
        toss_decision: s.match.toss_decision || 'bat',
        target_score: activeInn.target_runs || undefined,
        current_score: activeInn.total_runs,
        current_wickets: activeInn.total_wickets,
        overs_completed: activeInn.legal_balls / 6,
        overs_limit: s.match.overs_limit,
      }).then(setWinProb).catch(() => {});
    }
  }, [loadSquadsForInnings]);

  useEffect(() => {
    api.matches().then((list) => {
      setMatches(list || []);
      if (list && list.length > 0) {
        setSelectedId(list[0].id);
        loadState(list[0].id);
      }
    }).finally(() => setLoading(false));
  }, [loadState]);

  // WebSocket live updates
  useEffect(() => {
    if (!selectedId) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    const ws = new WebSocket(`${proto}://${window.location.host}/ws/matches/${selectedId}`);
    ws.onmessage = (ev) => {
      try {
        const data = JSON.parse(ev.data);
        if (data.state) setState(data.state);
      } catch {
        // ignore
      }
    };
    return () => ws.close();
  }, [selectedId]);

  const activeInn = state?.innings?.[state.innings.length - 1];

  // Exclude already-out batters from Striker / Non-Striker dropdown selection
  const dismissedBatters = new Set<string>(
    (activeInn?.batting_card || []).filter((b: any) => b.is_out).map((b: any) => b.player)
  );
  const availableBatters = battingPlayers.filter((p) => !dismissedBatters.has(p));

  // Enforce no successive overs: drop previous over's bowler when a new over begins
  const isNewOverStart = (activeInn?.legal_balls || 0) > 0 && (activeInn?.legal_balls || 0) % 6 === 0;
  const previousOverBowler = isNewOverStart ? (activeInn?.last_bowler || '') : '';
  const availableBowlers = bowlingPlayers.filter((p) => p !== previousOverBowler);

  const handleRecord = async (batterRuns: number) => {
    if (!selectedId || !batter || !nonStriker || !bowler) {
      setMsg('Please set striker, non-striker, and bowler names.');
      return;
    }
    setBusy(true);
    setMsg('');
    try {
      const payload: any = {
        batter,
        non_striker: nonStriker,
        bowler,
        batter_runs: extrasType === 'wide' ? 0 : batterRuns,
        extra_runs: extrasType ? Math.max(extraRuns, extrasType === 'wide' || extrasType === 'noball' ? 1 : batterRuns || 1) : 0,
        extras_type: extrasType || null,
        wicket_type: wicketType || null,
        dismissed_player: wicketType ? batter : null,
        fielder: fielder || null,
      };
      const updated = await api.recordDelivery(selectedId, payload);
      setState(updated);
      const inn = updated.innings?.[updated.innings.length - 1];
      setBatter(inn?.next_striker ?? '');
      setNonStriker(inn?.next_non_striker ?? '');
      const overJustEnded = (inn?.legal_balls || 0) > 0 && (inn?.legal_balls || 0) % 6 === 0;
      if (overJustEnded) {
        setBowler('');
      }
      setExtrasType('');
      setWicketType('');
      setFielder('');
      setMsg(
        payload.wicket_type
          ? `WICKET! ${payload.dismissed_player || batter} is out — select next batter.`
          : overJustEnded
          ? `Over complete! Select a new bowler (${bowler} cannot bowl successive overs).`
          : `Recorded ${batterRuns}${payload.extras_type ? ` + ${payload.extras_type}` : ''}`
      );
    } catch (e: any) {
      setMsg(`Error: ${e.message}`);
    } finally {
      setBusy(false);
    }
  };

  const handleUndo = async () => {
    const timeline = activeInn?.timeline || [];
    const last = timeline[timeline.length - 1];
    if (!last?.delivery_id) return;
    setBusy(true);
    try {
      const updated = await api.undoDelivery(selectedId, last.delivery_id);
      setState(updated);
      const inn = updated.innings?.[updated.innings.length - 1];
      if ((inn?.timeline || []).length > 0) {
        setBatter(inn?.next_striker ?? '');
        setNonStriker(inn?.next_non_striker ?? '');
      }
      const undoOverStart = (inn?.legal_balls || 0) > 0 && (inn?.legal_balls || 0) % 6 === 0;
      setBowler(undoOverStart ? '' : (inn?.last_bowler || ''));
      setMsg('Last delivery undone & logged in audit trail.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <div className="py-12 text-center text-slate-400">Loading live match engine…</div>;
  if (!state) return <div className="py-12 text-center text-slate-400">No matches found. Create one in Match Management.</div>;

  return (
    <div className="space-y-6">
      {/* Match Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white">
            {mode === 'scoring' ? 'Live Ball-by-Ball Scoring Console' : 'Live Match Centre'}
          </h1>
          <p className="text-xs text-slate-400">Event-sourced cricket engine with automatic scorecards, audit trail & WebSocket sync.</p>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={selectedId}
            onChange={(e) => { setSelectedId(e.target.value); loadState(e.target.value); }}
            className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
          >
            {matches.map((m) => (
              <option key={m.id} value={m.id}>{m.title}</option>
            ))}
          </select>
          <button
            onClick={() => loadState(selectedId)}
            className="rounded-lg border border-slate-700 bg-slate-900 p-1.5 text-slate-300 hover:bg-slate-800"
            title="Refresh"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Live Scoreboard Header */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0e1b2a] via-[#111827] to-[#0f2419] p-6">
        <div className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase text-emerald-400">
              <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
              {state.match.status} · Innings {activeInn?.innings_number || 1}
            </div>
            <div className="mt-1 text-lg font-bold text-white">{activeInn?.batting_team} vs {activeInn?.bowling_team}</div>
            <div className="text-xs text-slate-400">{state.match.venue}</div>
            {state.match.status === 'completed' && state.match.result_summary ? (
              <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-emerald-500/40 bg-emerald-500/20 px-3 py-0.5 text-xs font-bold text-emerald-300">
                MATCH COMPLETED — {state.match.result_summary}
              </div>
            ) : activeInn?.target_runs ? (
              <div className="mt-1.5 inline-flex items-center gap-2 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300 tabular-nums">
                Target: {activeInn.target_runs} · Need {activeInn.runs_required} off {activeInn.balls_remaining} balls
              </div>
            ) : null}
          </div>
          <div className="flex items-baseline gap-3 tabular-nums">
            <span className="text-5xl font-extrabold text-white">
              {activeInn?.total_runs ?? 0}/{activeInn?.total_wickets ?? 0}
            </span>
            <span className="text-xl text-slate-400">({activeInn?.overs ?? '0.0'} / {state.match.overs_limit})</span>
          </div>
          <div className="grid grid-cols-3 gap-4 text-center tabular-nums">
            <div>
              <div className="text-[10px] uppercase text-slate-400">CRR</div>
              <div className="text-lg font-bold text-emerald-400">{activeInn?.current_run_rate ?? 0}</div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">{activeInn?.target_runs ? 'RRR' : 'Proj'}</div>
              <div className="text-lg font-bold text-blue-400">
                {activeInn?.target_runs ? activeInn.required_run_rate : activeInn?.projected_score ?? 0}
              </div>
            </div>
            <div>
              <div className="text-[10px] uppercase text-slate-400">Extras</div>
              <div className="text-lg font-bold text-amber-400">{activeInn?.extras_total ?? 0}</div>
            </div>
          </div>
        </div>

        {/* Win Probability Strip */}
        {winProb && (
          <div className="mt-5">
            <div className="mb-1 flex justify-between text-xs font-medium">
              <span className="text-emerald-400">{winProb.team1}: {winProb.team1_win_prob}%</span>
              <span className="text-[10px] text-slate-500">{winProb.model_used}</span>
              <span className="text-blue-400">{winProb.team2}: {winProb.team2_win_prob}%</span>
            </div>
            <div className="flex h-2.5 overflow-hidden rounded-full bg-slate-800">
              <div className="bg-emerald-500 transition-all" style={{ width: `${winProb.team1_win_prob}%` }} />
              <div className="bg-blue-500 transition-all" style={{ width: `${winProb.team2_win_prob}%` }} />
            </div>
          </div>
        )}

        {/* Recent Balls Timeline */}
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium text-slate-400">Recent:</span>
          {(activeInn?.timeline || []).slice(-12).map((b: any, i: number) => (
            <BallBadge key={i} symbol={b.symbol} />
          ))}
        </div>
      </div>

      {/* Tablet-Friendly Scoring Console */}
      {mode === 'scoring' && (
        <div className="rounded-xl border border-emerald-500/30 bg-[#111827] p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-white">Ball-by-Ball Scoring Controls</h2>
            <div className="flex gap-2">
              {state.innings?.length === 1 && (
                <button
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      const s = await api.startSecondInnings(selectedId);
                      setState(s);
                      setBatter('');
                      setNonStriker('');
                      setBowler('');
                      setExtrasType('');
                      setWicketType('');
                      setFielder('');
                      const inn2 = s.innings?.[1];
                      if (inn2) loadSquadsForInnings(s, inn2);
                      setMsg(`First Innings Done! Target: ${inn2?.target_runs ?? '—'}. Select 2nd innings openers & bowler.`);
                    } finally {
                      setBusy(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-blue-500/50 bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
                >
                  <PlayCircle className="h-3.5 w-3.5" /> First Innings Done
                </button>
              )}
              <button
                onClick={() => {
                  const prevB = batter;
                  setBatter(nonStriker);
                  setNonStriker(prevB);
                  setMsg('Swapped striker & non-striker.');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700"
                title="Swap Strike"
              >
                <ArrowLeftRight className="h-3.5 w-3.5" /> Swap Strike
              </button>
              <button
                onClick={() => {
                  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `${(state.match.title || 'match').replace(/\s+/g, '_')}_report.json`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20"
                title="Export Match Report"
              >
                <Download className="h-3.5 w-3.5" /> Export Report
              </button>
              <button
                onClick={handleUndo}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
              >
                <Undo2 className="h-3.5 w-3.5" /> Undo Last
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <div>
              <label className="text-[11px] uppercase text-slate-400">Striker ({activeInn?.batting_short || 'BAT'})</label>
              {battingPlayers.length > 0 ? (
                <select value={batter} onChange={(e) => setBatter(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  <option value="">Select striker…</option>
                  {batter && !dismissedBatters.has(batter) && !availableBatters.includes(batter) && <option value={batter}>{batter}</option>}
                  {availableBatters.filter((p) => p !== nonStriker || p === batter).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input value={batter} onChange={(e) => setBatter(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" placeholder="Add squad in Match Mgmt or type…" />
              )}
            </div>
            <div>
              <label className="text-[11px] uppercase text-slate-400">Non-Striker ({activeInn?.batting_short || 'BAT'})</label>
              {battingPlayers.length > 0 ? (
                <select value={nonStriker} onChange={(e) => setNonStriker(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  <option value="">Select non-striker…</option>
                  {nonStriker && !dismissedBatters.has(nonStriker) && !availableBatters.includes(nonStriker) && <option value={nonStriker}>{nonStriker}</option>}
                  {availableBatters.filter((p) => p !== batter || p === nonStriker).map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input value={nonStriker} onChange={(e) => setNonStriker(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" placeholder="Add squad in Match Mgmt or type…" />
              )}
            </div>
            <div>
              <label className="text-[11px] uppercase text-slate-400">
                Bowler ({activeInn?.bowling_team || 'BOWL'}){isNewOverStart ? ' — New Over' : ''}
              </label>
              {bowlingPlayers.length > 0 ? (
                <select value={bowler} onChange={(e) => setBowler(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  <option value="">{isNewOverStart ? 'Select new bowler…' : 'Select bowler…'}</option>
                  {bowler && bowler !== previousOverBowler && !availableBowlers.includes(bowler) && <option value={bowler}>{bowler}</option>}
                  {availableBowlers.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input value={bowler} onChange={(e) => setBowler(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" placeholder="Add squad in Match Mgmt or type…" />
              )}
            </div>
          </div>

          {/* Extras & Wicket modifiers */}
          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-4">
            <div>
              <label className="text-[11px] uppercase text-slate-400">Extras Type</label>
              <select value={extrasType} onChange={(e) => setExtrasType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                <option value="">None (Legal)</option>
                <option value="wide">Wide (WD)</option>
                <option value="noball">No Ball (NB)</option>
                <option value="bye">Bye (B)</option>
                <option value="legbye">Leg Bye (LB)</option>
                <option value="penalty">Penalty</option>
              </select>
            </div>
            <div>
              <label className="text-[11px] uppercase text-slate-400">Extra Runs</label>
              <input type="number" min={0} max={7} value={extraRuns} onChange={(e) => setExtraRuns(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" />
            </div>
            <div>
              <label className="text-[11px] uppercase text-slate-400">Wicket / Dismissal</label>
              <select value={wicketType} onChange={(e) => setWicketType(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                <option value="">No Wicket</option>
                {WICKET_TYPES.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            <div>
              <label className="text-[11px] uppercase text-slate-400">Fielder (optional)</label>
              {bowlingPlayers.length > 0 ? (
                <select value={fielder} onChange={(e) => setFielder(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white">
                  <option value="">None</option>
                  {bowlingPlayers.map((p) => <option key={p} value={p}>{p}</option>)}
                </select>
              ) : (
                <input value={fielder} onChange={(e) => setFielder(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-white" placeholder="Fielder name" />
              )}
            </div>
          </div>

          {/* Match Complete Notice */}
          {(state.match.status === 'completed' || activeInn?.is_complete) && (
            <div className="mt-4 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-emerald-300">
              {state.match.status === 'completed'
                ? `Match Completed: ${state.match.result_summary || 'Chase finished'}. Scoring is locked (use Undo Last if you need to correct the final ball).`
                : 'Innings Complete! Click "First Innings Done" above to start the 2nd innings.'}
            </div>
          )}

          {/* Big Touch-Friendly Run Buttons */}
          <div className="mt-5 grid grid-cols-4 gap-3 sm:grid-cols-7">
            {[0, 1, 2, 3, 4, 5, 6].map((r) => (
              <button
                key={r}
                disabled={busy || state.match.status === 'completed' || activeInn?.is_complete}
                onClick={() => handleRecord(r)}
                className={`rounded-xl py-4 text-xl font-bold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 ${
                  r === 4
                    ? 'bg-blue-600 text-white hover:bg-blue-500'
                    : r === 6
                    ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                    : 'bg-slate-800 text-white hover:bg-slate-700'
                }`}
              >
                {r}
              </button>
            ))}
          </div>

          {msg && <div className="mt-3 text-xs font-medium text-emerald-400">{msg}</div>}
        </div>
      )}

      {/* Live Momentum Chart */}
      {(activeInn?.over_summary || []).length > 0 && (
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
              <Activity className="h-4 w-4 text-emerald-400" /> Live Momentum (Runs Per Over)
            </h3>
            <div className="flex items-center gap-3 text-[11px] text-slate-400">
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-emerald-500" /> High Scoring (10+)</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-blue-500" /> Steady</span>
              <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-rose-500" /> Wicket Over</span>
            </div>
          </div>
          <div className="h-48">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={activeInn.over_summary}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="over" stroke="#94a3b8" fontSize={11} tickFormatter={(v) => `Ov ${v}`} />
                <YAxis stroke="#94a3b8" fontSize={11} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  formatter={(val: any, _name: any, item: any) => [`${val} runs (${item.payload.wickets} wkt)`, `Over ${item.payload.over}`]}
                />
                <Bar dataKey="runs" radius={[4, 4, 0, 0]}>
                  {(activeInn.over_summary || []).map((entry: any, idx: number) => (
                    <Cell
                      key={idx}
                      fill={entry.wickets > 0 ? '#f43f5e' : entry.runs >= 10 ? '#00C853' : '#0A84FF'}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Auto-generated Scorecards */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Batting Scorecard</h3>
          <table className="w-full text-left text-xs tabular-nums">
            <thead className="border-b border-slate-800 text-slate-400">
              <tr>
                <th className="py-2">Batter</th>
                <th className="py-2">Dismissal</th>
                <th className="py-2 text-right">R</th>
                <th className="py-2 text-right">B</th>
                <th className="py-2 text-right">4s</th>
                <th className="py-2 text-right">6s</th>
                <th className="py-2 text-right">SR</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(activeInn?.batting_card || []).map((b: any) => (
                <tr key={b.player}>
                  <td className="py-2 font-medium text-white">{b.player}</td>
                  <td className="py-2 text-slate-400">{b.dismissal}</td>
                  <td className="py-2 text-right font-bold text-emerald-400">{b.runs}</td>
                  <td className="py-2 text-right text-slate-300">{b.balls}</td>
                  <td className="py-2 text-right text-slate-300">{b.fours}</td>
                  <td className="py-2 text-right text-slate-300">{b.sixes}</td>
                  <td className="py-2 text-right text-slate-300">{b.strike_rate}</td>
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
                <th className="py-2">Bowler</th>
                <th className="py-2 text-right">O</th>
                <th className="py-2 text-right">M</th>
                <th className="py-2 text-right">R</th>
                <th className="py-2 text-right">W</th>
                <th className="py-2 text-right">Econ</th>
                <th className="py-2 text-right">WD/NB</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/60">
              {(activeInn?.bowling_card || []).map((bw: any) => (
                <tr key={bw.player}>
                  <td className="py-2 font-medium text-white">{bw.player}</td>
                  <td className="py-2 text-right text-slate-300">{bw.overs}</td>
                  <td className="py-2 text-right text-slate-300">{bw.maidens}</td>
                  <td className="py-2 text-right text-slate-300">{bw.runs_conceded}</td>
                  <td className="py-2 text-right font-bold text-blue-400">{bw.wickets}</td>
                  <td className="py-2 text-right text-slate-300">{bw.economy}</td>
                  <td className="py-2 text-right text-slate-400">{bw.wides}/{bw.noballs}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Fall of Wickets & Partnerships */}
      {((activeInn?.fall_of_wickets || []).length > 0 || (activeInn?.partnerships || []).length > 0) && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Fall of Wickets</h3>
            {(activeInn?.fall_of_wickets || []).length === 0 ? (
              <div className="text-xs text-slate-500">No wickets fallen yet.</div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {(activeInn?.fall_of_wickets || []).map((f: any) => (
                  <div key={f.wicket_number} className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3 py-1.5 text-xs tabular-nums">
                    <span className="font-bold text-rose-300">{f.wicket_number}-{f.score}</span>
                    <span className="ml-1.5 text-slate-200">{f.batter}</span>
                    <span className="ml-1.5 text-slate-400">({f.overs} ov)</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
            <h3 className="mb-3 text-sm font-semibold text-white">Partnerships</h3>
            <div className="space-y-2 text-xs tabular-nums">
              {(activeInn?.partnerships || []).map((p: any) => (
                <div key={p.wicket_number} className="flex items-center justify-between rounded-lg bg-slate-900/60 px-3 py-2">
                  <span className="text-slate-300">
                    #{p.wicket_number} {p.batters?.join(' & ')}
                    {p.is_active && <span className="ml-1.5 text-[10px] font-semibold text-emerald-400">*</span>}
                  </span>
                  <span className="font-bold text-white">
                    {p.runs} <span className="font-normal text-slate-400">({p.balls} balls)</span>
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Phase stats, Awards & Audit Log */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="mb-3 text-sm font-semibold text-white">Phase Breakdown</h3>
          <div className="space-y-2 text-xs">
            {Object.entries(activeInn?.phases || {}).map(([phase, p]: any) => (
              <div key={phase} className="flex items-center justify-between rounded-lg bg-slate-900/60 px-3 py-2">
                <span className="capitalize text-slate-300">{phase}</span>
                <span className="tabular-nums font-semibold text-white">
                  {p.runs}/{p.wickets} <span className="font-normal text-slate-400">({p.balls}b · {p.fours}x4 · {p.sixes}x6)</span>
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <Award className="h-4 w-4 text-amber-400" /> AI Award Suggestions
          </h3>
          <div className="space-y-2 text-xs">
            {(state.suggested_awards || []).map((a: any) => (
              <div key={a.award_type} className="rounded-lg bg-slate-900/60 px-3 py-2">
                <div className="flex justify-between">
                  <span className="font-semibold text-amber-400">{a.award_type}</span>
                  <span className="font-bold text-white">{a.player_name}</span>
                </div>
                <div className="mt-0.5 text-[11px] text-slate-400">{a.reason}</div>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="mb-3 flex items-center gap-2 text-sm font-semibold text-white">
            <ShieldAlert className="h-4 w-4 text-blue-400" /> Scoring Audit Trail
          </h3>
          <div className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
            {(state.audit_log || []).slice(0, 10).map((l: any) => (
              <div key={l.id} className="rounded bg-slate-900/60 px-2.5 py-1.5 text-slate-300">
                <span className={`mr-1.5 font-semibold uppercase ${l.action === 'delete' ? 'text-rose-400' : l.action === 'correct' ? 'text-amber-400' : 'text-emerald-400'}`}>
                  {l.action}
                </span>
                <span>{l.reason}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
