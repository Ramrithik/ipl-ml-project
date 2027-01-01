import React, { useState } from 'react';
import {
  LayoutDashboard, Radio, ClipboardEdit, Settings2, LineChart, Crosshair,
  Target, GitCompare, Users, Dices, Database, Menu, X, Eye,
} from 'lucide-react';
import CommandCentre from './pages/CommandCentre';
import LiveMatchAndScoring from './pages/LiveMatchAndScoring';
import MatchManagement from './pages/MatchManagement';
import PlayerStudios from './pages/PlayerStudios';
import MatchAnalytics from './pages/MatchAnalytics';
import HawkEyeSuite from './pages/HawkEyeSuite';
import PlayerComparison from './pages/PlayerComparison';
import PlayingXILab from './pages/PlayingXILab';
import MatchSimulator from './pages/MatchSimulator';
import StatisticsExplorer from './pages/StatisticsExplorer';

const NAV = [
  { id: 'command', label: 'Command Centre', icon: LayoutDashboard },
  { id: 'live', label: 'Live Match Centre', icon: Radio },
  { id: 'scoring', label: 'Live Scoring', icon: ClipboardEdit },
  { id: 'matches', label: 'Match Management', icon: Settings2 },
  { id: 'analytics', label: 'Match Analytics', icon: LineChart },
  { id: 'hawkeye', label: 'Hawk-Eye Lab (8 Views)', icon: Eye },
  { id: 'batsman', label: 'Batsman Studio', icon: Crosshair },
  { id: 'bowler', label: 'Bowler Studio', icon: Target },
  { id: 'compare', label: 'Player Comparison', icon: GitCompare },
  { id: 'xi', label: 'Playing XI Lab', icon: Users },
  { id: 'simulator', label: 'Match Simulator', icon: Dices },
  { id: 'explorer', label: 'Statistics Explorer', icon: Database },
];

export default function App() {
  const [page, setPage] = useState('command');
  const [datasetGroup, setDatasetGroup] = useState('ALL');
  const [selectedMatchId, setSelectedMatchId] = useState<string | undefined>(undefined);
  const [mobileOpen, setMobileOpen] = useState(false);

  const openMatch = (id: string) => {
    setSelectedMatchId(id);
    setPage('analytics');
  };

  return (
    <div className="flex min-h-screen bg-[#090d16] text-slate-100">
      {/* Sidebar */}
      <aside className={`${mobileOpen ? 'fixed inset-y-0 left-0 z-40 block' : 'hidden'} w-64 shrink-0 border-r border-slate-800/80 bg-[#0b1120] lg:block`}>
        <div className="flex h-16 items-center justify-between border-b border-slate-800/80 px-5">
          <div>
            <div className="text-base font-extrabold tracking-tight text-white">
              IPL <span className="text-emerald-400">VISION</span>
            </div>
            <div className="text-[10px] uppercase tracking-widest text-slate-500">Cricket Intelligence</div>
          </div>
          <button onClick={() => setMobileOpen(false)} className="lg:hidden text-slate-400"><X className="h-5 w-5" /></button>
        </div>

        <nav className="space-y-1 p-3">
          {NAV.map((item) => {
            const Icon = item.icon;
            const active = page === item.id;
            return (
              <button
                key={item.id}
                onClick={() => { setPage(item.id); setMobileOpen(false); }}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-xs font-medium transition ${
                  active
                    ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                    : 'text-slate-400 hover:bg-slate-800/60 hover:text-slate-100 border border-transparent'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="mt-4 border-t border-slate-800/80 p-4">
          <div className="mb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-500">Dataset Filter</div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-900 p-1 text-[11px]">
            {['ALL', 'IPL', 'International'].map((g) => (
              <button
                key={g}
                onClick={() => setDatasetGroup(g)}
                className={`rounded-md py-1 font-medium transition ${
                  datasetGroup === g ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {g === 'International' ? 'Intl' : g}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-slate-800/80 bg-[#0b1120]/80 px-5 backdrop-blur">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} className="text-slate-400 lg:hidden"><Menu className="h-5 w-5" /></button>
            <span className="text-xs font-medium text-slate-400">
              Active Dataset: <span className="font-semibold text-blue-400">{datasetGroup}</span>
            </span>
          </div>
          <div className="text-xs text-slate-500">Every Ball. Every Insight. Every Possibility.</div>
        </header>

        <main className="mx-auto w-full max-w-7xl flex-1 p-5 md:p-6">
          {page === 'command' && <CommandCentre datasetGroup={datasetGroup} onNavigate={setPage} onOpenMatch={openMatch} />}
          {page === 'live' && <LiveMatchAndScoring mode="live" />}
          {page === 'scoring' && <LiveMatchAndScoring mode="scoring" />}
          {page === 'matches' && <MatchManagement onNavigate={setPage} />}
          {page === 'analytics' && <MatchAnalytics initialMatchId={selectedMatchId} />}
          {page === 'hawkeye' && <HawkEyeSuite />}
          {page === 'batsman' && <PlayerStudios mode="batsman" datasetGroup={datasetGroup} />}
          {page === 'bowler' && <PlayerStudios mode="bowler" datasetGroup={datasetGroup} />}
          {page === 'compare' && <PlayerComparison datasetGroup={datasetGroup} />}
          {page === 'xi' && <PlayingXILab />}
          {page === 'simulator' && <MatchSimulator />}
          {page === 'explorer' && <StatisticsExplorer datasetGroup={datasetGroup} onOpenMatch={openMatch} />}
        </main>
      </div>
    </div>
  );
}
