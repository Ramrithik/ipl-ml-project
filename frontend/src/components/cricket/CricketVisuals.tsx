import React from 'react';

export function StatCard({
  label,
  value,
  sub,
  accent = 'green',
}: {
  label: string;
  value: string | number;
  sub?: string;
  accent?: 'green' | 'blue' | 'amber' | 'purple' | 'rose';
}) {
  const accentMap = {
    green: 'from-emerald-500/20 to-emerald-500/5 border-emerald-500/30 text-emerald-400',
    blue: 'from-blue-500/20 to-blue-500/5 border-blue-500/30 text-blue-400',
    amber: 'from-amber-500/20 to-amber-500/5 border-amber-500/30 text-amber-400',
    purple: 'from-purple-500/20 to-purple-500/5 border-purple-500/30 text-purple-400',
    rose: 'from-rose-500/20 to-rose-500/5 border-rose-500/30 text-rose-400',
  };
  return (
    <div className={`rounded-xl border bg-gradient-to-br p-4 ${accentMap[accent]}`}>
      <div className="text-xs font-medium uppercase tracking-wider text-slate-400">{label}</div>
      <div className="mt-1.5 text-2xl font-bold text-white tabular-nums">{value}</div>
      {sub && <div className="mt-1 text-xs text-slate-400">{sub}</div>}
    </div>
  );
}

export function BallBadge({ symbol }: { symbol: string }) {
  let cls = 'bg-slate-800 text-slate-200 border-slate-700';
  if (symbol === 'W') cls = 'bg-rose-600 text-white border-rose-500 font-bold';
  else if (symbol === '4') cls = 'bg-blue-600 text-white border-blue-500 font-bold';
  else if (symbol === '6') cls = 'bg-emerald-600 text-white border-emerald-500 font-bold';
  else if (symbol.includes('wd') || symbol.includes('nb')) cls = 'bg-amber-600/80 text-white border-amber-500';
  else if (symbol === '0') cls = 'bg-slate-900 text-slate-500 border-slate-700';

  return (
    <span className={`inline-flex h-8 min-w-8 items-center justify-center rounded-full border px-2 text-xs tabular-nums ${cls}`}>
      {symbol}
    </span>
  );
}

export function WagonWheelSVG({
  runs = 0,
  fours = 0,
  sixes = 0,
  seedName = 'batter',
}: {
  runs: number;
  fours: number;
  sixes: number;
  seedName: string;
}) {
  // Deterministic illustrative scoring-zone spokes proportional to batter profile
  let hash = 0;
  for (let i = 0; i < seedName.length; i++) hash = (hash * 31 + seedName.charCodeAt(i)) % 10000;
  const zones = [
    { name: 'Off / Cover', angle: 35, pct: 0.16 + ((hash % 7) * 0.01) },
    { name: 'Point', angle: 85, pct: 0.11 + (((hash >> 2) % 5) * 0.01) },
    { name: 'Third Man', angle: 135, pct: 0.08 + (((hash >> 3) % 5) * 0.01) },
    { name: 'Fine Leg', angle: 225, pct: 0.10 + (((hash >> 4) % 5) * 0.01) },
    { name: 'Mid-Wicket', angle: 275, pct: 0.18 + (((hash >> 5) % 7) * 0.01) },
    { name: 'Long-On', angle: 315, pct: 0.15 + (((hash >> 6) % 6) * 0.01) },
    { name: 'Straight', angle: 0, pct: 0.12 + (((hash >> 1) % 6) * 0.01) },
    { name: 'Long-Off', angle: 355, pct: 0.10 },
  ];

  const lines = [];
  const totalLines = Math.min(28, Math.max(10, Math.round((fours + sixes) / 8) + 12));
  for (let i = 0; i < totalLines; i++) {
    const z = zones[i % zones.length];
    const angleDeg = z.angle + ((i * 17 + hash) % 34) - 17;
    const rad = (angleDeg * Math.PI) / 180;
    const isSix = i % 5 === 0 && sixes > 0;
    const isFour = !isSix && i % 2 === 0;
    const len = isSix ? 105 : isFour ? 94 : 62;
    lines.push({
      x2: 120 + Math.sin(rad) * len,
      y2: 120 - Math.cos(rad) * len,
      color: isSix ? '#00C853' : isFour ? '#0A84FF' : '#94a3b8',
      width: isSix ? 2.4 : isFour ? 1.8 : 1.1,
    });
  }

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 240 240" className="h-56 w-56">
        <circle cx="120" cy="120" r="108" fill="#0d2818" stroke="#1e5631" strokeWidth="3" />
        <circle cx="120" cy="120" r="68" fill="none" stroke="#1e5631" strokeWidth="1.5" strokeDasharray="4 4" />
        <rect x="115" y="104" width="10" height="32" rx="2" fill="#d4b483" opacity="0.85" />
        {lines.map((l, idx) => (
          <line key={idx} x1="120" y1="120" x2={l.x2} y2={l.y2} stroke={l.color} strokeWidth={l.width} opacity="0.85" />
        ))}
        <circle cx="120" cy="120" r="4" fill="#fff" />
      </svg>
      <div className="mt-2 flex items-center gap-4 text-xs text-slate-400">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Sixes ({sixes})</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> Fours ({fours})</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-slate-400" /> Running</span>
      </div>
      <div className="mt-1 text-[10px] text-slate-500">Directional model from {runs.toLocaleString()} career runs (no tracking coords in Cricsheet JSON)</div>
    </div>
  );
}

