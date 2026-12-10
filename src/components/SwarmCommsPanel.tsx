import React, { useState } from 'react';
import { AgentId, PendingDecision, SwarmMessage } from '@shared/types';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  CloudRain,
  Cpu,
  Navigation,
  PackageCheck,
  ShieldCheck,
  Truck,
  XCircle,
} from 'lucide-react';

interface SwarmCommsPanelProps {
  messages: SwarmMessage[];
  pendingDecisions: PendingDecision[];
  onApproveDecision: (id: string) => void;
  onRejectDecision: (id: string) => void;
}

const AGENT_STYLE: Record<
  AgentId | 'OPERATOR',
  { label: string; badge: string; icon: React.ReactNode }
> = {
  'SENTINEL-WX': {
    label: 'SENTINEL-WX',
    badge: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
    icon: <CloudRain className="w-3 h-3" />,
  },
  'BROKER-INV': {
    label: 'BROKER-INV',
    badge: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
    icon: <PackageCheck className="w-3 h-3" />,
  },
  'PATHFINDER-NAV': {
    label: 'PATHFINDER-NAV',
    badge: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
    icon: <Navigation className="w-3 h-3" />,
  },
  'DISPATCH-FLT': {
    label: 'DISPATCH-FLT',
    badge: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
    icon: <Truck className="w-3 h-3" />,
  },
  'ORCHESTRATOR-CMD': {
    label: 'ORCHESTRATOR-CMD',
    badge: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/30',
    icon: <Cpu className="w-3 h-3" />,
  },
  OPERATOR: {
    label: 'OPERATOR',
    badge: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
    icon: <ShieldCheck className="w-3 h-3" />,
  },
};

/** Real-time agent message stream and supervised approval decision queue panel. */
export const SwarmCommsPanel: React.FC<SwarmCommsPanelProps> = ({
  messages,
  pendingDecisions,
  onApproveDecision,
  onRejectDecision,
}) => {
  const [filterAgent, setFilterAgent] = useState<AgentId | 'ALL'>('ALL');

  const filtered =
    filterAgent === 'ALL'
      ? messages
      : messages.filter((m) => m.from === filterAgent || m.to === filterAgent);

  return (
    <div className="flex flex-col h-full overflow-hidden">
      {/* Human-in-the-Loop Pending Approvals */}
      {pendingDecisions.length > 0 && (
        <div className="p-2.5 bg-amber-950/35 border-b border-amber-500/30 space-y-2 max-h-48 overflow-y-auto">
          <div className="text-[11px] font-semibold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
            <Bot className="w-3.5 h-3.5" />
            Supervised Dispatch Queue ({pendingDecisions.length})
          </div>
          {pendingDecisions.map((dec) => (
            <div
              key={dec.id}
              className="p-2.5 rounded-lg bg-slate-900/95 border border-amber-500/40 text-xs space-y-1.5"
            >
              <div className="font-semibold text-slate-100">{dec.title}</div>
              <div className="text-[11px] text-slate-300 leading-relaxed">{dec.description}</div>
              <div className="flex items-center gap-2 pt-1">
                <button
                  onClick={() => onApproveDecision(dec.id)}
                  className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Approve
                </button>
                <button
                  onClick={() => onRejectDecision(dec.id)}
                  className="px-2.5 py-1 rounded bg-slate-800 hover:bg-rose-600/80 text-slate-300 hover:text-white text-[11px] font-medium flex items-center gap-1 cursor-pointer"
                >
                  <XCircle className="w-3 h-3" />
                  Hold
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Agent Filter Bar */}
      <div className="flex items-center gap-1.5 px-3 py-2 border-b border-slate-800 bg-slate-900/50 overflow-x-auto">
        {(['ALL', 'ORCHESTRATOR-CMD', 'SENTINEL-WX', 'BROKER-INV', 'PATHFINDER-NAV', 'DISPATCH-FLT'] as const).map(
          (ag) => (
            <button
              key={ag}
              onClick={() => setFilterAgent(ag)}
              className={`px-2 py-0.5 rounded text-[10px] font-semibold whitespace-nowrap border transition cursor-pointer ${
                filterAgent === ag
                  ? 'bg-cyan-500/20 border-cyan-400/50 text-cyan-200'
                  : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-slate-200'
              }`}
            >
              {ag === 'ALL' ? 'All Agents' : ag.split('-')[0]}
            </button>
          )
        )}
      </div>

      {/* Live Swarm Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {filtered.map((m) => {
          const fromStyle = AGENT_STYLE[m.from];
          const borderAccent =
            m.severity === 'critical'
              ? 'border-l-rose-500 bg-rose-950/15'
              : m.severity === 'warning'
                ? 'border-l-amber-400 bg-amber-950/10'
                : m.severity === 'success'
                  ? 'border-l-emerald-400 bg-emerald-950/10'
                  : 'border-l-cyan-500/60 bg-slate-900/60';

          return (
            <div
              key={m.id}
              className={`rounded-lg border border-slate-800/90 border-l-2 p-2.5 text-xs ${borderAccent}`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[10px] font-semibold ${fromStyle.badge}`}
                  >
                    {fromStyle.icon}
                    {fromStyle.label}
                  </span>
                  <ArrowRight className="w-3 h-3 text-slate-500" />
                  <span className="text-[10px] font-mono text-slate-400">{m.to}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-500 shrink-0">
                  {m.timestamp}
                </span>
              </div>
              <div className="font-semibold text-slate-100 text-[12px]">{m.title}</div>
              <div className="text-slate-300 text-[11px] leading-relaxed mt-0.5">{m.detail}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
