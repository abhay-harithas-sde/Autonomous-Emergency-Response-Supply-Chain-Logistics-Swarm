import { ScenarioId } from '../../shared/types';
import { SwarmSimulationEngine } from './swarmEngine';
import { fetchOpenMeteoWeather } from './weatherIntegration';
import { fetchLiveSatelliteTelemetry } from './satelliteIntegration';
import { fetchNdmaSachetAlerts } from './geoNavIntegrations';

interface ManagedEngineEntry {
  engine: SwarmSimulationEngine;
  lastAccessMs: number;
  lastTelemetrySyncMs: number;
  syncing: boolean;
}

const IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const ACTIVE_TICK_WINDOW_MS = 5 * 60 * 1000; // advance ticks if accessed within 5 minutes
const REALTIME_TELEMETRY_REFRESH_MS = 60 * 1000; // auto-refresh live weather + satellite feeds every 60s
const MAX_CONCURRENT_SESSIONS = 40;

export class SimulationManager {
  private sessions = new Map<string, ManagedEngineEntry>();
  private defaultEngine = new SwarmSimulationEngine('coastal-cyclone');

  public getDefaultEngine(): SwarmSimulationEngine {
    return this.defaultEngine;
  }

  public getEngine(
    sessionKey: string,
    initialScenario: ScenarioId = 'coastal-cyclone'
  ): SwarmSimulationEngine {
    const now = Date.now();
    const existing = this.sessions.get(sessionKey);
    if (existing) {
      existing.lastAccessMs = now;
      return existing.engine;
    }

    if (this.sessions.size >= MAX_CONCURRENT_SESSIONS) {
      this.evictOldest();
    }

    const engine = new SwarmSimulationEngine(initialScenario);
    const entry: ManagedEngineEntry = {
      engine,
      lastAccessMs: now,
      lastTelemetrySyncMs: now,
      syncing: false,
    };
    this.sessions.set(sessionKey, entry);

    if (process.env.VITEST !== 'true') {
      void this.refreshTelemetryForEntry(entry, false);
    }

    return engine;
  }

  public async refreshTelemetryForEngine(
    engine: SwarmSimulationEngine,
    announce = true
  ): Promise<void> {
    const anchor = engine.getState().geoAnchor;
    const weather = await fetchOpenMeteoWeather(anchor);
    engine.applyLiveWeather(weather, announce);
    const [sat, indiaGov] = await Promise.all([
      fetchLiveSatelliteTelemetry(anchor, weather),
      fetchNdmaSachetAlerts(anchor),
    ]);
    engine.applyLiveSatellite(sat, announce);
    engine.applyIndiaGovAlerts(indiaGov, announce);
  }

  private async refreshTelemetryForEntry(
    entry: ManagedEngineEntry,
    announce: boolean
  ): Promise<void> {
    if (entry.syncing) return;
    entry.syncing = true;
    try {
      await this.refreshTelemetryForEngine(entry.engine, announce);
      entry.lastTelemetrySyncMs = Date.now();
    } catch {
      // fallback already handled cleanly inside integration services
    } finally {
      entry.syncing = false;
    }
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
        if (
          process.env.VITEST !== 'true' &&
          now - entry.lastTelemetrySyncMs >= REALTIME_TELEMETRY_REFRESH_MS
        ) {
          void this.refreshTelemetryForEntry(entry, false);
        }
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
