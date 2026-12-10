import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

/** Top-level React error boundary providing graceful fault recovery for the tactical dashboard. */
export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, message: error.message || 'Unexpected UI error' };
  }

  override render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-6 gap-4 text-center">
          <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-300">
            <AlertTriangle className="w-8 h-8" />
          </div>
          <h1 className="text-lg font-bold text-slate-100">
            PathWeave Tactical UI Recovered from Fault
          </h1>
          <p className="text-xs text-slate-400 max-w-md font-mono">{this.state.message}</p>
          <button
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center gap-2 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reload Command Center
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