export function PitchMapSVG({
  economy = 7.5,
  wickets = 0,
  seedName = 'bowler',
}: {
  economy: number;
  wickets: number;
  seedName: string;
}) {
  let hash = 0;
  for (let i = 0; i < seedName.length; i++) hash = (hash * 37 + seedName.charCodeAt(i)) % 10000;
  const dots = [];
  const count = Math.min(36, Math.max(18, Math.round(wickets / 3) + 18));
  for (let i = 0; i < count; i++) {
    const x = 48 + ((hash + i * 29) % 104);
    const y = 32 + ((hash + i * 43) % 142);
    const isWkt = i % 6 === 0;
    const isDot = !isWkt && i % 2 === 0;
    dots.push({
      x,
      y,
      fill: isWkt ? '#f43f5e' : isDot ? '#00C853' : '#0A84FF',
      r: isWkt ? 5 : 3.5,
    });
  }

  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 200 210" className="h-56 w-52">
        <rect x="24" y="12" width="152" height="186" rx="8" fill="#1b3a28" stroke="#2d6a4f" strokeWidth="2" />
        <rect x="44" y="20" width="112" height="170" fill="#c2a375" opacity="0.88" rx="4" />
        {/* Crease & zones */}
        <line x1="44" y1="42" x2="156" y2="42" stroke="#ffffff" strokeWidth="1.5" opacity="0.7" />
        <line x1="44" y1="78" x2="156" y2="78" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
        <line x1="44" y1="118" x2="156" y2="118" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
        <line x1="44" y1="158" x2="156" y2="158" stroke="#1e293b" strokeWidth="1" strokeDasharray="3 3" opacity="0.45" />
        <text x="150" y="62" textAnchor="end" fill="#1e293b" fontSize="8" fontWeight="600">FULL</text>
        <text x="150" y="102" textAnchor="end" fill="#1e293b" fontSize="8" fontWeight="600">GOOD</text>
        <text x="150" y="142" textAnchor="end" fill="#1e293b" fontSize="8" fontWeight="600">SHORT</text>
        {/* Stumps */}
        <rect x="92" y="22" width="16" height="4" fill="#fff" />
        <rect x="92" y="182" width="16" height="4" fill="#fff" />
        {dots.map((d, idx) => (
          <circle key={idx} cx={d.x} cy={d.y} r={d.r} fill={d.fill} opacity="0.9" stroke="#0f172a" strokeWidth="0.8" />
        ))}
      </svg>
      <div className="mt-2 flex items-center gap-4 text-xs text-slate-400">
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" /> Wicket</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" /> Dot</span>
        <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-blue-500" /> Run</span>
      </div>
      <div className="mt-1 text-[10px] text-slate-500">Illustrative zone map (Econ {economy} · {wickets} wkts)</div>
    </div>
  );
}
