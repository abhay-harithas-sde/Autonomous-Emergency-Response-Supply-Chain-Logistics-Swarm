import React, { useEffect, useState } from 'react';
import { ReplayFrame } from '@shared/types';
import { useAuth } from '../context/AuthContext';
import { History, Pause, Play, X } from 'lucide-react';

interface ReplayBarProps {
  onSelectFrame: (frame: ReplayFrame | null) => void;
  onClose: () => void;
}

/** Timeline scrubber and playback bar for inspecting recorded historical swarm telemetry frames. */
export const ReplayBar: React.FC<ReplayBarProps> = ({ onSelectFrame, onClose }) => {
  const { apiFetch } = useAuth();
  const [frames, setFrames] = useState<ReplayFrame[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    apiFetch('/api/v1/replay')
      .then((r) => (r.ok ? r.json() : { frames: [] }))
      .then((data: { frames?: ReplayFrame[] }) => {
        const list = data.frames ?? [];
        setFrames(list);
        if (list.length > 0) {
          const last = list.length - 1;
          setIndex(last);
          onSelectFrame(list[last]);
        }
      })
      .catch(() => undefined);
    return () => onSelectFrame(null);
  }, [apiFetch, onSelectFrame]);

  useEffect(() => {
    if (!playing || frames.length <= 1) return;
    const id = window.setInterval(() => {
      setIndex((prev) => {
        const next = prev >= frames.length - 1 ? 0 : prev + 1;
        onSelectFrame(frames[next]);
        return next;
      });
    }, 550);
    return () => window.clearInterval(id);
  }, [playing, frames, onSelectFrame]);

  const current = frames[index];

  return (
    <div className="shrink-0 bg-violet-950/35 border-b border-violet-500/40 px-3 lg:px-4 py-2 flex flex-wrap items-center justify-between gap-3 text-xs">
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-violet-500/20 border border-violet-400/40 text-violet-200 font-semibold">
          <History className="w-3.5 h-3.5" />
          Replay Mode
        </span>
        {current && (
          <span className="font-mono text-slate-200">
            {current.simTimeLabel} • {current.fulfillmentPct}% fulfilled • {current.blockedEdges}{' '}
            blocked — <span className="text-violet-200">{current.headlineEvent}</span>
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-1 max-w-md">
        <button
          onClick={() => setPlaying((p) => !p)}
          className="p-1.5 rounded bg-violet-600 hover:bg-violet-500 text-white cursor-pointer"
          title={playing ? 'Pause Replay' : 'Play Replay'}
        >
          {playing ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
        </button>
        <input
          type="range"
          min={0}
          max={Math.max(0, frames.length - 1)}
          value={index}
          onChange={(e) => {
            const idx = Number(e.target.value);
            setIndex(idx);
            onSelectFrame(frames[idx] ?? null);
          }}
          className="flex-1 accent-violet-400 cursor-pointer"
          aria-label="Timeline Replay Scrubber"
        />
        <span className="text-[10px] font-mono text-slate-300 shrink-0">
          {frames.length > 0 ? `${index + 1}/${frames.length}` : '0/0'}
        </span>
        <button
          onClick={() => {
            onSelectFrame(null);
            onClose();
          }}
          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
        >
          <X className="w-3 h-3" />
          Exit Replay
        </button>
      </div>
    </div>
  );
};
