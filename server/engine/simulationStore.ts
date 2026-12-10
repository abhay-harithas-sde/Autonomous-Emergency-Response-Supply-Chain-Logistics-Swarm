import type { ScenarioId, SimulationState } from '../../shared/types';
import { getSupabaseAdmin } from '../utils/supabaseAdmin';
import type { SwarmSimulationEngine } from './swarmEngine';

export interface ManagedEngineEntry {
  engine: SwarmSimulationEngine;
  lastAccessMs: number;
  lastTelemetrySyncMs: number;
  lastCheckpointTick: number;
  syncing: boolean;
}

export interface SimulationCheckpointRecord {
  userId: string;
  scenarioId: ScenarioId;
  tick: number;
  stateSnapshot: SimulationState;
  updatedAt: string;
}

export interface SimulationStore {
  get(key: string): ManagedEngineEntry | undefined;
  set(key: string, entry: ManagedEngineEntry): void;
  delete(key: string): void;
  entries(): IterableIterator<[string, ManagedEngineEntry]>;
  size(): number;
  saveCheckpoint(userId: string, state: SimulationState): Promise<void>;
  loadCheckpoint(userId: string): Promise<SimulationCheckpointRecord | null>;
}

/**
 * Default in-process session store with optional Supabase durable checkpoints
 * (`simulation_sessions`) so multi-worker/restart scenarios preserve theater state.
 */
export class InMemorySimulationStore implements SimulationStore {
  private sessions = new Map<string, ManagedEngineEntry>();
  private localCheckpoints = new Map<string, SimulationCheckpointRecord>();

  public get(key: string): ManagedEngineEntry | undefined {
    return this.sessions.get(key);
  }

  public set(key: string, entry: ManagedEngineEntry): void {
    this.sessions.set(key, entry);
  }

  public delete(key: string): void {
    this.sessions.delete(key);
  }

  public entries(): IterableIterator<[string, ManagedEngineEntry]> {
    return this.sessions.entries();
  }

  public size(): number {
    return this.sessions.size;
  }

  public async saveCheckpoint(userId: string, state: SimulationState): Promise<void> {
    const record: SimulationCheckpointRecord = {
      userId,
      scenarioId: state.scenarioId,
      tick: state.tick,
      stateSnapshot: structuredClone(state),
      updatedAt: new Date().toISOString(),
    };
    this.localCheckpoints.set(userId, record);

    const admin = getSupabaseAdmin();
    if (admin && process.env.VITEST !== 'true') {
      try {
        await admin.from('simulation_sessions').upsert(
          {
            user_id: userId,
            scenario_id: state.scenarioId,
            tick: state.tick,
            state_json: record.stateSnapshot,
            updated_at: record.updatedAt,
          },
          { onConflict: 'user_id' }
        );
      } catch {
        // Resilient: local checkpoint remains intact when DB table is unmigrated
      }
    }
  }

  public async loadCheckpoint(userId: string): Promise<SimulationCheckpointRecord | null> {
    const cached = this.localCheckpoints.get(userId);
    if (cached) return cached;

    const admin = getSupabaseAdmin();
    if (admin && process.env.VITEST !== 'true') {
      try {
        const { data } = await admin
          .from('simulation_sessions')
          .select('user_id,scenario_id,tick,state_json,updated_at')
          .eq('user_id', userId)
          .maybeSingle();
        if (data?.state_json) {
          const rec: SimulationCheckpointRecord = {
            userId: data.user_id as string,
            scenarioId: data.scenario_id as ScenarioId,
            tick: Number(data.tick ?? 0),
            stateSnapshot: data.state_json as SimulationState,
            updatedAt: String(data.updated_at ?? new Date().toISOString()),
          };
          this.localCheckpoints.set(userId, rec);
          return rec;
        }
      } catch {
        return null;
      }
    }
    return null;
  }
}
