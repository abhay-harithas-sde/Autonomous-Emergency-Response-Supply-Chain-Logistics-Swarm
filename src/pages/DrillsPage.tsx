import React, { useEffect, useState } from 'react';
import { PortalNav } from '../components/PortalNav';
import { useAuth } from '../context/AuthContext';
import {
  Award,
  BrainCircuit,
  CalendarDays,
  CheckCircle2,
  Send,
  Sparkles,
  XCircle,
} from 'lucide-react';

interface DrillItem {
  id: string;
  scenarioId: string;
  title: string;
  dilemmaPrompt: string;
  constraints: string[];
  userResponse?: string;
  score?: number;
  resultTier?: string;
  feedback?: string;
  correctPoints?: string[];
  missingPoints?: string[];
  improvedResponse?: string;
  followUpQuestion?: string;
  evidenceCited?: string[];
  dimensionScores?: {
    triage: number;
    modal_matching: number;
    hazard_routing: number;
    clarity: number;
  } | null;
  status: 'pending' | 'evaluated';
  source: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
}

interface RecoveryPlan {
  source: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
  plan_title: string;
  total_days: number;
  milestones: {
    day: number;
    focus: string;
    task: string;
    priority_hub: string;
    success_metric: string;
  }[];
}

/** Tactical readiness drills, commander grading workbench, and multi-day recovery planner page. */
export const DrillsPage: React.FC = () => {
  const { apiFetch } = useAuth();

  const [difficulty, setDifficulty] = useState<'Standard' | 'Severe' | 'Catastrophic'>('Severe');
  const [drills, setDrills] = useState<DrillItem[]>([]);
  const [activeDrill, setActiveDrill] = useState<DrillItem | null>(null);
  const [responseText, setResponseText] = useState('');
  const [generatingDrill, setGeneratingDrill] = useState(false);
  const [evaluating, setEvaluating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [planDays, setPlanDays] = useState(5);
  const [recoveryPlan, setRecoveryPlan] = useState<RecoveryPlan | null>(null);
  const [loadingPlan, setLoadingPlan] = useState(false);

  useEffect(() => {
    apiFetch('/api/v1/drills')
      .then((r) => (r.ok ? r.json() : []))
      .then((list: DrillItem[]) => {
        setDrills(list);
        if (list.length > 0) setActiveDrill(list[0]);
      })
      .catch(() => undefined);
  }, [apiFetch]);

  const handleGenerateDrill = async () => {
    setGeneratingDrill(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/drills/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ difficulty }),
      });
      if (!res.ok) {
        setError('Could not generate drill');
        return;
      }
      const created = (await res.json()) as DrillItem;
      setDrills((prev) => [created, ...prev]);
      setActiveDrill(created);
      setResponseText('');
    } finally {
      setGeneratingDrill(false);
    }
  };

  const handleEvaluate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeDrill || responseText.trim().length < 10) {
      setError('Please write at least 10 characters outlining your tactical plan.');
      return;
    }
    setEvaluating(true);
    setError(null);
    try {
      const res = await apiFetch('/api/v1/drills/evaluate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ drillId: activeDrill.id, userResponse: responseText.trim() }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        setError(body.error ?? 'Evaluation failed');
        return;
      }
      const evaluated = (await res.json()) as DrillItem;
      setActiveDrill(evaluated);
      setDrills((prev) => prev.map((d) => (d.id === evaluated.id ? evaluated : d)));
    } finally {
      setEvaluating(false);
    }
  };

  const handleGeneratePlan = async () => {
    setLoadingPlan(true);
    try {
      const res = await apiFetch('/api/v1/missions/plan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ days: planDays }),
      });
      if (res.ok) {
        setRecoveryPlan((await res.json()) as RecoveryPlan);
      }
    } finally {
      setLoadingPlan(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PortalNav />
      <main id="main-content" tabIndex={-1} className="max-w-7xl mx-auto p-4 lg:p-6 grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Gemini Crisis Commander Drill & Evaluation */}
        <section className="lg:col-span-7 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-lg font-bold text-white flex items-center gap-2">
                  <BrainCircuit className="w-5 h-5 text-cyan-400" />
                  AI Crisis Commander Drill & Evaluation
                </h1>
                <p className="text-xs text-slate-400">
                  Test your disaster logistics judgment against live theater conditions; Core AI grades your response 0–10.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Select drill difficulty"
                  value={difficulty}
                  onChange={(e) =>
                    setDifficulty(e.target.value as 'Standard' | 'Severe' | 'Catastrophic')
                  }
                  className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
                >
                  <option value="Standard">Standard</option>
                  <option value="Severe">Severe</option>
                  <option value="Catastrophic">Catastrophic</option>
                </select>
                <button
                  onClick={handleGenerateDrill}
                  disabled={generatingDrill}
                  className="px-3.5 py-1.5 rounded-lg bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  {generatingDrill ? 'Generating...' : 'New Crisis Drill'}
                </button>
              </div>
            </div>

            {error && (
              <div className="p-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-rose-200 text-xs">
                {error}
              </div>
            )}

            {!activeDrill ? (
              <div className="p-8 rounded-xl bg-slate-950/70 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                Click <strong>New Crisis Drill</strong> to generate a scenario tailored to the active disaster theater.
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 rounded-xl bg-slate-950/90 border border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-cyan-200">{activeDrill.title}</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">
                      {activeDrill.source === 'GEMINI_AI' ? 'CORE AI' : 'SWARM ENGINE'}
                    </span>
                  </div>
                  <p className="text-xs text-slate-200 leading-relaxed">
                    {activeDrill.dilemmaPrompt}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {activeDrill.constraints.map((c, i) => (
                      <span
                        key={i}
                        className="px-2 py-0.5 rounded bg-amber-500/10 border border-amber-500/30 text-amber-200 text-[10px]"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                </div>

                {activeDrill.status === 'pending' ? (
                  <form onSubmit={handleEvaluate} className="space-y-2.5">
                    <textarea
                      rows={4}
                      value={responseText}
                      onChange={(e) => setResponseText(e.target.value)}
                      placeholder="Write your tactical dispatch plan (vehicle classes, cold-chain priority, detour routing, and contingency)..."
                      className="w-full bg-slate-950 border border-slate-700 rounded-xl p-3 text-xs text-slate-100"
                    />
                    <button
                      type="submit"
                      disabled={evaluating}
                      className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      {evaluating ? 'Evaluating Plan...' : 'Submit Plan for AI Evaluation'}
                    </button>
                  </form>
                ) : (
                  <div className="p-4 rounded-xl bg-slate-950/90 border border-emerald-500/40 space-y-3 text-xs">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 font-bold text-emerald-300 text-sm">
                        <Award className="w-4 h-4" />
                        Score: {activeDrill.score}/10 ({activeDrill.resultTier})
                      </div>
                      <span className="text-[10px] text-slate-400">Evaluated</span>
                    </div>
                    <p className="text-slate-200 leading-relaxed">{activeDrill.feedback}</p>

                    {activeDrill.dimensionScores && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                        {[
                          ['Triage (40%)', activeDrill.dimensionScores.triage],
                          ['Modal (25%)', activeDrill.dimensionScores.modal_matching],
                          ['Routing (25%)', activeDrill.dimensionScores.hazard_routing],
                          ['Clarity (10%)', activeDrill.dimensionScores.clarity],
                        ].map(([label, val]) => (
                          <div
                            key={String(label)}
                            className="p-2 rounded-lg bg-slate-900 border border-slate-800 text-center"
                          >
                            <div className="text-[10px] text-slate-400">{label}</div>
                            <div className="text-xs font-bold text-cyan-300">{val}/10</div>
                          </div>
                        ))}
                      </div>
                    )}

                    {activeDrill.evidenceCited && activeDrill.evidenceCited.length > 0 && (
                      <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800 space-y-1">
                        <div className="text-[10px] font-bold text-cyan-300 uppercase">
                          Evidence Cited Before Scoring
                        </div>
                        <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                          {activeDrill.evidenceCited.map((ev, i) => (
                            <li key={i}>{ev}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="p-2.5 rounded-lg bg-emerald-950/25 border border-emerald-500/25 space-y-1">
                        <div className="text-[10px] font-bold text-emerald-300 uppercase flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> Strengths
                        </div>
                        <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                          {(activeDrill.correctPoints ?? []).map((p, i) => (
                            <li key={i}>{p}</li>
                          ))}
                        </ul>
                      </div>
                      <div className="p-2.5 rounded-lg bg-rose-950/20 border border-rose-500/25 space-y-1">
                        <div className="text-[10px] font-bold text-rose-300 uppercase flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> Missed Points
                        </div>
                        <ul className="list-disc list-inside text-[11px] text-slate-300 space-y-0.5">
                          {(activeDrill.missingPoints ?? []).length > 0 ? (
                            activeDrill.missingPoints!.map((p, i) => <li key={i}>{p}</li>)
                          ) : (
                            <li>None — complete tactical coverage!</li>
                          )}
                        </ul>
                      </div>
                    </div>

                    {activeDrill.improvedResponse && (
                      <div className="p-2.5 rounded-lg bg-slate-900 border border-slate-800 space-y-1">
                        <div className="text-[10px] font-bold text-cyan-300 uppercase">
                          Model Commander Reference Plan
                        </div>
                        <p className="text-[11px] text-slate-300">{activeDrill.improvedResponse}</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {drills.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pt-1">
                {drills.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => setActiveDrill(d)}
                    className={`px-2.5 py-1 rounded-lg border text-[11px] whitespace-nowrap cursor-pointer ${
                      activeDrill?.id === d.id
                        ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                        : 'bg-slate-950 border-slate-800 text-slate-400'
                    }`}
                  >
                    {d.title.slice(0, 28)} {d.score ? `(${d.score}/10)` : ''}
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Right: Multi-Day Stabilization & Recovery Plan */}
        <section className="lg:col-span-5 space-y-4">
          <div className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <CalendarDays className="w-4 h-4 text-teal-400" />
                  Multi-Day Recovery Schedule
                </h2>
                <p className="text-xs text-slate-400">
                  Generates a structured day-by-day stabilization roadmap for the active theater.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Select recovery plan duration in days"
                value={planDays}
                onChange={(e) => setPlanDays(Number(e.target.value))}
                className="bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-100"
              >
                <option value={3}>3-Day Sprint</option>
                <option value={5}>5-Day Stabilization</option>
                <option value={7}>7-Day Full Recovery</option>
              </select>
              <button
                onClick={handleGeneratePlan}
                disabled={loadingPlan}
                className="flex-1 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-semibold cursor-pointer"
              >
                {loadingPlan ? 'Planning...' : 'Generate Recovery Plan'}
              </button>
            </div>

            {recoveryPlan && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-teal-200">{recoveryPlan.plan_title}</span>
                  <span className="text-[10px] font-mono text-slate-400">
                    {recoveryPlan.source === 'GEMINI_AI' ? 'CORE AI' : 'SWARM ENGINE'}
                  </span>
                </div>
                <div className="space-y-2 max-h-[460px] overflow-y-auto pr-1">
                  {recoveryPlan.milestones.map((m) => (
                    <div
                      key={m.day}
                      className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-cyan-300">
                          Day {m.day}: {m.focus}
                        </span>
                        <span className="text-[10px] text-slate-400">{m.priority_hub}</span>
                      </div>
                      <p className="text-slate-300 text-[11px]">{m.task}</p>
                      <div className="text-[10px] text-emerald-300">Target: {m.success_metric}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
};
