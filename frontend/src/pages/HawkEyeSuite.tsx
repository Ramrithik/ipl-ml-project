import React, { useMemo, useState, useEffect } from 'react';
import {
  BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, Cell, ReferenceLine, Legend,
} from 'recharts';
import { Eye, Sparkles, Info } from 'lucide-react';
import { api } from '../services/api';

type Hand = 'RHB' | 'LHB';
type BowlerType = 'pace' | 'spin';
type FieldPreset = 'powerplay' | 'middle' | 'death';

interface DeliveryPoint {
  ball: number;
  over: number;
  runs: number;
  event: 'dot' | 'run' | 'boundary' | 'wicket' | 'extra';
  label: string;
  pitchX: number; // -1.83m to +1.83m
  pitchY: number; // 0m (stumps) to 11.28m (halfway)
  beehiveX: number;
  beehiveY: number;
  stumpHeight: number; // 0 to 1.4m (stumps height = 0.71m)
  hitsStumps: boolean;
  bounceType: 'low' | 'even' | 'steep';
  speedKmh: number;
  angleDeg: number;
  shotDist: number;
}

function seededRand(seed: number) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function generateDeliveries(seedStr: string, bowlerType: BowlerType, hand: Hand, count = 48): DeliveryPoint[] {
  let seed = 0;
  for (let i = 0; i < seedStr.length; i++) seed = (seed * 31 + seedStr.charCodeAt(i)) % 99999;
  const rand = seededRand(seed + (bowlerType === 'pace' ? 11 : 77) + (hand === 'RHB' ? 3 : 29));
  const out: DeliveryPoint[] = [];

  for (let i = 0; i < count; i++) {
    const over = Math.floor(i / 6) + 1;
    const r = rand();
    let event: DeliveryPoint['event'] = 'run';
    let runs = 1;
    if (r < 0.065) { event = 'wicket'; runs = 0; }
    else if (r < 0.36) { event = 'dot'; runs = 0; }
    else if (r < 0.42) { event = 'extra'; runs = 1; }
    else if (r < 0.76) { event = 'run'; runs = 1 + Math.floor(rand() * 3); }
    else { event = 'boundary'; runs = rand() < 0.35 ? 6 : 4; }

    // Pitch bounce coordinates (22.56m x 3.66m, batter end = 0m, halfway = 11.28m)
    const lengthBias = bowlerType === 'pace' ? 5.8 : 4.2;
    const pitchY = Math.max(0.6, Math.min(11.1, lengthBias + (rand() - 0.5) * 6.8));
    const lineSign = hand === 'RHB' ? -1 : 1;
    const pitchX = Math.max(-1.4, Math.min(1.4, lineSign * 0.28 + (rand() - 0.5) * 1.15));

    // Stump & variable bounce
    const bounceRoll = rand();
    const bounceType: DeliveryPoint['bounceType'] = bounceRoll < 0.22 ? 'low' : bounceRoll < 0.78 ? 'even' : 'steep';
    const baseH = bounceType === 'low' ? 0.42 : bounceType === 'steep' ? 0.96 : 0.66;
    const stumpHeight = Math.max(0.08, Math.min(1.32, baseH + (rand() - 0.5) * 0.32));
    const hitsStumps = Math.abs(pitchX) < 0.35 && stumpHeight <= 0.73 && event !== 'extra';

    // Speed km/h
    const speedBase = bowlerType === 'pace' ? 138 : 88;
    const speedSpread = bowlerType === 'pace' ? 16 : 12;
    const speedKmh = Math.round((speedBase + (rand() - 0.5) * speedSpread) * 10) / 10;

    // Wagon wheel angle & length
    const angleDeg = Math.floor(rand() * 360);
    const shotDist = event === 'boundary' ? (runs === 6 ? 102 : 90) : event === 'dot' ? 28 : 54 + rand() * 20;

    const label = event === 'wicket' ? 'W' : event === 'extra' ? 'WD' : String(runs);
    out.push({
      ball: i + 1,
      over,
      runs,
      event,
      label,
      pitchX,
      pitchY,
      beehiveX: pitchX * 1.15,
      beehiveY: stumpHeight,
      stumpHeight,
      hitsStumps,
      bounceType,
      speedKmh,
      angleDeg,
      shotDist,
    });
  }
  return out;
}

