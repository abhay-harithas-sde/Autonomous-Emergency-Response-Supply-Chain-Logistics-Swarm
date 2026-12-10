import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { PortalNav } from '../components/PortalNav';
import { AdminCodeVault } from '../components/AdminCodeVault';
import { SCENARIO_CATALOG } from '@shared/scenarios';
import type { EffectiveAuthRank } from '@shared/types';
import { CheckCircle2, Crown, ShieldCheck } from 'lucide-react';

/** Commander agency onboarding, scenario preferences, and admin code vault management page. */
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
        setCanManageDemoCodes(Boolean(data.canManageDemoCodes));
        setIsHigherRankAdmin(Boolean(data.isHigherRankAdmin));
      })
      .catch(() => undefined);
  }, [apiFetch]);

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

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <PortalNav />
      <main id="main-content" tabIndex={-1} className="max-w-3xl mx-auto p-6 space-y-6">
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
        <AdminCodeVault
          rankRole={rankRole}
          canManageDemoCodes={canManageDemoCodes}
          isHigherRankAdmin={isHigherRankAdmin}
        />
      </main>
    </div>
  );
};
