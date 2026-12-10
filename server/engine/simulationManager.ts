import { ScenarioId } from '../../shared/types';
import { SwarmSimulationEngine } from './swarmEngine';
import { fetchOpenMeteoWeather } from './weatherIntegration';

interface ManagedEngineEntry {
  engine: SwarmSimulationEngine;
  lastAccessMs: number;
}

const IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const ACTIVE_TICK_WINDOW_MS = 5 * 60 * 1000; // advance ticks if accessed within 5 minutes
const MAX_CONCURRENT_SESSIONS = 40;

export class SimulationManager {
  private sessions = new Map<string, ManagedEngineEntry>();
  private defaultEngine = new SwarmSimulationEngine('coastal-cyclone');

  public getDefaultEngine(): SwarmSimulationEngine {
    return this.defaultEngine;
  }

  public getEngine(sessionKey: string, initialScenario: ScenarioId = 'coastal-cyclone'): SwarmSimulationEngine {
    const now = Date.now();
    const existing = this.sessions.get(sessionKey);
    if (existing) {
      existing.lastAccessMs = now;
      return existing.engine;
    }

    // Evict expired or oldest idle session to keep memory bounded
    if (this.sessions.size >= MAX_CONCURRENT_SESSIONS) {
      this.evictOldest();
    }

    const engine = new SwarmSimulationEngine(initialScenario);
    if (process.env.VITEST !== 'true') {
      fetchOpenMeteoWeather(engine.getState().geoAnchor)
        .then((wx) => engine.applyLiveWeather(wx))
        .catch(() => undefined);
    }

    this.sessions.set(sessionKey, { engine, lastAccessMs: now });
    return engine;
  }

  public tickActiveSessions(): void {
    const now = Date.now();
    this.defaultEngine.advanceIfRunning();

    for (const [key, entry] of this.sessions.entries()) {
      const idleMs = now - entry.lastAccessMs;
      if (idleMs > IDLE_TTL_MS) {
        this.sessions.delete(key);
        continue;
      }
      if (idleMs <= ACTIVE_TICK_WINDOW_MS) {
        entry.engine.advanceIfRunning();
      }
    }
  }

  public getActiveCount(): number {
    return this.sessions.size;
  }

  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of this.sessions.entries()) {
      if (entry.lastAccessMs < oldestTime) {
        oldestTime = entry.lastAccessMs;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      this.sessions.delete(oldestKey);
    }
  }
}