const EVENT_COLORS = {
  wicket: '#f8fafc',     // white glow (matches Hawk-Eye reference!)
  wicketRing: '#ef4444', // crimson outline
  dot: '#dc2626',        // crimson red
  run: '#2563eb',        // royal blue
  boundary: '#eab308',   // gold/yellow
  extra: '#a855f7',      // purple
};

const FIELD_PRESETS: Record<FieldPreset, { title: string; positions: { name: string; x: number; y: number; ring?: boolean }[] }> = {
  powerplay: {
    title: 'Powerplay Attacking (2 outside circle)',
    positions: [
      { name: 'WK', x: 120, y: 80, ring: true },
      { name: '1st Slip', x: 102, y: 74, ring: true },
      { name: 'Point', x: 76, y: 112, ring: true },
      { name: 'Cover', x: 76, y: 138, ring: true },
      { name: 'Mid-Off', x: 102, y: 158, ring: true },
      { name: 'Mid-On', x: 138, y: 158, ring: true },
      { name: 'Mid-Wkt', x: 164, y: 134, ring: true },
      { name: 'Fine Leg', x: 174, y: 52 },
      { name: '3rd Man', x: 58, y: 54 },
    ],
  },
  middle: {
    title: 'Middle Overs Control (4 outside circle)',
    positions: [
      { name: 'WK', x: 120, y: 80, ring: true },
      { name: 'Backward Pt', x: 76, y: 104, ring: true },
      { name: 'Extra Cover', x: 76, y: 144, ring: true },
      { name: 'Long-Off', x: 84, y: 204 },
      { name: 'Long-On', x: 156, y: 204 },
      { name: 'Deep Mid-Wkt', x: 204, y: 148 },
      { name: 'Sq Leg', x: 162, y: 112, ring: true },
      { name: 'Deep Pt', x: 34, y: 116 },
      { name: 'Short Fine', x: 148, y: 82, ring: true },
    ],
  },
  death: {
    title: 'Death Overs Defensive (5 on boundary)',
    positions: [
      { name: 'WK', x: 120, y: 80, ring: true },
      { name: 'Short 3rd', x: 88, y: 76, ring: true },
      { name: 'Point', x: 74, y: 116, ring: true },
      { name: 'Long-Off', x: 74, y: 200 },
      { name: 'Long-On', x: 166, y: 200 },
      { name: 'Cow Corner', x: 202, y: 170 },
      { name: 'Deep Sq Leg', x: 208, y: 112 },
      { name: 'Deep Cover', x: 34, y: 152 },
      { name: 'Ring Mid-Off', x: 108, y: 150, ring: true },
    ],
  },
};

