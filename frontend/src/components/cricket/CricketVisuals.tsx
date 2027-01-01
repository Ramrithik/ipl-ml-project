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
