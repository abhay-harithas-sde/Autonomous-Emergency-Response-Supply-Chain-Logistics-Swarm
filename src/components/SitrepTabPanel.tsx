import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { AgentId, SimulationState } from '@shared/types';
import { Activity, CloudLightning, KeyRound, Sparkles } from 'lucide-react';

interface StormForecastEntry {
  edgeId: string;
  from: string;
  to: string;
  etaTicks: number;
  projectedStatus: 'BLOCKED' | 'CAUTION';
  hazardName: string;
}

interface BriefingData {
  mode: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
  generatedAt: string;
  headline: string;
  summary: string;
  risks: string[];
  recommendations: string[];
  stormForecast?: StormForecastEntry[];
}

interface SitrepTabPanelProps {
  state: SimulationState;
}

/**
 * Displays live telemetry trend sparklines, multi-agent activity breakdown,
 * and interactive AI Commander SITREP briefing synthesis.
 */
export const SitrepTabPanel: React.FC<SitrepTabPanelProps> = ({ state }) => {
  const { apiFetch } = useAuth();
  const [question, setQuestion] = useState('');
  const [geminiKey, setGeminiKey] = useState('');
  const [showKeyInput, setShowKeyInput] = useState(false);
  const [briefing, setBriefing] = useState<BriefingData | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [liveForecast, setLiveForecast] = useState<StormForecastEntry[]>([]);

  useEffect(() => {
    apiFetch('/api/v1/storm-forecast?ticks=15')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.atRiskCorridors)) {
          setLiveForecast(data.atRiskCorridors as StormForecastEntry[]);
        }
      })
      .catch(() => undefined);
  }, [apiFetch, state.scenarioId, state.tick]);

  const handleGenerateBriefing = async () => {
    setLoadingBriefing(true);
    try {
      const res = await apiFetch('/api/v1/briefing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: question.trim() || undefined,
          apiKey: geminiKey.trim() || undefined,
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as BriefingData;
        setBriefing(data);
      }
    } finally {
      setLoadingBriefing(false);
    }
  };

  const maxAgentAction = Math.max(1, ...Object.values(state.metrics.agentActionsCount));
  const telemetry = state.telemetry;

  return (
    <div className="flex-1 overflow-y-auto p-3 space-y-4">
      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-slate-200 flex items-center gap-1.5">
            <Activity className="w-3.5 h-3.5 text-cyan-400" />
            Fulfillment &amp; Road Blockage Trend
          </span>
          <span className="text-[10px] text-slate-400">Last {telemetry.length} samples</span>
        </div>

        <svg
          viewBox="0 0 320 90"
          role="img"
          aria-label="Fulfillment percentage and blocked corridor percentage trend chart"
          className="w-full h-24 bg-slate-950/70 rounded-lg border border-slate-800/80"
        >
          <line x1="0" y1="45" x2="320" y2="45" stroke="#1e293b" strokeDasharray="3 3" />
          {telemetry.length > 1 && (
            <>
              <polyline
                fill="none"
                stroke="#22d3ee"
                strokeWidth="2"
                points={telemetry
                  .map((p, i) => {
                    const x = (i / Math.max(1, telemetry.length - 1)) * 310 + 5;
                    const y = 82 - (p.fulfillmentPct / 100) * 72;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
              <polyline
                fill="none"
                stroke="#f43f5e"
                strokeWidth="1.5"
                strokeDasharray="4 2"
                points={telemetry
                  .map((p, i) => {
                    const x = (i / Math.max(1, telemetry.length - 1)) * 310 + 5;
                    const y = 82 - (p.blockedRoadsPct / 100) * 72;
                    return `${x},${y}`;
                  })
                  .join(' ')}
              />
            </>
          )}
        </svg>
        <div className="flex items-center gap-4 text-[10px] text-slate-400">
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" /> Fulfillment % (
            {state.metrics.fulfillmentRatePct}%)
          </span>
          <span className="flex items-center gap-1">
            <span className="w-2.5 h-0.5 bg-rose-500 inline-block" /> Blocked Corridors %
          </span>
        </div>
      </div>

      {liveForecast.length > 0 && (
        <div className="p-3 rounded-xl bg-amber-950/25 border border-amber-500/35 space-y-1.5">
          <div className="text-[11px] font-semibold text-amber-300 flex items-center gap-1.5">
            <CloudLightning className="w-3.5 h-3.5" />
            Proactive 15-Tick Storm Corridor Watch ({liveForecast.length})
          </div>
          <div className="flex flex-wrap gap-1.5">
            {liveForecast.slice(0, 4).map((sf) => (
              <span
                key={sf.edgeId}
                className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 font-mono"
              >
                {sf.from}↔{sf.to} ({sf.projectedStatus} +{sf.etaTicks}t)
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
        <div className="text-xs font-semibold text-slate-200">Swarm Agent Activity Distribution</div>
        {(Object.keys(state.metrics.agentActionsCount) as AgentId[]).map((ag) => {
          const count = state.metrics.agentActionsCount[ag];
          const pct = Math.round((count / maxAgentAction) * 100);
          return (
            <div key={ag} className="space-y-0.5 text-[11px]">
              <div className="flex justify-between text-slate-300">
                <span className="font-mono">{ag}</span>
                <span className="text-slate-400">{count} decisions</span>
              </div>
              <div className="h-1.5 bg-slate-950 rounded-full overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-cyan-500 to-teal-400 rounded-full transition-all"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <div className="p-3 rounded-xl bg-slate-900/85 border border-cyan-500/30 space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-cyan-300 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5" />
            AI Commander SITREP
          </span>
          <button
            onClick={() => setShowKeyInput((v) => !v)}
            className="text-[10px] text-slate-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
          >
            <KeyRound className="w-3 h-3" />
            {geminiKey ? 'Custom AI Key Set' : 'Optional AI Key'}
          </button>
        </div>

        {showKeyInput && (
          <input
            type="password"
            aria-label="Optional session AI key"
            placeholder="Optional AI API key (session only)"
            value={geminiKey}
            onChange={(e) => setGeminiKey(e.target.value)}
            className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-[11px] text-slate-200"
          />
        )}

        <div className="flex gap-2">
          <input
            type="text"
            aria-label="Commander briefing question"
            placeholder="Ask commander (e.g. 'Which hospital is at risk?')"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
          />
          <button
            onClick={handleGenerateBriefing}
            disabled={loadingBriefing}
            className="px-3 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            {loadingBriefing ? 'Analyzing...' : 'Briefing'}
          </button>
        </div>

        {briefing && (
          <div className="p-2.5 rounded-lg bg-slate-950/90 border border-slate-800 space-y-2 text-xs">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-cyan-200">{briefing.headline}</span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-400">
                {briefing.mode === 'GEMINI_AI' ? 'CORE AI' : 'SWARM ENGINE'} • {briefing.generatedAt}
              </span>
            </div>
            <p className="text-slate-300 text-[11px] leading-relaxed">{briefing.summary}</p>
            {briefing.risks.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold text-rose-300 uppercase">Key Risks</div>
                <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                  {briefing.risks.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {briefing.recommendations.length > 0 && (
              <div>
                <div className="text-[10px] font-semibold text-emerald-300 uppercase">
                  Swarm Actions
                </div>
                <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                  {briefing.recommendations.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>
            )}
            {briefing.stormForecast && briefing.stormForecast.length > 0 && (
              <div className="pt-1 border-t border-slate-800/80 space-y-1">
                <div className="text-[10px] font-semibold text-amber-300 uppercase">
                  15-Tick Predictive Storm Watch
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {briefing.stormForecast.slice(0, 3).map((sf) => (
                    <span
                      key={sf.edgeId}
                      className="text-[10px] px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-200 font-mono"
                    >
                      {sf.from}↔{sf.to} ({sf.projectedStatus} +{sf.etaTicks}t)
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