export default function HawkEyeSuite() {
  const [matches, setMatches] = useState<any[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>('demo');
  const [hand, setHand] = useState<Hand>('RHB');
  const [bowlerType, setBowlerType] = useState<BowlerType>('pace');
  const [fieldPreset, setFieldPreset] = useState<FieldPreset>('middle');
  const [hoverBall, setHoverBall] = useState<DeliveryPoint | null>(null);

  useEffect(() => {
    api.matches().then((list) => {
      if (list && list.length > 0) {
        setMatches(list);
        setSelectedMatchId(list[0].id);
      }
    }).catch(() => {});
  }, []);

  const deliveries = useMemo(
    () => generateDeliveries(selectedMatchId || 'demo', bowlerType, hand, 48),
    [selectedMatchId, bowlerType, hand]
  );

  // Over-by-over & cumulative run rate timeline
  const runRateData = useMemo(() => {
    const byOver: Record<number, { runs: number; balls: number }> = {};
    deliveries.forEach((d) => {
      byOver[d.over] = byOver[d.over] || { runs: 0, balls: 0 };
      byOver[d.over].runs += d.runs;
      if (d.event !== 'extra') byOver[d.over].balls += 1;
    });
    let cumRuns = 0;
    let cumOvers = 0;
    return Object.keys(byOver)
      .map(Number)
      .sort((a, b) => a - b)
      .map((ov) => {
        cumRuns += byOver[ov].runs;
        cumOvers += 1;
        return {
          over: `Ov ${ov}`,
          overRR: Number((byOver[ov].runs).toFixed(2)),
          cumRR: Number((cumRuns / cumOvers).toFixed(2)),
        };
      });
  }, [deliveries]);

  // Beehive hex grid counts (5 line cols x 4 height rows)
  const beehiveCells = useMemo(() => {
    const cols = [-1.1, -0.55, 0, 0.55, 1.1];
    const rows = [1.05, 0.78, 0.50, 0.22];
    const cells: { cx: number; cy: number; count: number; wkts: number; dots: number }[] = [];
    rows.forEach((ry, ri) => {
      cols.forEach((cx, ci) => {
        const hits = deliveries.filter(
          (d) => Math.abs(d.beehiveX - cx) < 0.34 && Math.abs(d.beehiveY - ry) < 0.17
        );
        cells.push({
          cx: 65 + ci * 44 + (ri % 2 === 1 ? 14 : 0),
          cy: 46 + ri * 36,
          count: hits.length,
          wkts: hits.filter((h) => h.event === 'wicket').length,
          dots: hits.filter((h) => h.event === 'dot').length,
        });
      });
    });
    return cells;
  }, [deliveries]);

  const hexPoints = (cx: number, cy: number, r = 19) =>
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 180) * (60 * i - 30);
      return `${cx + r * Math.cos(a)},${cy + r * Math.sin(a)}`;
    }).join(' ');

  const avgSpeed = useMemo(
    () => (deliveries.reduce((acc, d) => acc + d.speedKmh, 0) / Math.max(1, deliveries.length)).toFixed(1),
    [deliveries]
  );

  const selectedMatch = matches.find((m) => m.id === selectedMatchId);

  return (
    <div className="space-y-6">
      {/* Header & Controls */}
      <div className="rounded-2xl border border-slate-800 bg-gradient-to-r from-[#0e1e19] via-[#0f172a] to-[#0b182d] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-0.5 text-[11px] font-semibold text-emerald-400">
              <Eye className="h-3.5 w-3.5" /> Hawk-Eye & CricViz Style Suite — All 8 Views
            </div>
            <h1 className="mt-2 text-2xl font-bold text-white">Broadcast Tracking & Tactical Lab</h1>
            <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
              <Info className="h-3.5 w-3.5 text-blue-400" />
              Illustrative tracking simulation scaled to selected match/archetype (Cricsheet JSON lacks Hawk-Eye ball coordinates).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={selectedMatchId}
              onChange={(e) => setSelectedMatchId(e.target.value)}
              className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
            >
              <option value="demo">Demo Match Profile</option>
              {matches.map((m) => (
                <option key={m.id} value={m.id}>{m.title}</option>
              ))}
            </select>
            <div className="flex rounded-lg bg-slate-900 p-0.5 text-xs">
              {(['pace', 'spin'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setBowlerType(t)}
                  className={`rounded-md px-3 py-1 font-medium capitalize ${bowlerType === t ? 'bg-blue-600 text-white' : 'text-slate-400'}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="flex rounded-lg bg-slate-900 p-0.5 text-xs">
              {(['RHB', 'LHB'] as const).map((h) => (
                <button
                  key={h}
                  onClick={() => setHand(h)}
                  className={`rounded-md px-3 py-1 font-medium ${hand === h ? 'bg-emerald-600 text-white' : 'text-slate-400'}`}
                >
                  {h}
                </button>
              ))}
            </div>
          </div>
        </div>
        {hoverBall && (
          <div className="mt-3 inline-flex items-center gap-3 rounded-lg border border-slate-700 bg-slate-900/90 px-3 py-1.5 text-xs text-slate-200 tabular-nums">
            <span className="font-bold text-emerald-400">Ball {hoverBall.ball} (Ov {hoverBall.over})</span>
            <span>Outcome: <b>{hoverBall.label}</b> ({hoverBall.event})</span>
            <span>Length: <b>{hoverBall.pitchY.toFixed(1)}m</b></span>
            <span>Speed: <b>{hoverBall.speedKmh} km/h</b></span>
            <span>Bounce: <b className="capitalize">{hoverBall.bounceType}</b></span>
          </div>
        )}
      </div>

      {/* ROW 1: PITCH MAP + WAGON WHEEL + BEEHIVE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 1. Pitch Map (22.56m x 3.66m Hawk-Eye zones) */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">1. Pitch Map (22.56m × 3.66m)</h3>
          <p className="mb-3 text-[11px] text-slate-400">
            {selectedMatch ? selectedMatch.title : 'Broadcast pitch report'} · {hand} · {bowlerType}
          </p>
          <svg viewBox="0 0 260 280" className="mx-auto h-72 w-full">
            {/* Grass outfield */}
            <rect x="0" y="0" width="260" height="280" rx="10" fill="#1f4d2e" />
            {/* Pitch strip */}
            <rect x="52" y="18" width="156" height="244" rx="4" fill="#c7b28e" />
            {/* Colored length zones matching Hawk-Eye reference */}
            <rect x="52" y="18" width="156" height="44" fill="#d9a441" opacity="0.45" />  {/* Yorker */}
            <rect x="52" y="62" width="156" height="50" fill="#22c55e" opacity="0.40" />  {/* Full */}
            <rect x="52" y="112" width="156" height="66" fill="#ea580c" opacity="0.40" /> {/* Good */}
            <rect x="52" y="178" width="156" height="84" fill="#6366f1" opacity="0.30" /> {/* Short */}
            {/* Stump corridor */}
            <rect x="118" y="18" width="24" height="244" fill="#1e293b" opacity="0.32" />
            {/* Crease & distance markers */}
            <line x1="52" y1="42" x2="208" y2="42" stroke="#fff" strokeWidth="2" />
            <line x1="68" y1="18" x2="68" y2="42" stroke="#fff" strokeWidth="1.5" />
            <line x1="192" y1="18" x2="192" y2="42" stroke="#fff" strokeWidth="1.5" />
            {/* Distance labels */}
            {[
              { y: 62, t: '2m' },
              { y: 112, t: '4m' },
              { y: 148, t: '6m' },
              { y: 178, t: '8m' },
              { y: 222, t: 'Halfway' },
            ].map((m) => (
              <g key={m.t}>
                <line x1="52" y1={m.y} x2="208" y2={m.y} stroke="#fff" strokeWidth="0.9" strokeDasharray="4 3" opacity="0.7" />
                <text x="213" y={m.y + 3} fill="#e2e8f0" fontSize="9" fontWeight="600">{m.t}</text>
              </g>
            ))}
            {/* Zone names */}
            <text x="58" y="92" fill="#0f172a" fontSize="11" fontWeight="800" opacity="0.7">FULL</text>
            <text x="58" y="150" fill="#0f172a" fontSize="11" fontWeight="800" opacity="0.7">GOOD</text>
            <text x="58" y="210" fill="#0f172a" fontSize="11" fontWeight="800" opacity="0.7">SHORT</text>
            {/* Stumps */}
            <rect x="120" y="18" width="20" height="5" fill="#fff" stroke="#0f172a" strokeWidth="0.6" />
            {/* Ball bounce dots */}
            {deliveries.map((d) => {
              const cx = 130 + (d.pitchX / 1.83) * 74;
              const cy = 22 + (d.pitchY / 11.28) * 224;
              const fill = EVENT_COLORS[d.event];
              return (
                <circle
                  key={d.ball}
                  cx={cx}
                  cy={cy}
                  r={d.event === 'wicket' ? 5.2 : 3.9}
                  fill={fill}
                  stroke={d.event === 'wicket' ? EVENT_COLORS.wicketRing : '#0f172a'}
                  strokeWidth={d.event === 'wicket' ? 1.8 : 0.8}
                  className="cursor-pointer transition hover:scale-125"
                  onMouseEnter={() => setHoverBall(d)}
                />
              );
            })}
          </svg>
          <div className="mt-2 flex flex-wrap justify-center gap-3 text-[10px] text-slate-300">
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full border border-red-500 bg-white" /> Wicket</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Dot</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-blue-600" /> 1–3 Runs</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-yellow-500" /> Boundary</span>
            <span className="flex items-center gap-1"><span className="h-2.5 w-2.5 rounded-full bg-purple-500" /> Extra</span>
          </div>
        </div>

        {/* 2. Wagon Wheel */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">2. Wagon Wheel (Shot Directions)</h3>
          <p className="mb-3 text-[11px] text-slate-400">Circular scoring map around the batter's crease</p>
          <svg viewBox="0 0 240 240" className="mx-auto h-72 w-full">
            <circle cx="120" cy="120" r="108" fill="#103820" stroke="#2d6a4f" strokeWidth="3" />
            <circle cx="120" cy="120" r="64" fill="none" stroke="#e2e8f0" strokeWidth="1" strokeDasharray="4 4" opacity="0.45" />
            <rect x="114" y="100" width="12" height="40" rx="2" fill="#d4b483" />
            {deliveries.filter((d) => d.runs > 0 && d.event !== 'extra').map((d) => {
              const rad = (d.angleDeg * Math.PI) / 180;
              const x2 = 120 + Math.sin(rad) * d.shotDist;
              const y2 = 120 - Math.cos(rad) * d.shotDist;
              const col = d.runs === 6 ? '#00C853' : d.runs === 4 ? '#eab308' : '#3b82f6';
              return (
                <line
                  key={d.ball}
                  x1="120" y1="120" x2={x2} y2={y2}
                  stroke={col}
                  strokeWidth={d.runs >= 4 ? 2.2 : 1.1}
                  opacity="0.85"
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverBall(d)}
                />
              );
            })}
            <circle cx="120" cy="120" r="4" fill="#fff" />
            <text x="120" y="20" textAnchor="middle" fill="#cbd5e1" fontSize="8">Straight</text>
            <text x="218" y="124" textAnchor="end" fill="#cbd5e1" fontSize="8">Cover</text>
            <text x="22" y="124" textAnchor="start" fill="#cbd5e1" fontSize="8">Mid-Wkt</text>
            <text x="120" y="226" textAnchor="middle" fill="#cbd5e1" fontSize="8">Fine/3rd</text>
          </svg>
          <div className="mt-2 flex justify-center gap-4 text-[10px] text-slate-300">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Sixes</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-yellow-500" /> Fours</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> 1–3 Runs</span>
          </div>
        </div>

        {/* 3. Beehive / Hexagonal Grid */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">3. Beehive / Hexagonal Grid</h3>
          <p className="mb-3 text-[11px] text-slate-400">Line & height passing the striker (accuracy & vulnerability)</p>
          <svg viewBox="0 0 300 220" className="mx-auto h-72 w-full">
            <rect x="0" y="0" width="300" height="220" rx="10" fill="#0f172a" />
            {/* Stumps behind grid */}
            <g opacity="0.55">
              <rect x="132" y="92" width="5" height="90" fill="#e2e8f0" rx="1" />
              <rect x="148" y="92" width="5" height="90" fill="#e2e8f0" rx="1" />
              <rect x="164" y="92" width="5" height="90" fill="#e2e8f0" rx="1" />
              <rect x="132" y="90" width="37" height="4" fill="#fbbf24" rx="1" />
            </g>
            {/* Hex cells */}
            {beehiveCells.map((c, idx) => {
              const fill =
                c.wkts > 0 ? '#ef4444'
                : c.count >= 4 ? '#f59e0b'
                : c.count >= 2 ? '#2563eb'
                : c.count === 1 ? '#10b981'
                : '#1e293b';
              return (
                <g key={idx}>
                  <polygon
                    points={hexPoints(c.cx, c.cy)}
                    fill={fill}
                    fillOpacity={c.count > 0 ? 0.65 : 0.25}
                    stroke="#334155"
                    strokeWidth="1"
                  />
                  {c.count > 0 && (
                    <text x={c.cx} y={c.cy + 4} textAnchor="middle" fill="#fff" fontSize="10" fontWeight="700">
                      {c.count}{c.wkts > 0 ? 'W' : ''}
                    </text>
                  )}
                </g>
              );
            })}
            <text x="16" y="50" fill="#64748b" fontSize="9">High</text>
            <text x="16" y="122" fill="#64748b" fontSize="9">Waist</text>
            <text x="16" y="160" fill="#64748b" fontSize="9">Low</text>
            <text x="150" y="206" textAnchor="middle" fill="#64748b" fontSize="9">Off ← Line → Leg</text>
          </svg>
        </div>
      </div>

      {/* ROW 2: SKYLINE (BALL-BY-BALL) + RUN-RATE TIMELINE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* 4. Skyline / Manhattan Ball-by-Ball */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">4. Skyline / Ball-by-Ball Momentum</h3>
          <p className="mb-3 text-[11px] text-slate-400">One bar per delivery — height = runs, color = event type</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={deliveries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="ball" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={10} domain={[0, 6]} />
                <Tooltip
                  contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }}
                  formatter={(val: any, _n: any, p: any) => [`${p.payload.label} (${p.payload.event})`, `Ball ${p.payload.ball}`]}
                />
                <Bar dataKey={(d: DeliveryPoint) => (d.event === 'wicket' ? 1.5 : d.runs === 0 ? 0.3 : d.runs)} radius={[2, 2, 0, 0]}>
                  {deliveries.map((d, i) => (
                    <Cell
                      key={i}
                      fill={
                        d.event === 'wicket' ? '#ef4444'
                        : d.event === 'boundary' ? '#eab308'
                        : d.event === 'extra' ? '#a855f7'
                        : d.event === 'dot' ? '#334155'
                        : '#3b82f6'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Run-Rate Timeline */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">5. Run-Rate Timeline</h3>
          <p className="mb-3 text-[11px] text-slate-400">Over-by-over scoring rate vs cumulative run rate</p>
          <div className="h-60">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={runRateData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="over" stroke="#94a3b8" fontSize={11} />
                <YAxis stroke="#94a3b8" fontSize={11} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Line name="Over Runs" type="monotone" dataKey="overRR" stroke="#eab308" strokeWidth={2} dot={{ r: 3 }} />
                <Line name="Cumulative RR" type="monotone" dataKey="cumRR" stroke="#00C853" strokeWidth={2.5} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* ROW 3: STUMP MAP + FIELD PLACEMENT + BALL SPEED */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* 6. Stump Map / Variable Bounce */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">6. Stump Map & Variable Bounce</h3>
          <p className="mb-3 text-[11px] text-slate-400">Hitting stumps vs over top, colored by bounce behavior</p>
          <svg viewBox="0 0 260 220" className="mx-auto h-64 w-full">
            <rect x="0" y="0" width="260" height="220" rx="10" fill="#0f172a" />
            {/* Ground */}
            <line x1="20" y1="186" x2="240" y2="186" stroke="#64748b" strokeWidth="2" />
            {/* Stump height line (0.71m) */}
            <line x1="20" y1="96" x2="240" y2="96" stroke="#fbbf24" strokeWidth="1" strokeDasharray="4 4" opacity="0.7" />
            <text x="235" y="92" textAnchor="end" fill="#fbbf24" fontSize="8">Stump Top (0.71m)</text>
            {/* Stumps */}
            <rect x="114" y="96" width="5" height="90" fill="#f8fafc" />
            <rect x="128" y="96" width="5" height="90" fill="#f8fafc" />
            <rect x="142" y="96" width="5" height="90" fill="#f8fafc" />
            {/* Deliveries */}
            {deliveries.slice(0, 32).map((d) => {
              const cx = 130 + (d.pitchX / 1.5) * 85;
              const cy = 186 - (d.stumpHeight / 1.35) * 162;
              const col = d.bounceType === 'low' ? '#ef4444' : d.bounceType === 'steep' ? '#eab308' : '#22c55e';
              return (
                <circle
                  key={d.ball}
                  cx={cx}
                  cy={cy}
                  r={d.hitsStumps ? 5 : 3.4}
                  fill={col}
                  stroke={d.hitsStumps ? '#fff' : '#0f172a'}
                  strokeWidth={d.hitsStumps ? 1.5 : 0.6}
                  className="cursor-pointer"
                  onMouseEnter={() => setHoverBall(d)}
                />
              );
            })}
          </svg>
          <div className="mt-2 flex justify-center gap-3 text-[10px] text-slate-300">
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-red-500" /> Low Bounce</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Even</span>
            <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-yellow-500" /> Steep/Over</span>
          </div>
        </div>

        {/* 7. Field Placement Map */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-white">7. Field Placement Map</h3>
              <p className="text-[11px] text-slate-400">{FIELD_PRESETS[fieldPreset].title}</p>
            </div>
            <div className="flex gap-1 text-[10px]">
              {(['powerplay', 'middle', 'death'] as const).map((fp) => (
                <button
                  key={fp}
                  onClick={() => setFieldPreset(fp)}
                  className={`rounded px-2 py-1 capitalize ${fieldPreset === fp ? 'bg-emerald-600 text-white' : 'bg-slate-800 text-slate-300'}`}
                >
                  {fp === 'powerplay' ? 'PP' : fp === 'middle' ? 'Mid' : 'Death'}
                </button>
              ))}
            </div>
          </div>
          <svg viewBox="0 0 240 240" className="mx-auto h-64 w-full">
            <circle cx="120" cy="120" r="108" fill="#144528" stroke="#2d6a4f" strokeWidth="3" />
            <circle cx="120" cy="120" r="56" fill="none" stroke="#fff" strokeWidth="1.2" strokeDasharray="4 4" opacity="0.6" />
            <rect x="115" y="96" width="10" height="44" rx="2" fill="#d4b483" />
            {/* Batter */}
            <circle cx="120" cy="96" r="4" fill="#fbbf24" />
            {/* Fielders */}
            {FIELD_PRESETS[fieldPreset].positions.map((f) => (
              <g key={f.name}>
                <circle cx={f.x} cy={f.y} r="5.5" fill={f.ring ? '#3b82f6' : '#00C853'} stroke="#0f172a" strokeWidth="1.2" />
                <text x={f.x} y={f.y - 8} textAnchor="middle" fill="#e2e8f0" fontSize="7.5" fontWeight="600">{f.name}</text>
              </g>
            ))}
          </svg>
        </div>

        {/* 8. Ball-Speed Chart with Wicket Markers */}
        <div className="rounded-xl border border-slate-800 bg-[#111827] p-5">
          <h3 className="text-sm font-semibold text-white">8. Ball-Speed Chart (km/h)</h3>
          <p className="mb-3 text-[11px] text-slate-400">Delivery speed with wicket markers · Avg {avgSpeed} km/h</p>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={deliveries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1f2937" />
                <XAxis dataKey="ball" stroke="#94a3b8" fontSize={10} />
                <YAxis stroke="#94a3b8" fontSize={10} domain={bowlerType === 'pace' ? [122, 154] : [74, 102]} />
                <Tooltip contentStyle={{ backgroundColor: '#0f172a', borderColor: '#334155', fontSize: 12 }} />
                <ReferenceLine y={Number(avgSpeed)} stroke="#64748b" strokeDasharray="3 3" />
                <Line
                  type="monotone"
                  dataKey="speedKmh"
                  stroke="#0A84FF"
                  strokeWidth={2}
                  dot={(props: any) => {
                    const { cx, cy, payload } = props;
                    if (payload.event === 'wicket') {
                      return (
                        <circle key={`w-${payload.ball}`} cx={cx} cy={cy} r={6} fill="#ef4444" stroke="#fff" strokeWidth={2} />
                      );
                    }
                    return <circle key={`b-${payload.ball}`} cx={cx} cy={cy} r={2} fill="#38bdf8" />;
                  }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
          <div className="mt-1 flex items-center justify-center gap-2 text-[10px] text-slate-400">
            <Sparkles className="h-3 w-3 text-rose-400" /> Red dots mark wicket deliveries
          </div>
        </div>
      </div>
    </div>
  );
}
