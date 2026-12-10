import { afterEach, describe, expect, it, vi } from 'vitest';
import { demoAccessService } from '../server/engine/demoAccessService';
import {
  buildGoogleMapsTheaterUrl,
  clearRouteGeometryCache,
  fetchNdmaSachetAlerts,
  fetchUnifiedRoadGeometry,
} from '../server/engine/geoNavIntegrations';
import { persistenceStore } from '../server/engine/persistenceStore';
import { InMemorySimulationStore } from '../server/engine/simulationStore';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import * as supabaseAdminModule from '../server/utils/supabaseAdmin';

function createSupabaseMock(state: {
  profile?: Record<string, unknown> | null;
  missions?: Record<string, unknown>[];
  drills?: Record<string, unknown>[];
  notes?: Record<string, unknown>[];
  codes?: Record<string, unknown>[];
  checkpoint?: Record<string, unknown> | null;
}) {
  const builder = (table: string) => {
    const chain: Record<string, unknown> = {
      select: () => chain,
      insert: async () => ({ error: null }),
      upsert: () => ({
        ...chain,
        select: () => ({
          maybeSingle: async () => ({ data: state.profile ?? null, error: null }),
        }),
      }),
      update: () => chain,
      delete: () => chain,
      eq: () => chain,
      order: () => {
        const res =
          table === 'missions'
            ? { data: state.missions ?? [], error: null }
            : table === 'commander_drills'
              ? { data: state.drills ?? [], error: null }
              : table === 'mission_notes'
                ? { data: state.notes ?? [], error: null }
                : table === 'demo_access_codes'
                  ? { data: state.codes ?? [], error: null }
                  : { data: [], error: null };
        return Object.assign(Promise.resolve(res), {
          limit: async () => res,
        });
      },
      maybeSingle: async () => {
        if (table === 'profiles') return { data: state.profile ?? null, error: null };
        if (table === 'missions') return { data: state.missions?.[0] ?? null, error: null };
        if (table === 'commander_drills') return { data: state.drills?.[0] ?? null, error: null };
        if (table === 'simulation_sessions') return { data: state.checkpoint ?? null, error: null };
        return { data: null, error: null };
      },
      then: (resolve: (val: unknown) => void) => resolve({ data: null, error: null }),
    };
    return chain;
  };

  return {
    from: (table: string) => builder(table),
    rpc: async (fn: string) => ({
      data:
        fn === 'admin_set_commander_rank'
          ? { ok: true }
          : { valid: true, reason: null, id: 'code-db-1', label: 'DB Demo', createdByRank: 'ADMIN' },
      error: null,
    }),
  };
}

