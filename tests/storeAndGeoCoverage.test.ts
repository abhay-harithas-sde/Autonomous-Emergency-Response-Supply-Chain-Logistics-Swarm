import type { AddressInfo } from 'net';
import type { NextFunction, Request, Response } from 'express';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../server/index';
import { demoAccessService, signDemoToken } from '../server/engine/demoAccessService';
import {
  buildGoogleMapsTheaterUrl,
  clearRouteGeometryCache,
  fetchNdmaSachetAlerts,
  fetchUnifiedRoadGeometry,
} from '../server/engine/geoNavIntegrations';
import { persistenceStore } from '../server/engine/persistenceStore';
import { InMemorySimulationStore } from '../server/engine/simulationStore';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import {
  getTelemetryMetricsSnapshot,
  structuredObservabilityMiddleware,
} from '../server/middleware/observability';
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
    vi.unstubAllGlobals();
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

  it('covers supabaseAdmin client factories, observability 500 logging, and simulationRoutes + SSE delta', async () => {
    const prevUrl = process.env.SUPABASE_URL;
    const prevAnon = process.env.SUPABASE_ANON_KEY;
    const prevSvc = process.env.SUPABASE_SERVICE_ROLE_KEY;
    const prevVitest = process.env.VITEST;

    process.env.SUPABASE_URL = 'https://mock.supabase.co';
    process.env.SUPABASE_ANON_KEY = 'anon-key';
    delete process.env.SUPABASE_SERVICE_ROLE_KEY;
    expect(supabaseAdminModule.getSupabaseForUser('jwt-token')).not.toBeNull();
    process.env.SUPABASE_SERVICE_ROLE_KEY = 'svc-key';
    expect(supabaseAdminModule.getSupabaseForUser('jwt-token')).not.toBeNull();

    delete process.env.VITEST;
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    let finishCb: (() => void) | undefined;
    structuredObservabilityMiddleware(
      { method: 'POST', path: '/api/v1/chaos' } as Request,
      {
        statusCode: 500,
        getHeader: () => 'req-err-1',
        on: (ev: string, cb: () => void) => {
          if (ev === 'finish') finishCb = cb;
        },
      } as unknown as Response,
      vi.fn() as unknown as NextFunction
    );
    finishCb?.();
    expect(logSpy).toHaveBeenCalled();
    expect(getTelemetryMetricsSnapshot().errorResponses).toBeGreaterThanOrEqual(1);

    process.env.VITEST = 'true';
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const token = signDemoToken({
      userId: 'routes-cmdr',
      sessionId: 'routes-sess-1',
      email: 'routes@test.local',
      fullName: 'Routes Commander',
      codeId: 'code-rt-1',
      label: 'Routes Test',
      issuedByRank: 'ADMIN',
      exp: Date.now() + 600_000,
    });
    const auth = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

    try {
      const scenarioRes = await fetch(`${base}/api/v1/scenario`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ scenarioId: 'mountain-seismic' }),
      });
      expect(scenarioRes.status).toBe(200);

      const ctrlRes = await fetch(`${base}/api/v1/control`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ stepTicks: 2, speedMultiplier: 2, autonomyMode: 'AUTONOMOUS' }),
      });
      expect(ctrlRes.status).toBe(200);

      const st = (await ctrlRes.json()) as { nodes: { id: string }[] };
      const analyzeRes = await fetch(
        `${base}/api/v1/routes/analyze?from=${st.nodes[0].id}&to=${st.nodes[st.nodes.length - 1].id}`,
        { headers: auth }
      );
      expect(analyzeRes.status).toBe(200);

      const [replayRes, wxRes, satRes, navRes] = await Promise.all([
        fetch(`${base}/api/v1/replay`, { headers: auth }),
        fetch(`${base}/api/v1/weather/live`, { headers: auth }),
        fetch(`${base}/api/v1/satellite/live`, { headers: auth }),
        fetch(`${base}/api/v1/navigation/status`, { headers: auth }),
      ]);
      expect(replayRes.status).toBe(200);
      expect(wxRes.status).toBe(200);
      expect(satRes.status).toBe(200);
      expect(navRes.status).toBe(200);

      const navJson = (await navRes.json()) as { googleMaps: { routesApiConfigured: boolean } };
      expect(typeof navJson.googleMaps.routesApiConfigured).toBe('boolean');

      // Verify /api/v1/stream emits initial full snapshot and delta frame on step
      const sseController = new AbortController();
      const streamRes = await fetch(`${base}/api/v1/stream?token=${encodeURIComponent(token)}`, {
        signal: sseController.signal,
      });
      expect(streamRes.status).toBe(200);
      const reader = streamRes.body!.getReader();
      const firstChunk = await reader.read();
      const text1 = new TextDecoder().decode(firstChunk.value);
      expect(text1).toContain('"scenarioId":"mountain-seismic"');

      await fetch(`${base}/api/v1/control`, {
        method: 'POST',
        headers: auth,
        body: JSON.stringify({ stepTicks: 1 }),
      });
      const secondChunk = await reader.read();
      const text2 = new TextDecoder().decode(secondChunk.value);
      expect(text2).toContain('"kind":"delta"');
      sseController.abort();
      await reader.cancel().catch(() => undefined);
    } finally {
      server.closeAllConnections?.();
      server.close();
      if (prevUrl === undefined) delete process.env.SUPABASE_URL;
      else process.env.SUPABASE_URL = prevUrl;
      if (prevAnon === undefined) delete process.env.SUPABASE_ANON_KEY;
      else process.env.SUPABASE_ANON_KEY = prevAnon;
      if (prevSvc === undefined) delete process.env.SUPABASE_SERVICE_ROLE_KEY;
      else process.env.SUPABASE_SERVICE_ROLE_KEY = prevSvc;
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
    }
  }, 15_000);
});
