import { useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type { SimulationState } from '@shared/types';
import { applySimulationStreamPayload, type SimulationDeltaPayload } from '../components/sseDelta';
import { playTacticalTone } from '../utils/audioAlerts';

/**
 * Connects to /api/v1/stream via SSE with delta frame merging, automatic polling fallback,
 * and offline sessionStorage hydration.
 */
export function useSimulationStream(
  accessToken: string | null,
  apiFetch: (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>,
  audioRef: MutableRefObject<boolean>
): {
  state: SimulationState | null;
  setState: Dispatch<SetStateAction<SimulationState | null>>;
  connected: boolean;
} {
  const [state, setState] = useState<SimulationState | null>(null);
  const [connected, setConnected] = useState(false);
  const lastMsgIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!accessToken) return;
    let es: EventSource | null = null;
    let pollTimer: number | null = null;

    const connectSSE = () => {
      es = new EventSource(`/api/v1/stream?token=${encodeURIComponent(accessToken)}`);
      es.onopen = () => setConnected(true);
      es.onmessage = (ev) => {
        try {
          const raw = JSON.parse(ev.data) as SimulationState | SimulationDeltaPayload;
          setState((prev) => {
            const next = applySimulationStreamPayload(prev, raw);
            if (!next) return prev;
            const topMsg = next.messages[0];
            if (topMsg && topMsg.id !== lastMsgIdRef.current) {
              lastMsgIdRef.current = topMsg.id;
              if (audioRef.current) {
                if (topMsg.severity === 'critical') playTacticalTone('CRITICAL');
                else if (topMsg.type === 'REROUTE_EXEC') playTacticalTone('REROUTE');
                else if (topMsg.severity === 'success') playTacticalTone('DELIVERED');
              }
            }
            try {
              sessionStorage.setItem('pathweave_cached_state', JSON.stringify(next));
            } catch {
              // Ignore quota errors cleanly
            }
            return next;
          });
          setConnected(true);
        } catch {
          // ignore malformed heartbeat
        }
      };
      es.onerror = () => {
        setConnected(false);
        es?.close();
        if (!pollTimer) {
          pollTimer = window.setInterval(async () => {
            try {
              const r = await apiFetch('/api/v1/state');
              if (r.ok) {
                setState((await r.json()) as SimulationState);
                setConnected(true);
              }
            } catch {
              setConnected(false);
            }
          }, 2000);
        }
      };
    };

    apiFetch('/api/v1/state')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data) setState(data as SimulationState);
      })
      .catch(() => {
        try {
          const cached = sessionStorage.getItem('pathweave_cached_state');
          if (cached) setState(JSON.parse(cached) as SimulationState);
        } catch {
          // ignore storage unavailability
        }
      });

    connectSSE();

    return () => {
      es?.close();
      if (pollTimer) window.clearInterval(pollTimer);
    };
  }, [apiFetch, accessToken, audioRef]);

  return { state, setState, connected };
}