describe('Mocked Supabase Persistence, Demo Vault Checkpoints & Live Geo/NDMA Parsers', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearRouteGeometryCache();
  });

  it('exercises mocked Supabase DB paths across persistenceStore and InMemorySimulationStore', async () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const st = engine.getState();

    const mockClient = createSupabaseMock({
      profile: {
        id: 'db-u1',
        full_name: 'Col. DB',
        email: 'col@db.test',
        agency: 'NDMA',
        experience_level: 'Swarm Director',
        preferred_scenario: 'coastal-cyclone',
        default_autonomy_mode: 'AUTONOMOUS',
        alert_threshold_hours: 3,
        onboarding_completed: true,
        updated_at: '2026-12-10T00:00:00Z',
      },
      missions: [
        {
          id: 'm-db-1',
          user_id: 'db-u1',
          title: 'Cyclone Saved Op',
          scenario_id: 'coastal-cyclone',
          sim_time_label: 'T+00:10',
          fulfillment_pct: 90,
          active_convoys: 2,
          reroutes_executed: 1,
          population_served: 5000,
          is_favourite: true,
          is_archived: false,
          created_at: '2026-12-10T00:00:00Z',
        },
      ],
      drills: [
        {
          id: 'd-db-1',
          user_id: 'db-u1',
          scenario_id: 'coastal-cyclone',
          title: 'DB Drill',
          dilemma_prompt: 'Prompt',
          constraints: ['C1'],
          expected_points: ['E1'],
          user_response: null,
          score: null,
          result_tier: null,
          feedback: null,
          correct_points: null,
          missing_points: null,
          improved_response: null,
          status: 'pending',
          created_at: '2026-12-10T00:00:00Z',
        },
      ],
      notes: [
        {
          id: 'n-db-1',
          user_id: 'db-u1',
          scenario_id: 'coastal-cyclone',
          note_text: 'DB Note',
          note_type: 'tactical',
          created_at: '2026-12-10T00:00:00Z',
        },
      ],
      checkpoint: {
        user_id: 'db-u1',
        scenario_id: 'coastal-cyclone',
        tick: 5,
        state_json: st,
        updated_at: '2026-12-10T00:00:00Z',
      },
    });

    vi.spyOn(supabaseAdminModule, 'getSupabaseForUser').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseAdminModule.getSupabaseForUser>
    );
    vi.spyOn(supabaseAdminModule, 'getSupabaseAdmin').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseAdminModule.getSupabaseAdmin>
    );

    const prof = await persistenceStore.getProfile('db-u1', 'col@db.test', 'tok');
    expect(prof.fullName).toBe('Col. DB');
    await persistenceStore.upsertProfile(
      'db-u1',
      'col@db.test',
      {
        fullName: 'Col. DB',
        agency: 'NDMA',
        experienceLevel: 'Swarm Director',
        preferredScenario: 'coastal-cyclone',
        defaultAutonomyMode: 'AUTONOMOUS',
        alertThresholdHours: 3,
        onboardingCompleted: true,
      },
      'tok'
    );

    await persistenceStore.saveMission('db-u1', 'DB Mission', st, 'tok');
    expect((await persistenceStore.listMissions('db-u1', 'tok'))[0].id).toBe('m-db-1');
    expect((await persistenceStore.patchMission('db-u1', 'm-db-1', { isFavourite: true }, 'tok'))?.id).toBe('m-db-1');
    expect(await persistenceStore.deleteMission('db-u1', 'm-db-1', 'tok')).toBe(true);

    await persistenceStore.saveAiBriefing('db-u1', 'coastal-cyclone', 'Q', 'H', 'S', [], [], 'tok');
    expect((await persistenceStore.getDrillOwned('db-u1', 'd-db-1', 'tok'))?.title).toBe('DB Drill');
    await persistenceStore.saveDrillEvaluation(
      'db-u1',
      'd-db-1',
      {
        userResponse: 'R',
        score: 8,
        resultTier: 'Strong',
        feedback: 'Good',
        correctPoints: ['A'],
        missingPoints: [],
        improvedResponse: 'Best',
      },
      'tok'
    );
    expect((await persistenceStore.listDrills('db-u1', 'tok'))[0].id).toBe('d-db-1');

    await persistenceStore.addNote('db-u1', 'coastal-cyclone', 'Note', 'tactical', 'tok');
    expect((await persistenceStore.listNotes('db-u1', 'tok'))[0].id).toBe('n-db-1');
    expect(await persistenceStore.deleteNote('db-u1', 'n-db-1', 'tok')).toBe(true);

    const store = new InMemorySimulationStore();
    const prevVitest = process.env.VITEST;
    delete process.env.VITEST;
    try {
      await store.saveCheckpoint('db-u1', st);
      const loaded = await store.loadCheckpoint('db-u2');
      expect(loaded?.tick).toBe(5);
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
    }
  });

  it('exercises mocked Supabase demoAccessService code management and rank updates', async () => {
    const mockClient = createSupabaseMock({
      codes: [
        {
          id: 'c-1',
          code_prefix: 'PW-1234••••ABCD',
          label: 'Judge Code',
          created_by_email: 'admin@test.io',
          created_by_rank: 'ADMIN',
          expires_at: new Date(Date.now() + 3600_000).toISOString(),
          max_uses: 10,
          uses_count: 1,
          revoked: false,
          created_at: new Date().toISOString(),
        },
      ],
    });
    vi.spyOn(supabaseAdminModule, 'isSupabaseConfigured').mockReturnValue(true);
    vi.spyOn(supabaseAdminModule, 'getSupabaseForUser').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseAdminModule.getSupabaseForUser>
    );
    vi.spyOn(supabaseAdminModule, 'getSupabaseAdmin').mockReturnValue(
      mockClient as unknown as ReturnType<typeof supabaseAdminModule.getSupabaseAdmin>
    );

    const listed = await demoAccessService.listCodes('tok');
    expect(listed.length).toBeGreaterThanOrEqual(1);
    const redeemed = await demoAccessService.redeemSecretCode('PW-TEST-1234-ABCD', 'DB Demo Cmdr');
    expect(redeemed.valid).toBe(true);
    const revoked = await demoAccessService.revokeCode('c-1', 'tok');
    expect(typeof revoked).toBe('boolean');
    const rankRes = await demoAccessService.updateCommanderRank('target@test.io', 'ADMIN', 'tok');
    expect(rankRes.ok).toBe(true);
  });

  it('parses Google Routes polylines and live NDMA SACHET CAP payloads when VITEST is cleared', async () => {
    const prevVitest = process.env.VITEST;
    const prevGKey = process.env.GOOGLE_MAPS_API_KEY;
    delete process.env.VITEST;
    process.env.GOOGLE_MAPS_API_KEY = 'test-google-key';

    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const st = engine.getState();

    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (url: string) => {
        if (url.includes('routes.googleapis.com')) {
          return new Response(
            JSON.stringify({
              routes: [
                {
                  distanceMeters: 14500,
                  duration: '900s',
                  polyline: { encodedPolyline: '_p~iF~ps|U_ulLnnqC_mqNvxq`@' },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(
          JSON.stringify([
            {
              identifier: 'SACHET-99',
              disaster_type: 'Heavy Rain & Flood',
              severity: 'Severe',
              severity_level: 'Orange',
              area_description: 'Coromandel Coast Tamil Nadu',
              warning_message: 'Storm surge warning',
              effective_start_time: '2026-12-10T00:00:00Z',
              effective_end_time: '2026-12-11T00:00:00Z',
            },
          ]),
          { status: 200 }
        );
      })
    );

    try {
      const geom = await fetchUnifiedRoadGeometry(st.nodes[0], st.nodes[1], st.geoAnchor);
      expect(geom.routeProvider).toBe('GOOGLE_ROUTES_API');
      expect(geom.coordinates.length).toBeGreaterThanOrEqual(2);
      expect(buildGoogleMapsTheaterUrl(st.geoAnchor)).toContain('google.com/maps');

      const ndma = await fetchNdmaSachetAlerts(st.geoAnchor);
      expect(ndma.sachetSource).toBe('NDMA_SACHET_LIVE');
      expect(ndma.alerts[0].disasterType).toBe('Heavy Rain & Flood');
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
      if (prevGKey === undefined) delete process.env.GOOGLE_MAPS_API_KEY;
      else process.env.GOOGLE_MAPS_API_KEY = prevGKey;
    }
  });
});
