import React from 'react';
import { Keyboard } from 'lucide-react';

interface ShortcutsModalProps {
  onClose: () => void;
}

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play / Pause live swarm simulation'],
  ['S', 'Advance simulation by +1 tick'],
  ['M', 'Switch Tactical Grid ↔ Live Geo Map'],
  ['K / ?', 'Toggle this keyboard shortcuts panel'],
];

/** Accessible modal displaying keyboard shortcuts for Command Center operations. */
export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ onClose }) => (
  <div className="fixed inset-0 z-[2200] flex items-center justify-center p-4">
    <button
      type="button"
      aria-label="Close keyboard shortcuts"
      onClick={onClose}
      className="fixed inset-0 bg-slate-950/75 backdrop-blur-sm cursor-default"
    />
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      className="relative z-10 w-full max-w-sm bg-slate-900 border border-slate-700 rounded-2xl p-4 space-y-3 text-xs shadow-2xl"
    >
      <div className="flex items-center justify-between">
        <span className="font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
          <Keyboard className="w-4 h-4" />
          Commander Shortcuts
        </span>
        <button
          onClick={onClose}
          aria-label="Close keyboard shortcuts"
          className="text-slate-400 hover:text-white cursor-pointer"
        >
          Close
        </button>
      </div>
      <div className="space-y-2">
        {SHORTCUTS.map(([key, desc]) => (
          <div key={key} className="flex items-center justify-between gap-3">
            <span className="text-slate-300">{desc}</span>
            <kbd className="px-2 py-0.5 rounded bg-slate-950 border border-slate-700 font-mono text-cyan-200">
              {key}
            </kbd>
          </div>
        ))}
      </div>
    </div>
  </div>
);
