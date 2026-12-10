import type { Router } from 'express';
import type { AutonomyMode, ScenarioId } from '../../shared/types';
import type { SwarmSimulationEngine } from '../engine/swarmEngine';
import {
  buildGoogleMapsTheaterUrl,
  buildNavicGpxCorridor,
  computeNavicConstellationStatus,
  fetchNdmaSachetAlerts,
  fetchUnifiedRoadGeometry,
} from '../engine/geoNavIntegrations';
import { fetchOpenMeteoWeather } from '../engine/weatherIntegration';
import { fetchLiveSatelliteTelemetry } from '../engine/satelliteIntegration';
import { validateBody } from '../middleware/validate';
import type { AuthenticatedRequest } from '../middleware/auth';
import {
  ScenarioSelectSchema,
  CreateOrderSchema,
  ChaosEventSchema,
  ControlSchema,
  VehicleActionSchema,
} from '../validation/schemas';
import type { ApiRouteContext } from './context';

/**
 * Registers simulation state, live telemetry (weather/satellite/NavIC/Bhuvan),
 * SSE streaming, scenario selection, and tactical control routes.
 */
export function registerSimulationRoutes(router: Router, ctx: ApiRouteContext): void {
  const { getEngineForReq, simManager } = ctx;
  router.get('/audit', (req: AuthenticatedRequest, res) => {
    const actor = req.query.actor ? String(req.query.actor) : undefined;
    const severity = req.query.severity ? String(req.query.severity) : undefined;
    const items = getEngineForReq(req)
      .getState()
      .messages.filter((m) => (!actor || m.from === actor) && (!severity || m.severity === severity));
    res.json({ total: items.length, entries: items });
  });

  router.get('/export/orders.csv', (req: AuthenticatedRequest, res) => {
    const orders = getEngineForReq(req).getState().orders;
    const escapeCsv = (val: unknown) => `"${String(val ?? '').replaceAll('"', '""')}"`;
    const header = [
      'id',
      'hubName',
      'supply',
      'quantity',
      'priority',
      'status',
      'assignedDepot',
      'assignedVehicle',
      'routeSafetyScore',
      'etaMinutes',
      'rerouteCount',
    ].join(',');
    const rows = orders.map((o) =>
      [
        o.id,
        o.hubName,
        o.supply,
        o.quantity,
        o.priority,
        o.status,
        o.assignedDepotName ?? '',
        o.assignedVehicleCallsign ?? '',
        o.routeSafetyScore ?? '',
        o.etaMinutes ?? '',
        o.rerouteCount,
      ]
        .map(escapeCsv)
        .join(',')
    );
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pathweave-orders.csv"');
    res.send([header, ...rows].join('\n'));
  });

  router.get('/state', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).getState());
  });

  router.get('/orders', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).getState().orders);
  });

  router.get('/vehicles', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).getState().vehicles);
  });

  router.get('/routes/analyze', (req: AuthenticatedRequest, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const vehicleId = req.query.vehicleId ? String(req.query.vehicleId) : undefined;
    if (!from || !to) {
      res.status(400).json({ error: 'from and to node IDs are required' });
      return;
    }
    res.json(getEngineForReq(req).analyzeRoute(from, to, vehicleId));
  });

  router.get('/storm-forecast', (req: AuthenticatedRequest, res) => {
    const rawTicks = Number(req.query.ticks ?? 15);
    const lookaheadTicks = Number.isFinite(rawTicks)
      ? Math.max(1, Math.min(30, Math.round(rawTicks)))
      : 15;
    const eng = getEngineForReq(req);
    const st = eng.getState();
    res.json({
      scenarioId: st.scenarioId,
      simTimeLabel: st.simTimeLabel,
      lookaheadTicks,
      atRiskCorridors: eng.getStormForecast(lookaheadTicks),
    });
  });

  router.get('/routes/geometry', async (req: AuthenticatedRequest, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const st = getEngineForReq(req).getState();
    const fromNode = st.nodes.find((n) => n.id === from);
    const toNode = st.nodes.find((n) => n.id === to);
    if (!fromNode || !toNode) {
      res.status(400).json({ error: 'Valid from and to node IDs are required' });
      return;
    }
    const geom = await fetchUnifiedRoadGeometry(fromNode, toNode, st.geoAnchor);
    res.json(geom);
  });

  router.get('/routes/export.gpx', async (req: AuthenticatedRequest, res) => {
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    const st = getEngineForReq(req).getState();
    const fromNode = st.nodes.find((n) => n.id === from);
    const toNode = st.nodes.find((n) => n.id === to);
    if (!fromNode || !toNode) {
      res.status(400).json({ error: 'Valid from and to node IDs are required' });
      return;
    }
    const geom = await fetchUnifiedRoadGeometry(fromNode, toNode, st.geoAnchor);
    const navic = st.navicTelemetry ?? computeNavicConstellationStatus(st.geoAnchor);
    const gpx = buildNavicGpxCorridor(fromNode, toNode, geom.coordinates, navic);
    res.setHeader('Content-Type', 'application/gpx+xml; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="pathweave-navic-${fromNode.id}-${toNode.id}.gpx"`
    );
    res.send(gpx);
  });

  router.get('/navigation/status', (req: AuthenticatedRequest, res) => {
    const st = getEngineForReq(req).getState();
    const navic = st.navicTelemetry ?? computeNavicConstellationStatus(st.geoAnchor);
    res.json({
      navic,
      indiaGov: st.indiaGovTelemetry,
      googleMaps: {
        routesApiConfigured: Boolean(
          process.env.GOOGLE_MAPS_API_KEY?.trim() || process.env.GEMINI_API_KEY?.trim()
        ),
        embedKeyConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
        theaterMapUrl: buildGoogleMapsTheaterUrl(st.geoAnchor),
      },
    });
  });

  router.post('/india-gov/sync', async (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    const indiaGov = await fetchNdmaSachetAlerts(userEngine.getState().geoAnchor);
    res.json(userEngine.applyIndiaGovAlerts(indiaGov, true));
  });

  router.get('/replay', (req: AuthenticatedRequest, res) => {
    res.json({ frames: getEngineForReq(req).getReplayFrames() });
  });

  router.get('/weather/live', async (req: AuthenticatedRequest, res) => {
    const telemetry = await fetchOpenMeteoWeather(getEngineForReq(req).getState().geoAnchor);
    res.json(telemetry);
  });

  router.post('/weather/sync', async (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    const telemetry = await fetchOpenMeteoWeather(userEngine.getState().geoAnchor);
    res.json(userEngine.applyLiveWeather(telemetry));
  });

  router.get('/satellite/live', async (req: AuthenticatedRequest, res) => {
    const st = getEngineForReq(req).getState();
    const sat = await fetchLiveSatelliteTelemetry(st.geoAnchor, st.liveWeather);
    res.json(sat);
  });

  router.post('/satellite/sync', async (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    await simManager.refreshTelemetryForEngine(userEngine, true);
    res.json(userEngine.getState());
  });

  router.get('/stream', (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    let lastScenarioId: string | null = null;
    let lastMsgId: string | null = null;

    const sendState = (state: ReturnType<SwarmSimulationEngine['getState']>) => {
      if (lastScenarioId !== state.scenarioId) {
        lastScenarioId = state.scenarioId;
        lastMsgId = state.messages[0]?.id ?? null;
        res.write(`data: ${JSON.stringify(state)}\n\n`);
        return;
      }

      const newMessages: typeof state.messages = [];
      for (const m of state.messages) {
        if (m.id === lastMsgId) break;
        newMessages.push(m);
      }
      lastMsgId = state.messages[0]?.id ?? lastMsgId;

      const deltaPayload = {
        kind: 'delta' as const,
        scenarioId: state.scenarioId,
        tick: state.tick,
        simTimeLabel: state.simTimeLabel,
        running: state.running,
        speedMultiplier: state.speedMultiplier,
        autonomyMode: state.autonomyMode,
        metrics: state.metrics,
        vehicles: state.vehicles,
        edges: state.edges,
        hubs: state.hubs,
        depots: state.depots,
        weatherCells: state.weatherCells,
        orders: state.orders,
        pendingDecisions: state.pendingDecisions,
        newMessages,
        telemetry: state.telemetry,
      };
      res.write(`data: ${JSON.stringify(deltaPayload)}\n\n`);
    };

    ctx.incrementSseSubscribers(1);
    sendState(userEngine.getState());
    const unsubscribe = userEngine.subscribe(sendState);

    req.on('close', () => {
      ctx.incrementSseSubscribers(-1);
      unsubscribe();
    });
  });

  router.post('/scenario', validateBody(ScenarioSelectSchema), async (req: AuthenticatedRequest, res) => {
    const { scenarioId } = req.body as { scenarioId: ScenarioId };
    const userEngine = getEngineForReq(req);
    const next = userEngine.resetScenario(scenarioId);
    if (process.env.VITEST !== 'true') {
      simManager.refreshTelemetryForEngine(userEngine, false).catch(() => undefined);
    }
    res.json(next);
  });

  router.post('/control', validateBody(ControlSchema), (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    const { running, speedMultiplier, autonomyMode, stepTicks } = req.body as {
      running?: boolean;
      speedMultiplier?: 1 | 2 | 5;
      autonomyMode?: AutonomyMode;
      stepTicks?: number;
    };
    if (typeof running === 'boolean') userEngine.setRunning(running);
    if (speedMultiplier !== undefined) userEngine.setSpeed(speedMultiplier);
    if (autonomyMode !== undefined) userEngine.setAutonomyMode(autonomyMode);
    if (stepTicks !== undefined) userEngine.step(stepTicks);
    res.json(userEngine.getState());
  });

  router.post('/orders', validateBody(CreateOrderSchema), (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).createManualOrder(req.body));
  });

  router.post('/vehicles/:id/action', validateBody(VehicleActionSchema), (req: AuthenticatedRequest, res) => {
    const { action } = req.body as { action: 'REFUEL' | 'RECALL' };
    res.json(getEngineForReq(req).vehicleAction(String(req.params.id), action));
  });

  router.post('/depots/:id/toggle', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).toggleDepot(String(req.params.id)));
  });

  router.post('/edges/:id/toggle', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).toggleEdge(String(req.params.id)));
  });

  router.post('/chaos', validateBody(ChaosEventSchema), (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).injectChaosEvent(req.body));
  });

  router.post('/decisions/:id/approve', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).approveDecision(String(req.params.id)));
  });

  router.post('/decisions/:id/reject', (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).rejectDecision(String(req.params.id)));
  });

}
