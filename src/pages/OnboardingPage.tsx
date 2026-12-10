import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PortalNav } from '../components/PortalNav';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import type { CommanderRank, DemoAccessCodeSummary, EffectiveAuthRank } from '@shared/types';
import {
  Ban,
  CheckCircle2,
  Copy,
  Crown,
  KeyRound,
  Lock,
  PlusCircle,
  ShieldCheck,
  UserCog,
} from 'lucide-react';

export const OnboardingPage: React.FC<{ isProfilePage?: boolean }> = ({
  isProfilePage = false,
}) => {
  const { user, apiFetch } = useAuth();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName ?? 'Field Commander');
  const [agency, setAgency] = useState('National Disaster Logistics Corps');
  const [experienceLevel, setExperienceLevel] = useState('Senior Coordinator');
  const [preferredScenario, setPreferredScenario] = useState('coastal-cyclone');
  const [defaultAutonomyMode, setDefaultAutonomyMode] = useState<'AUTONOMOUS' | 'SUPERVISED'>(
    'AUTONOMOUS'
  );
  const [alertThresholdHours, setAlertThresholdHours] = useState(3.0);
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  // Admin Rank & Secret Auth Code State
  const [rankRole, setRankRole] = useState<EffectiveAuthRank>(
    user?.rankRole ?? 'FIELD_OFFICER'
  );
  const [canManageDemoCodes, setCanManageDemoCodes] = useState(false);
  const [isHigherRankAdmin, setIsHigherRankAdmin] = useState(false);
  const [demoCodes, setDemoCodes] = useState<DemoAccessCodeSummary[]>([]);
  const [codeLabel, setCodeLabel] = useState('Hackathon Evaluator Pass');
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [maxUses, setMaxUses] = useState(10);
  const [generatingCode, setGeneratingCode] = useState(false);
  const [freshSecretCode, setFreshSecretCode] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Higher-Rank Admin (SUPREME_COMMANDER) rank promotion form
  const [targetEmail, setTargetEmail] = useState('');
  const [targetRank, setTargetRank] = useState<CommanderRank>('ADMIN');
  const [rankMsg, setRankMsg] = useState<string | null>(null);

  const loadAdminCodes = useCallback(async () => {
    const res = await apiFetch('/api/v1/admin/demo-codes');
    if (res.ok) {
      const data = (await res.json()) as { codes?: DemoAccessCodeSummary[] };
      setDemoCodes(data.codes ?? []);
    }
  }, [apiFetch]);

  useEffect(() => {
    apiFetch('/api/v1/profile')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        if (data.fullName) setFullName(data.fullName);
        if (data.agency) setAgency(data.agency);
        if (data.experienceLevel) setExperienceLevel(data.experienceLevel);
        if (data.preferredScenario) setPreferredScenario(data.preferredScenario);
        if (data.defaultAutonomyMode) setDefaultAutonomyMode(data.defaultAutonomyMode);
        if (typeof data.alertThresholdHours === 'number') {
          setAlertThresholdHours(data.alertThresholdHours);
        }
        if (data.rankRole) setRankRole(data.rankRole);
        const canManage = Boolean(data.canManageDemoCodes);
        setCanManageDemoCodes(canManage);
        setIsHigherRankAdmin(Boolean(data.isHigherRankAdmin));
        if (canManage) {
          void loadAdminCodes();
        }
      })
      .catch(() => undefined);
  }, [apiFetch, loadAdminCodes]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSavedNotice(false);
    try {
      const res = await apiFetch('/api/v1/profile', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName,
          agency,
          experienceLevel,
          preferredScenario,
          defaultAutonomyMode,
          alertThresholdHours,
          onboardingCompleted: true,
        }),
      });
      if (res.ok) {
        setSavedNotice(true);
        if (!isProfilePage) {
          await apiFetch('/api/v1/scenario', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ scenarioId: preferredScenario }),
          });
          await apiFetch('/api/v1/control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ autonomyMode: defaultAutonomyMode }),
          });
          navigate('/dashboard');
        }
      }
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminError(null);
    setFreshSecretCode(null);
    setGeneratingCode(true);
    try {
      const res = await apiFetch('/api/v1/admin/demo-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: codeLabel, expiresInHours, maxUses }),
      });
      const data = (await res.json()) as {
        secretCode?: string;
        record?: DemoAccessCodeSummary;
        error?: string;
      };
      if (!res.ok || !data.secretCode || !data.record) {
        setAdminError(data.error ?? 'Failed to generate secret auth code');
        return;
      }
      setFreshSecretCode(data.secretCode);
      setDemoCodes((prev) => [data.record!, ...prev]);
    } finally {
      setGeneratingCode(false);
    }
  };

  const handleRevokeCode = async (id: string) => {
    const res = await apiFetch(`/api/v1/admin/demo-codes/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setDemoCodes((prev) => prev.map((c) => (c.id === id ? { ...c, revoked: true } : c)));
    }
  };

  const handleCopySecret = () => {
    if (!freshSecretCode) return;
    void navigator.clipboard?.writeText(freshSecretCode);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleRankUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setRankMsg(null);
    setAdminError(null);
    const res = await apiFetch('/api/v1/admin/ranks', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetEmail, rankRole: targetRank }),
    });
    const data = (await res.json()) as { ok?: boolean; error?: string };
    if (!res.ok) {
      setAdminError(data.error ?? 'Failed to update commander rank');
      return;
    }
    setRankMsg(`Updated ${targetEmail} to ${targetRank}.`);
    setTargetEmail('');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PortalNav />
      <main className="max-w-3xl mx-auto p-6 space-y-6">
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-5 shadow-xl">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-cyan-500/15 border border-cyan-500/35 text-cyan-300">
                <ShieldCheck className="w-5 h-5" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-white">
                  {isProfilePage ? 'Commander Profile & Swarm Preferences' : 'Commander Onboarding'}
                </h1>
                <p className="text-xs text-slate-400">
                  Configure your agency credentials, preferred disaster theater, and swarm autonomy defaults.
                </p>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-slate-950 border border-cyan-500/40 text-cyan-300 text-xs font-mono flex items-center gap-1.5">
              <Crown className="w-3.5 h-3.5 text-amber-400" />
              Rank: {rankRole}
            </span>
          </div>

          {savedNotice && (
            <div className="p-3 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4" />
              Profile preferences saved!
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-300 font-medium">Commander Name</span>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </label>

              <label className="block">
                <span className="text-slate-300 font-medium">Agency / Organization</span>
                <input
                  type="text"
                  required
                  value={agency}
                  onChange={(e) => setAgency(e.target.value)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-300 font-medium">Command Level</span>
                <select
                  value={experienceLevel}
                  onChange={(e) => setExperienceLevel(e.target.value)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="Trainee Coordinator">Trainee Coordinator</option>
                  <option value="Field Officer">Field Officer</option>
                  <option value="Senior Coordinator">Senior Coordinator</option>
                  <option value="Swarm Director">Swarm Director</option>
                </select>
              </label>

              <label className="block">
                <span className="text-slate-300 font-medium">Preferred Disaster Theater</span>
                <select
                  value={preferredScenario}
                  onChange={(e) => setPreferredScenario(e.target.value)}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  {SCENARIO_CATALOG.map((sc) => (
                    <option key={sc.id} value={sc.id}>
                      {sc.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="text-slate-300 font-medium">Default Swarm Autonomy</span>
                <select
                  value={defaultAutonomyMode}
                  onChange={(e) =>
                    setDefaultAutonomyMode(e.target.value as 'AUTONOMOUS' | 'SUPERVISED')
                  }
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                >
                  <option value="AUTONOMOUS">Full Autonomous Dispatch</option>
                  <option value="SUPERVISED">Supervised (Human-in-the-Loop)</option>
                </select>
              </label>

              <label className="block">
                <span className="text-slate-300 font-medium">Critical Reserve Alert (Hours)</span>
                <input
                  type="number"
                  step="0.5"
                  min={0.5}
                  max={24}
                  value={alertThresholdHours}
                  onChange={(e) => setAlertThresholdHours(Number(e.target.value))}
                  className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full py-2.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold cursor-pointer transition"
            >
              {saving
                ? 'Saving Configuration...'
                : isProfilePage
                  ? 'Save Profile Settings'
                  : 'Complete Setup & Enter Command Center'}
            </button>
          </form>
        </div>

        {/* Admin & Higher-Rank Admin Secret Auth Code Vault */}
        <div className="p-6 rounded-2xl bg-slate-900/80 border border-slate-800 space-y-4 shadow-xl">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-300">
                <KeyRound className="w-4 h-4" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-white">
                  Instant Demo Commander Secret Auth Codes
                </h2>
                <p className="text-xs text-slate-400">
                  Only <span className="text-amber-300 font-mono">ADMIN</span> and{' '}
                  <span className="text-amber-300 font-mono">SUPREME_COMMANDER</span> ranks can
                  issue or revoke demo access codes.
                </p>
              </div>
            </div>
          </div>

          {!canManageDemoCodes ? (
            <div className="p-4 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-400 flex items-center gap-2.5">
              <Lock className="w-4 h-4 text-slate-500 shrink-0" />
              <span>
                Your current clearance (<strong className="text-slate-200">{rankRole}</strong>) does
                not permit generating Instant Demo Commander secret auth codes. Request Admin or
                Higher-Rank Admin elevation if needed.
              </span>
            </div>
          ) : (
            <div className="space-y-4">
              {adminError && (
                <div className="p-3 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs">
                  {adminError}
                </div>
              )}

              <form onSubmit={handleGenerateCode} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 text-xs">
                <label className="sm:col-span-2 block">
                  <span className="text-slate-300 font-medium">Pass Label</span>
                  <input
                    type="text"
                    required
                    value={codeLabel}
                    onChange={(e) => setCodeLabel(e.target.value)}
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-300 font-medium">Expires (Hours)</span>
                  <input
                    type="number"
                    min={1}
                    max={720}
                    value={expiresInHours}
                    onChange={(e) => setExpiresInHours(Number(e.target.value))}
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-300 font-medium">Max Uses</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={maxUses}
                    onChange={(e) => setMaxUses(Number(e.target.value))}
                    className="mt-1 w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                  />
                </label>
                <button
                  type="submit"
                  disabled={generatingCode}
                  className="sm:col-span-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-slate-950 font-bold flex items-center justify-center gap-2 cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  {generatingCode ? 'Generating Secret Code...' : 'Generate Secret Auth Code'}
                </button>
              </form>

              {freshSecretCode && (
                <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 space-y-2">
                  <div className="text-xs font-semibold text-emerald-200">
                    Secret Auth Code Generated (copy now — stored as SHA-256 hash only):
                  </div>
                  <div className="flex items-center justify-between gap-2 bg-slate-950 border border-emerald-500/40 rounded-lg px-3 py-2">
                    <code className="text-sm font-mono font-bold text-emerald-300 select-all">
                      {freshSecretCode}
                    </code>
                    <button
                      type="button"
                      onClick={handleCopySecret}
                      className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                      {copiedCode ? 'Copied!' : 'Copy'}
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Issued Secret Codes ({demoCodes.length})
                </div>
                {demoCodes.length === 0 ? (
                  <div className="text-xs text-slate-500 italic">No secret auth codes generated yet.</div>
                ) : (
                  <div className="space-y-2">
                    {demoCodes.map((c) => (
                      <div
                        key={c.id}
                        className="p-3 rounded-xl bg-slate-950/90 border border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                      >
                        <div>
                          <div className="font-mono font-bold text-slate-100">
                            {c.codePrefix}{' '}
                            <span className="text-cyan-300 font-sans font-medium ml-1.5">
                              {c.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-400">
                            Issued by {c.createdByEmail} ({c.createdByRank}) • Uses {c.usesCount}/
                            {c.maxUses} • Expires {new Date(c.expiresAt).toLocaleString()}
                          </div>
                        </div>
                        {c.revoked ? (
                          <span className="px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 text-[11px] font-semibold">
                            Revoked
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => void handleRevokeCode(c.id)}
                            className="px-2.5 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 border border-rose-500/40 text-rose-200 text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3 h-3" />
                            Revoke
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {isHigherRankAdmin && (
                <form
                  onSubmit={handleRankUpdate}
                  className="pt-4 border-t border-slate-800 space-y-2.5 text-xs"
                >
                  <div className="font-semibold text-amber-300 flex items-center gap-1.5">
                    <UserCog className="w-4 h-4" />
                    Higher-Rank Admin: Assign Commander Rank Role
                  </div>
                  {rankMsg && (
                    <div className="p-2 rounded bg-emerald-500/15 border border-emerald-500/40 text-emerald-200">
                      {rankMsg}
                    </div>
                  )}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="email"
                      required
                      value={targetEmail}
                      onChange={(e) => setTargetEmail(e.target.value)}
                      placeholder="commander@agency.org"
                      className="sm:col-span-2 bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                    />
                    <select
                      value={targetRank}
                      onChange={(e) => setTargetRank(e.target.value as CommanderRank)}
                      className="bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-slate-100"
                    >
                      <option value="FIELD_OFFICER">FIELD_OFFICER</option>
                      <option value="SENIOR_COORDINATOR">SENIOR_COORDINATOR</option>
                      <option value="ADMIN">ADMIN</option>
                      <option value="SUPREME_COMMANDER">SUPREME_COMMANDER</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-amber-200 font-semibold cursor-pointer"
                  >
                    Update Commander Rank
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </main>
    </div>
  );
};
