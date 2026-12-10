import React from 'react';
import { Landmark, ShieldCheck } from 'lucide-react';

/** Official government-grade classification and audit status banner displayed across views. */
export const GovBanner: React.FC = () => {
  return (
    <div className="gov-official-bar w-full border-b px-4 lg:px-10 py-1.5 text-[11px] flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2 font-medium tracking-wide">
        <Landmark className="w-3.5 h-3.5 shrink-0 gov-seal-icon" />
        <span>
          OFFICIAL EMERGENCY LOGISTICS &amp; DISASTER COORDINATION PORTAL
        </span>
      </div>
      <div className="flex items-center gap-3 font-mono text-[10px] opacity-90">
        <span className="inline-flex items-center gap-1">
          <ShieldCheck className="w-3 h-3 text-emerald-400" />
          ENCRYPTED • AUDIT-LOGGED • AUTHORIZED ACCESS ONLY
        </span>
      </div>
    </div>
  );
};
