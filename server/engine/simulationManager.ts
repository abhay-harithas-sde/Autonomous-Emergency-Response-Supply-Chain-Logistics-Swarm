import { ScenarioId } from '../../shared/types';
import { SwarmSimulationEngine } from './swarmEngine';
import { fetchOpenMeteoWeather } from './weatherIntegration';
import { fetchLiveSatelliteTelemetry } from './satelliteIntegration';
import { fetchNdmaSachetAlerts } from './geoNavIntegrations';
import {
  InMemorySimulationStore,
  type ManagedEngineEntry,
  type SimulationStore,
} from './simulationStore';

const IDLE_TTL_MS = 30 * 60 * 1000; // 30 minutes
const ACTIVE_TICK_WINDOW_MS = 5 * 60 * 1000; // advance ticks if accessed within 5 minutes
const REALTIME_TELEMETRY_REFRESH_MS = 60 * 1000; // auto-refresh live weather + satellite feeds every 60s
const MAX_CONCURRENT_SESSIONS = 40;

/** Manages per-user and shared simulation engine sessions, live telemetry refreshes, and checkpoints. */
export class SimulationManager {
  private store: SimulationStore;
  private defaultEngine = new SwarmSimulationEngine('coastal-cyclone');

  constructor(store?: SimulationStore) {
    this.store = store ?? new InMemorySimulationStore();
  }

  public getDefaultEngine(): SwarmSimulationEngine {
    return this.defaultEngine;
  }

  public getEngine(
    sessionKey: string,
    initialScenario: ScenarioId = 'coastal-cyclone'
  ): SwarmSimulationEngine {
    const now = Date.now();
    const existing = this.store.get(sessionKey);
    if (existing) {
      existing.lastAccessMs = now;
      return existing.engine;
    }

    if (this.store.size() >= MAX_CONCURRENT_SESSIONS) {
      this.evictOldest();
    }

    const engine = new SwarmSimulationEngine(initialScenario);
    const entry: ManagedEngineEntry = {
      engine,
      lastAccessMs: now,
      lastTelemetrySyncMs: now,
      lastCheckpointTick: 0,
      syncing: false,
    };
    this.store.set(sessionKey, entry);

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

    for (const [key, entry] of this.store.entries()) {
      const idleMs = now - entry.lastAccessMs;
      if (idleMs > IDLE_TTL_MS) {
        void this.store.saveCheckpoint(key, entry.engine.getState());
        this.store.delete(key);
        continue;
      }
      if (idleMs <= ACTIVE_TICK_WINDOW_MS) {
        entry.engine.advanceIfRunning();
        const st = entry.engine.getState();
        if (st.tick - entry.lastCheckpointTick >= 15) {
          entry.lastCheckpointTick = st.tick;
          void this.store.saveCheckpoint(key, st);
        }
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
    return this.store.size();
  }

  public async checkpointSession(sessionKey: string): Promise<boolean> {
    const entry = this.store.get(sessionKey);
    if (!entry) return false;
    await this.store.saveCheckpoint(sessionKey, entry.engine.getState());
    return true;
  }

  public async loadSavedCheckpoint(sessionKey: string) {
    return this.store.loadCheckpoint(sessionKey);
  }

  private evictOldest(): void {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;
    for (const [key, entry] of this.store.entries()) {
      if (entry.lastAccessMs < oldestTime) {
        oldestTime = entry.lastAccessMs;
        oldestKey = key;
      }
    }
    if (oldestKey) {
      const oldest = this.store.get(oldestKey);
      if (oldest) {
        void this.store.saveCheckpoint(oldestKey, oldest.engine.getState());
      }
      this.store.delete(oldestKey);
    }
  }
}
