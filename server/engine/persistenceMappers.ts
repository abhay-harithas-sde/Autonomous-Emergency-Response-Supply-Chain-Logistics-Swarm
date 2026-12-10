import type {
  CommanderDrillRecord,
  CommanderProfile,
  MissionNoteRecord,
  SavedMissionRecord,
} from './persistenceTypes';

export interface SupabaseProfileRow {
  id: string;
  full_name: string;
  email?: string | null;
  agency?: string | null;
  experience_level?: CommanderProfile['experienceLevel'] | null;
  preferred_scenario?: CommanderProfile['preferredScenario'] | null;
  default_autonomy_mode?: CommanderProfile['defaultAutonomyMode'] | null;
  alert_threshold_hours?: number | null;
  onboarding_completed?: boolean | null;
  updated_at?: string | null;
}

export interface SupabaseMissionRow {
  id: string;
  user_id: string;
  title: string;
  scenario_id: SavedMissionRecord['scenarioId'];
  sim_time_label: string;
  fulfillment_pct: number;
  active_convoys: number;
  reroutes_executed: number;
  population_served: number;
  is_favourite: boolean;
  is_archived: boolean;
  created_at: string;
}

export interface SupabaseDrillRow {
  id: string;
  user_id: string;
  scenario_id: CommanderDrillRecord['scenarioId'];
  title: string;
  dilemma_prompt: string;
  constraints: string[] | null;
  expected_points?: string[] | null;
  user_response: string | null;
  score: number | null;
  result_tier: string | null;
  feedback: string | null;
  correct_points: string[] | null;
  missing_points: string[] | null;
  improved_response: string | null;
  status: 'pending' | 'evaluated';
  created_at: string;
}

export interface SupabaseNoteRow {
  id: string;
  user_id: string;
  scenario_id: MissionNoteRecord['scenarioId'];
  note_text: string;
  note_type: string;
  created_at: string;
}

/** Maps a Supabase profiles row into the normalized CommanderProfile shape. */
export function mapProfileRow(data: SupabaseProfileRow, fallbackEmail: string): CommanderProfile {
  return {
    id: data.id,
    fullName: data.full_name,
    email: data.email ?? fallbackEmail,
    agency: data.agency ?? 'Emergency Response Ops',
    experienceLevel: data.experience_level ?? 'Senior Coordinator',
    preferredScenario: data.preferred_scenario ?? 'coastal-cyclone',
    defaultAutonomyMode: data.default_autonomy_mode ?? 'AUTONOMOUS',
    alertThresholdHours: Number(data.alert_threshold_hours ?? 3.0),
    onboardingCompleted: Boolean(data.onboarding_completed),
    updatedAt: data.updated_at ?? new Date().toISOString(),
  };
}

/** Maps a Supabase missions row into SavedMissionRecord. */
export function mapMissionRow(row: SupabaseMissionRow): SavedMissionRecord {
  return {
    id: row.id,
    userId: row.user_id,
    title: row.title,
    scenarioId: row.scenario_id,
    simTimeLabel: row.sim_time_label,
    fulfillmentPct: row.fulfillment_pct,
    activeConvoys: row.active_convoys,
    reroutesExecuted: row.reroutes_executed,
    populationServed: row.population_served,
    isFavourite: Boolean(row.is_favourite),
    isArchived: Boolean(row.is_archived),
    createdAt: row.created_at,
  };
}

/** Maps a Supabase commander_drills row into CommanderDrillRecord. */
export function mapDrillRow(d: SupabaseDrillRow): CommanderDrillRecord {
  return {
    id: d.id,
    userId: d.user_id,
    scenarioId: d.scenario_id,
    title: d.title,
    dilemmaPrompt: d.dilemma_prompt,
    constraints: d.constraints ?? [],
    expectedPoints: d.expected_points ?? [],
    userResponse: d.user_response ?? undefined,
    score: d.score ?? undefined,
    resultTier: d.result_tier ?? undefined,
    feedback: d.feedback ?? undefined,
    correctPoints: d.correct_points ?? undefined,
    missingPoints: d.missing_points ?? undefined,
    improvedResponse: d.improved_response ?? undefined,
    status: d.status,
    source: 'GEMINI_AI',
    createdAt: d.created_at,
  };
}

/** Maps a Supabase mission_notes row into MissionNoteRecord. */
export function mapNoteRow(r: SupabaseNoteRow): MissionNoteRecord {
  return {
    id: r.id,
    userId: r.user_id,
    scenarioId: r.scenario_id,
    noteText: r.note_text,
    noteType: r.note_type,
    createdAt: r.created_at,
  };
}
