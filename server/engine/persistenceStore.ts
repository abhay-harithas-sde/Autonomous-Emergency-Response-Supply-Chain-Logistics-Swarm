import crypto from 'crypto';
import { getSupabaseForUser } from '../utils/supabaseAdmin';
import { SimulationState } from '../../shared/types';
import type {
  CommanderDrillRecord,
  CommanderProfile,
  MissionNoteRecord,
  SavedMissionRecord,
} from './persistenceTypes';
import {
  mapDrillRow,
  mapMissionRow,
  mapNoteRow,
  mapProfileRow,
  type SupabaseDrillRow,
  type SupabaseMissionRow,
  type SupabaseNoteRow,
  type SupabaseProfileRow,
} from './persistenceMappers';

export type {
  CommanderDrillRecord,
  CommanderProfile,
  MissionNoteRecord,
  SavedMissionRecord,
};

class HybridPersistenceStore {
  private profiles = new Map<string, CommanderProfile>();
  private missions: SavedMissionRecord[] = [];
  private drills: CommanderDrillRecord[] = [];
  private notes: MissionNoteRecord[] = [];

  public async getProfile(
    userId: string,
    email: string,
    accessToken?: string
  ): Promise<CommanderProfile> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb.from('profiles').select('*').eq('id', userId).maybeSingle();
      if (data) {
        return mapProfileRow(data as SupabaseProfileRow, email);
      }
    }

    const existing = this.profiles.get(userId);
    if (existing) return existing;

    const fresh: CommanderProfile = {
      id: userId,
      fullName: 'Field Commander',
      email,
      agency: 'Emergency Response Ops',
      experienceLevel: 'Senior Coordinator',
      preferredScenario: 'coastal-cyclone',
      defaultAutonomyMode: 'AUTONOMOUS',
      alertThresholdHours: 3.0,
      onboardingCompleted: false,
      updatedAt: new Date().toISOString(),
    };
    this.profiles.set(userId, fresh);
    return fresh;
  }

  public async upsertProfile(
    userId: string,
    email: string,
    patch: Omit<CommanderProfile, 'id' | 'email' | 'updatedAt'>,
    accessToken?: string
  ): Promise<CommanderProfile> {
    const updated: CommanderProfile = {
      id: userId,
      email,
      ...patch,
      updatedAt: new Date().toISOString(),
    };

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb.from('profiles').upsert({
        id: userId,
        email,
        full_name: updated.fullName,
        agency: updated.agency,
        experience_level: updated.experienceLevel,
        preferred_scenario: updated.preferredScenario,
        default_autonomy_mode: updated.defaultAutonomyMode,
        alert_threshold_hours: updated.alertThresholdHours,
        onboarding_completed: updated.onboardingCompleted,
        updated_at: updated.updatedAt,
      });
    }

    this.profiles.set(userId, updated);
    return updated;
  }

  public async saveMission(
    userId: string,
    title: string,
    state: SimulationState,
    accessToken?: string
  ): Promise<SavedMissionRecord> {
    const record: SavedMissionRecord = {
      id: crypto.randomUUID(),
      userId,
      title,
      scenarioId: state.scenarioId,
      simTimeLabel: state.simTimeLabel,
      fulfillmentPct: state.metrics.fulfillmentRatePct,
      activeConvoys: state.metrics.activeConvoys,
      reroutesExecuted: state.metrics.reroutesExecuted,
      populationServed: state.metrics.populationServed,
      isFavourite: false,
      isArchived: false,
      createdAt: new Date().toISOString(),
    };

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb.from('missions').insert({
        id: record.id,
        user_id: userId,
        title: record.title,
        scenario_id: record.scenarioId,
        sim_time_label: record.simTimeLabel,
        fulfillment_pct: record.fulfillmentPct,
        active_convoys: record.activeConvoys,
        reroutes_executed: record.reroutesExecuted,
        population_served: record.populationServed,
        snapshot_json: { metrics: state.metrics, hubs: state.hubs },
      });

      if (state.orders.length > 0) {
        await sb.from('relief_orders').insert(
          state.orders.slice(0, 16).map((o) => ({
            user_id: userId,
            mission_id: record.id,
            external_order_id: o.id,
            hub_name: o.hubName,
            supply_type: o.supply,
            quantity: o.quantity,
            priority: o.priority,
            status: o.status,
            assigned_depot: o.assignedDepotName ?? null,
            assigned_vehicle: o.assignedVehicleCallsign ?? null,
            safety_score: o.routeSafetyScore ?? null,
            eta_minutes: o.etaMinutes ?? null,
            reasoning: o.reasoning,
          }))
        );
      }
    }

    this.missions.unshift(record);
    return record;
  }

  public async listMissions(userId: string, accessToken?: string): Promise<SavedMissionRecord[]> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb
        .from('missions')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (data) {
        return (data as SupabaseMissionRow[]).map(mapMissionRow);
      }
    }
    return this.missions.filter((m) => m.userId === userId);
  }

  public async patchMission(
    userId: string,
    id: string,
    patch: { isFavourite?: boolean; isArchived?: boolean },
    accessToken?: string
  ): Promise<SavedMissionRecord | null> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb
        .from('missions')
        .update({
          ...(typeof patch.isFavourite === 'boolean' ? { is_favourite: patch.isFavourite } : {}),
          ...(typeof patch.isArchived === 'boolean' ? { is_archived: patch.isArchived } : {}),
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('user_id', userId)
        .select('*')
        .maybeSingle();

      if (data) {
        return mapMissionRow(data as SupabaseMissionRow);
      }
    }

    const found = this.missions.find((m) => m.id === id && m.userId === userId);
    if (!found) return null;
    if (typeof patch.isFavourite === 'boolean') found.isFavourite = patch.isFavourite;
    if (typeof patch.isArchived === 'boolean') found.isArchived = patch.isArchived;
    return found;
  }

  public async deleteMission(
    userId: string,
    id: string,
    accessToken?: string
  ): Promise<boolean> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { error } = await sb.from('missions').delete().eq('id', id).eq('user_id', userId);
      if (!error) return true;
    }
    const idx = this.missions.findIndex((m) => m.id === id && m.userId === userId);
    if (idx === -1) return false;
    this.missions.splice(idx, 1);
    return true;
  }

  public async saveAiBriefing(
    userId: string,
    scenarioId: string,
    kind: 'SITREP' | 'RECOVERY_PLAN',
    headline: string,
    payload: unknown,
    accessToken?: string
  ): Promise<void> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb.from('ai_briefings').insert({
        user_id: userId,
        scenario_id: scenarioId,
        kind,
        headline,
        payload,
      });
    }
  }

  public async createDrill(
    drill: Omit<CommanderDrillRecord, 'id' | 'status' | 'createdAt'>,
    accessToken?: string
  ): Promise<CommanderDrillRecord> {
    const record: CommanderDrillRecord = {
      ...drill,
      id: crypto.randomUUID(),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb.from('commander_drills').insert({
        id: record.id,
        user_id: record.userId,
        scenario_id: record.scenarioId,
        title: record.title,
        dilemma_prompt: record.dilemmaPrompt,
        constraints: record.constraints,
        expected_points: record.expectedPoints,
        status: 'pending',
      });
    }

    this.drills.unshift(record);
    return record;
  }

  public async getDrillOwned(
    userId: string,
    drillId: string,
    accessToken?: string
  ): Promise<CommanderDrillRecord | null> {
    const local = this.drills.find((d) => d.id === drillId && d.userId === userId);
    if (local) return local;

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb
        .from('commander_drills')
        .select('*')
        .eq('id', drillId)
        .eq('user_id', userId)
        .maybeSingle();
      if (data) {
        return mapDrillRow(data as SupabaseDrillRow);
      }
    }
    return null;
  }

  public async saveDrillEvaluation(
    userId: string,
    drillId: string,
    evalData: {
      userResponse: string;
      score: number;
      resultTier: string;
      feedback: string;
      correctPoints: string[];
      missingPoints: string[];
      improvedResponse: string;
      followUpQuestion?: string;
    },
    accessToken?: string
  ): Promise<CommanderDrillRecord | null> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb
        .from('commander_drills')
        .update({
          user_response: evalData.userResponse,
          score: evalData.score,
          result_tier: evalData.resultTier,
          feedback: evalData.feedback,
          correct_points: evalData.correctPoints,
          missing_points: evalData.missingPoints,
          improved_response: evalData.improvedResponse,
          status: 'evaluated',
          evaluated_at: new Date().toISOString(),
        })
        .eq('id', drillId)
        .eq('user_id', userId);
    }

    const found = this.drills.find((d) => d.id === drillId && d.userId === userId);
    if (found) {
      found.userResponse = evalData.userResponse;
      found.score = evalData.score;
      found.resultTier = evalData.resultTier;
      found.feedback = evalData.feedback;
      found.correctPoints = evalData.correctPoints;
      found.missingPoints = evalData.missingPoints;
      found.improvedResponse = evalData.improvedResponse;
      found.followUpQuestion = evalData.followUpQuestion;
      found.status = 'evaluated';
      return found;
    }

    return {
      id: drillId,
      userId,
      scenarioId: 'coastal-cyclone',
      title: 'Evaluated Crisis Drill',
      dilemmaPrompt: '',
      constraints: [],
      expectedPoints: [],
      ...evalData,
      status: 'evaluated',
      source: 'GEMINI_AI',
      createdAt: new Date().toISOString(),
    };
  }

  public async listDrills(
    userId: string,
    accessToken?: string
  ): Promise<Omit<CommanderDrillRecord, 'expectedPoints'>[]> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb
        .from('commander_drills')
        .select(
          'id,user_id,scenario_id,title,dilemma_prompt,constraints,user_response,score,result_tier,feedback,correct_points,missing_points,improved_response,status,created_at'
        )
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (data) {
        return (data as SupabaseDrillRow[]).map((d) => {
          const { expectedPoints: _hidden, ...safe } = mapDrillRow(d);
          return safe;
        });
      }
    }

    return this.drills
      .filter((d) => d.userId === userId)
      .map(({ expectedPoints: _hidden, ...safe }) => safe);
  }

  public async addNote(
    userId: string,
    scenarioId: string,
    noteText: string,
    noteType: string,
    accessToken?: string
  ): Promise<MissionNoteRecord> {
    const note: MissionNoteRecord = {
      id: crypto.randomUUID(),
      userId,
      scenarioId,
      noteText,
      noteType,
      createdAt: new Date().toISOString(),
    };

    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      await sb.from('mission_notes').insert({
        id: note.id,
        user_id: userId,
        scenario_id: scenarioId,
        note_text: noteText,
        note_type: noteType,
      });
    }

    this.notes.unshift(note);
    return note;
  }

  public async listNotes(userId: string, accessToken?: string): Promise<MissionNoteRecord[]> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { data } = await sb
        .from('mission_notes')
        .select('*')
        .eq('user_id', userId)
        .order('created_at', { ascending: false });
      if (data) {
        return (data as SupabaseNoteRow[]).map(mapNoteRow);
      }
    }
    return this.notes.filter((n) => n.userId === userId);
  }

  public async deleteNote(
    userId: string,
    id: string,
    accessToken?: string
  ): Promise<boolean> {
    const sb = getSupabaseForUser(accessToken);
    if (sb) {
      const { error } = await sb.from('mission_notes').delete().eq('id', id).eq('user_id', userId);
      if (!error) return true;
    }
    const idx = this.notes.findIndex((n) => n.id === id && n.userId === userId);
    if (idx === -1) return false;
    this.notes.splice(idx, 1);
    return true;
  }
}

export const persistenceStore = new HybridPersistenceStore();
