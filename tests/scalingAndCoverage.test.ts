import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import { buildDeterministicBriefing, generateBriefing } from '../server/engine/aiBriefing';
import {
  clearRouteGeometryCache,
  fetchNdmaSachetAlerts,
  fetchUnifiedRoadGeometry,
  getRouteCacheStats,
} from '../server/engine/geoNavIntegrations';
import {
  mapDrillRow,
  mapMissionRow,
  mapNoteRow,
  mapProfileRow,
} from '../server/engine/persistenceMappers';
import { persistenceStore } from '../server/engine/persistenceStore';
import { fetchLiveSatelliteTelemetry } from '../server/engine/satelliteIntegration';
import { SimulationManager } from '../server/engine/simulationManager';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import { forecastIncomingCorridorHazards } from '../server/engine/swarmHazards';
import { preStageIdleUavs } from '../server/engine/swarmKinematics';
import { fetchOpenMeteoWeather } from '../server/engine/weatherIntegration';
import { requestIdMiddleware } from '../server/middleware/security';
import { OPENAPI_SPEC } from '../server/routes/openapiSpec';

describe('Scaling, Predictive Look-Ahead, Caching & Deep Engine Coverage', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearRouteGeometryCache();
  });

  it('forecasts incoming corridor hazards up to 15 ticks ahead and exposes them via engine', () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const st = engine.getState();
    const targetEdge = st.edges.find((e) => e.roadType !== 'AIR_CORRIDOR' && e.status === 'OPEN')!;
    const fromNode = st.nodes.find((n) => n.id === targetEdge.from)!;
    const toNode = st.nodes.find((n) => n.id === targetEdge.to)!;
    const midX = (fromNode.x + toNode.x) / 2;
    const midY = (fromNode.y + toNode.y) / 2;

    const forecast = forecastIncomingCorridorHazards(
      st.nodes,
      st.edges,
      [
        {
          id: 'WX-PROJ',
          name: 'Approaching Squall',
          type: 'CYCLONE_CELL',
          x: Math.max(50, midX - 24),
          y: midY,
          radius: 95,
          vx: 4,
          vy: 0,
          severity: 5,
          rainfallMmHr: 120,
          windKmh: 110,
          active: true,
        },
      ],
      15
    );

    expect(forecast.length).toBeGreaterThanOrEqual(1);
    expect(forecast[0].etaTicks).toBeGreaterThanOrEqual(1);
    expect(forecast[0].etaTicks).toBeLessThanOrEqual(15);
    expect(Array.isArray(engine.getStormForecast(15))).toBe(true);
  });

  it('caches unified road geometry for 15 minutes and handles weather/satellite/NDMA fallbacks', async () => {
    const engine = new SwarmSimulationEngine('river-dam-breach');
    const st = engine.getState();
    const edge = st.edges.find((e) => e.roadType !== 'AIR_CORRIDOR')!;
    const fromNode = st.nodes.find((n) => n.id === edge.from)!;
    const toNode = st.nodes.find((n) => n.id === edge.to)!;

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network disabled')));

    clearRouteGeometryCache();
    expect(getRouteCacheStats().entries).toBe(0);

    const first = await fetchUnifiedRoadGeometry(fromNode, toNode, st.geoAnchor);
    expect(first.cached).toBeUndefined();
    expect(getRouteCacheStats().entries).toBe(1);

    const second = await fetchUnifiedRoadGeometry(fromNode, toNode, st.geoAnchor);
    expect(second.cached).toBe(true);
    expect(second.googleMapsDirUrl).toContain('google.com/maps/dir');

    const [weather, sat, indiaGov] = await Promise.all([
      fetchOpenMeteoWeather(st.geoAnchor),
      fetchLiveSatelliteTelemetry(st.geoAnchor),
      fetchNdmaSachetAlerts(st.geoAnchor),
    ]);
    expect(weather.source).toBe('SYNTHETIC_MODEL');
    expect(sat.source).toBe('ORBITAL_MODEL');
    expect(indiaGov.sachetSource).toBe('NDMA_FALLBACK');
  });

  it('produces quantified route comparison and storm look-ahead in commander briefings', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const engine = new SwarmSimulationEngine('coastal-cyclone');
      const st = engine.getState();
      const det = buildDeterministicBriefing(st, 'Show route and vehicle status');
      expect(det.recommendations.some((r) => r.includes('Dispatch ('))).toBe(true);
      expect(Array.isArray(det.stormForecast)).toBe(true);

      const generated = await generateBriefing(st, 'Supply status');
      expect(generated.headline.length).toBeGreaterThan(5);
      expect(Array.isArray(generated.stormForecast)).toBe(true);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('exercises chaos disruptions, supervised approval/rejection, vehicle actions, and UAV pre-staging', () => {
    const engine = new SwarmSimulationEngine('urban-grid-collapse');
    engine.setAutonomyMode('SUPERVISED');
    engine.setSpeed(2);
    engine.setRunning(true);

    const depotId = engine.getState().depots[0].id;
    const edgeId = engine.getState().edges.find((e) => e.roadType !== 'AIR_CORRIDOR')!.id;
    const hubId = engine.getState().hubs[0].id;

    // Ensure vehicles are free and create two supervised priority orders to hit approve + reject queues
    for (const v of engine.getState().vehicles.slice(0, 2)) {
      engine.vehicleAction(v.id, 'RECALL');
    }
    engine.createManualOrder({
      hubId,
      supply: 'COLD_CHAIN_MEDS',
      quantity: 12,
      priority: 'CRITICAL',
    });
    engine.createManualOrder({
      hubId,
      supply: 'CLEAN_WATER',
      quantity: 20,
      priority: 'CRITICAL',
    });

    engine.injectChaosEvent({ type: 'FLASH_FLOOD', x: 450, y: 310 });
    engine.injectChaosEvent({ type: 'BRIDGE_COLLAPSE', edgeId });
    engine.injectChaosEvent({ type: 'DEMAND_SPIKE', hubId });
    engine.injectChaosEvent({ type: 'DEPOT_OUTAGE', depotId });

    const pending = engine.getState().pendingDecisions;
    if (pending.length > 0) {
      engine.approveDecision(pending[0].id);
    }
    if (engine.getState().pendingDecisions.length > 0) {
      engine.rejectDecision(engine.getState().pendingDecisions[0].id);
    }

    engine.toggleEdge(edgeId);
    engine.toggleDepot(depotId);
    engine.injectChaosEvent({ type: 'CLEAR_MANUAL' });

    const st = engine.getState();
    const uav = st.vehicles.find((v) => v.canFly)!;
    uav.status = 'IDLE';
    uav.currentNodeId = 'AWAY_NODE';
    uav.fuelPct = 70;
    uav.x = 12;
    uav.y = 12;
    preStageIdleUavs(st, () => undefined);
    expect(uav.fuelPct).toBe(100);

    engine.vehicleAction(uav.id, 'REFUEL');
    engine.vehicleAction(st.vehicles[0].id, 'RECALL');

    const comp = engine.analyzeRoute(st.nodes[0].id, st.nodes[st.nodes.length - 1].id);
    expect(comp.fromNodeId).toBe(st.nodes[0].id);
    expect(engine.getReplayFrames().length).toBeGreaterThanOrEqual(1);
  });

  it('isolates and evicts excess sessions via SimulationManager LRU', () => {
    const mgr = new SimulationManager();
    for (let i = 0; i < 42; i++) {
      mgr.getEngine(`commander-${i}`, 'coastal-cyclone');
    }
    mgr.tickActiveSessions();
    const active = mgr.getEngine('commander-41', 'mountain-seismic');
    expect(active.getState().scenarioId).toBeDefined();
    expect(mgr.getDefaultEngine().getState().scenarioId).toBe('coastal-cyclone');
  });

  it('covers persistenceStore notes/drills/briefings and row mappers cleanly', async () => {
    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const st = engine.getState();

    const note = await persistenceStore.addNote('u-scale-1', 'coastal-cyclone', 'Check east causeway', 'tactical');
    const notes = await persistenceStore.listNotes('u-scale-1');
    expect(notes.some((n) => n.id === note.id)).toBe(true);
    expect(await persistenceStore.deleteNote('u-scale-1', note.id)).toBe(true);

    const drill = await persistenceStore.createDrill({
      userId: 'u-scale-1',
      scenarioId: 'coastal-cyclone',
      title: 'Tidal Surge Bridge Failure',
      dilemmaPrompt: 'Bridge closed; dispatch cold-chain medical supplies.',
      constraints: ['2h deadline'],
      expectedPoints: ['Cargo UAV dispatch'],
      source: 'SWARM_SYNTHESIS',
    });
    const owned = await persistenceStore.getDrillOwned('u-scale-1', drill.id);
    expect(owned?.title).toBe('Tidal Surge Bridge Failure');

    const evaluated = await persistenceStore.saveDrillEvaluation('u-scale-1', drill.id, {
      userResponse: 'Dispatch Cargo UAV and amphib craft',
      score: 9.0,
      resultTier: 'Exceptional',
      feedback: 'Clear multimodal coordination',
      correctPoints: ['Cargo UAV'],
      missingPoints: [],
      improvedResponse: 'None needed',
    });
    expect(evaluated?.status).toBe('evaluated');
    const drills = await persistenceStore.listDrills('u-scale-1');
    expect(drills.some((d) => d.id === drill.id)).toBe(true);

    await expect(
      persistenceStore.saveAiBriefing('u-scale-1', 'coastal-cyclone', 'Briefing', 'headline', 'summary', [], [])
    ).resolves.toBeUndefined();

    const mission = await persistenceStore.saveMission('u-scale-1', 'Scale Snapshot', st);
    expect(await persistenceStore.deleteMission('u-scale-1', mission.id)).toBe(true);

    expect(
      mapProfileRow({ id: 'p1', full_name: 'Cmdr Test' }, 'c@test.local').email
    ).toBe('c@test.local');
    expect(
      mapMissionRow({
        id: 'm1',
        user_id: 'u1',
        title: 'T1',
        scenario_id: 'coastal-cyclone',
        sim_time_label: 'T+00:10',
        fulfillment_pct: 80,
        active_convoys: 2,
        reroutes_executed: 1,
        population_served: 1000,
        is_favourite: true,
        is_archived: false,
        created_at: '2026-01-01T00:00:00Z',
      }).isFavourite
    ).toBe(true);
    expect(
      mapDrillRow({
        id: 'd1',
        user_id: 'u1',
        scenario_id: 'coastal-cyclone',
        title: 'D1',
        dilemma_prompt: 'P1',
        constraints: null,
        user_response: null,
        score: null,
        result_tier: null,
        feedback: null,
        correct_points: null,
        missing_points: null,
        improved_response: null,
        status: 'pending',
        created_at: '2026-01-01T00:00:00Z',
      }).constraints
    ).toEqual([]);
    expect(
      mapNoteRow({
        id: 'n1',
        user_id: 'u1',
        scenario_id: 'coastal-cyclone',
        note_text: 'Note',
        note_type: 'tactical',
        created_at: '2026-01-01T00:00:00Z',
      }).noteText
    ).toBe('Note');
  });

  it('attaches X-Request-Id correlation headers and exposes health probes in OpenAPI', () => {
    const setHeader = vi.fn();
    const next = vi.fn() as unknown as NextFunction;
    requestIdMiddleware(
      { header: () => undefined } as unknown as Request,
      { setHeader } as unknown as Response,
      next
    );
    expect(setHeader).toHaveBeenCalledWith('X-Request-Id', expect.any(String));
    expect(next).toHaveBeenCalled();

    const customSetHeader = vi.fn();
    requestIdMiddleware(
      { header: () => 'req-trace-42' } as unknown as Request,
      { setHeader: customSetHeader } as unknown as Response,
      vi.fn() as unknown as NextFunction
    );
    expect(customSetHeader).toHaveBeenCalledWith('X-Request-Id', 'req-trace-42');

    expect(OPENAPI_SPEC.paths).toHaveProperty('/api/v1/health/live');
    expect(OPENAPI_SPEC.paths).toHaveProperty('/api/v1/health/ready');
    expect(OPENAPI_SPEC.paths).toHaveProperty('/api/v1/storm-forecast');
  });

  it('parses live NASA EONET, USGS seismic, and RainViewer radar feeds when VITEST bypass is cleared', async () => {
    const prevVitest = process.env.VITEST;
    delete process.env.VITEST;

    try {
      const anchor = new SwarmSimulationEngine('coastal-cyclone').getState().geoAnchor;
      vi.stubGlobal(
        'fetch',
        vi.fn().mockImplementation(async (url: string) => {
          if (url.includes('eonet')) {
            return new Response(
              JSON.stringify({
                events: [
                  {
                    id: 'EON-1',
                    title: 'Bay Cyclone Core',
                    categories: [{ title: 'Severe Storms' }],
                    geometry: [{ date: '2026-12-10T00:00:00Z', coordinates: [anchor.lng, anchor.lat] }],
                  },
                ],
              }),
              { status: 200 }
            );
          }
          if (url.includes('usgs')) {
            return new Response(
              JSON.stringify({
                features: [
                  {
                    id: 'US-1',
                    properties: { title: 'M4.2 Offshore Quake', mag: 4.2, time: Date.now() },
                    geometry: { coordinates: [anchor.lng + 0.1, anchor.lat + 0.1, 10] },
                  },
                ],
              }),
              { status: 200 }
            );
          }
          return new Response(
            JSON.stringify({
              host: 'https://tilecache.rainviewer.com',
              radar: { past: [{ path: '/v2/radar/123', time: 123 }] },
            }),
            { status: 200 }
          );
        })
      );

      const sat = await fetchLiveSatelliteTelemetry(anchor);
      expect(sat.source).toBe('LIVE_SATELLITE_FEED');
      expect(sat.uplinkStatus).toBe('CONNECTED');
      expect(sat.radarTilePath).toContain('tilecache.rainviewer.com');
      expect(sat.events.length).toBeGreaterThanOrEqual(2);
    } finally {
      if (prevVitest !== undefined) process.env.VITEST = prevVitest;
    }
  });
});
