import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { GitBranch, ShieldCheck } from 'lucide-react';

interface HandoffProposal {
  id: string;
  fromTitle: string;
  toHubName: string;
  assetType: string;
  recommendedUnits: string;
  estimatedTransitMin: number;
}

/** Displays live SHA-256 audit ledger verification and mutual-aid handoffs. */
export const FederationStatusCard: React.FC = () => {
  const { apiFetch } = useAuth();
  const [ledgerValid, setLedgerValid] = useState<boolean | null>(null);
  const [checkedCount, setCheckedCount] = useState(0);
  const [headHash, setHeadHash] = useState('');
  const [handoffs, setHandoffs] = useState<HandoffProposal[]>([]);

  useEffect(() => {
    Promise.all([
      apiFetch('/api/v1/audit/verify').then((r) => (r.ok ? r.json() : null)),
      apiFetch('/api/v1/federation/handoffs').then((r) => (r.ok ? r.json() : null)),
    ])
      .then(([auditData, fedData]) => {
        if (auditData?.verification) {
          setLedgerValid(Boolean(auditData.verification.valid));
          setCheckedCount(Number(auditData.verification.checkedCount ?? 0));
          setHeadHash(String(auditData.verification.headHash ?? ''));
        }
        if (Array.isArray(fedData?.proposals)) {
          setHandoffs(fedData.proposals as HandoffProposal[]);
        }
      })
      .catch(() => undefined);
  }, [apiFetch]);

  return (
    <div className="p-3 rounded-xl bg-slate-900/85 border border-slate-800 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-teal-300 uppercase tracking-wider flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5" />
          Audit Ledger &amp; Federation Mesh
        </span>
        {ledgerValid !== null && (
          <span
            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
              ledgerValid
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-rose-500/15 border-rose-500/30 text-rose-300'
            }`}
          >
            {ledgerValid ? `SHA-256 VERIFIED (${checkedCount})` : 'CHAIN ALERT'}
          </span>
        )}
      </div>

      {headHash && (
        <div className="text-[10px] font-mono text-slate-400 truncate">
          Head Hash: {headHash.slice(0, 24)}...
        </div>
      )}

      {handoffs.length > 0 && (
        <div className="space-y-1 pt-1 border-t border-slate-800/70">
          <div className="text-[10px] font-semibold text-cyan-300 flex items-center gap-1">
            <GitBranch className="w-3 h-3" />
            Mutual-Aid Handoff Staging
          </div>
          {handoffs.slice(0, 2).map((h) => (
            <div
              key={h.id}
              className="text-[10px] bg-slate-950/80 border border-slate-800 rounded px-2 py-1 text-slate-300"
            >
              <span className="text-cyan-200 font-semibold">{h.fromTitle.split('//')[0]}</span> →{' '}
              {h.toHubName}: {h.recommendedUnits} via {h.assetType.replace('_', ' ')} (~
              {h.estimatedTransitMin}m)
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
