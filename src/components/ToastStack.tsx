import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';

export interface ToastItem {
  id: string;
  kind: 'success' | 'warning' | 'info' | 'error';
  title: string;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

/** Non-intrusive notification stack announcing mission dispatches, syncs, and operator events. */
export const ToastStack: React.FC<ToastStackProps> = ({ toasts, onDismiss }) => {
  return (
    <div
      role="region"
      aria-live="polite"
      aria-label="Live command notifications"
      className="fixed bottom-4 right-4 z-[2500] flex flex-col gap-2 max-w-xs w-full pointer-events-none"
    >
      <AnimatePresence>
        {toasts.map((t) => {
          const style =
            t.kind === 'success'
              ? 'bg-emerald-950/90 border-emerald-500/45 text-emerald-100'
              : t.kind === 'warning'
                ? 'bg-amber-950/90 border-amber-500/45 text-amber-100'
                : t.kind === 'error'
                  ? 'bg-rose-950/90 border-rose-500/45 text-rose-100'
                  : 'bg-slate-900/95 border-cyan-500/45 text-slate-100';

          return (
            <motion.div
              key={t.id}
              role="status"
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 24, scale: 0.95 }}
              transition={{ duration: 0.2 }}
              className={`pointer-events-auto rounded-xl border backdrop-blur-md px-3 py-2.5 shadow-xl flex items-center justify-between gap-2 text-xs ${style}`}
            >
              <div className="flex items-center gap-2 min-w-0">
                {t.kind === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                ) : t.kind === 'warning' || t.kind === 'error' ? (
                  <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
                ) : (
                  <Info className="w-4 h-4 text-cyan-400 shrink-0" />
                )}
                <span className="font-medium truncate">{t.title}</span>
              </div>
              <button
                onClick={() => onDismiss(t.id)}
                className="text-slate-400 hover:text-white cursor-pointer"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
