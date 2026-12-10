import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SCENARIO_CATALOG } from '../shared/scenarios';
import {
  AutonomyMode,
  isAdminRank,
  isHigherRankAdmin,
  ScenarioId,
} from '../shared/types';
import { SwarmSimulationEngine } from './engine/swarmEngine';
import { SimulationManager } from './engine/simulationManager';
import { demoAccessService } from './engine/demoAccessService';
import { generateBriefing } from './engine/aiBriefing';
import {
  evaluateCrisisDrillAnswer,
  generateCrisisDrillContent,
  generateRecoveryPlanContent,
} from './engine/geminiService';
import { fetchOpenMeteoWeather } from './engine/weatherIntegration';
import { fetchLiveSatelliteTelemetry } from './engine/satelliteIntegration';
import {
  buildGoogleMapsTheaterUrl,
  buildNavicGpxCorridor,
  computeNavicConstellationStatus,
  fetchNdmaSachetAlerts,
  fetchUnifiedRoadGeometry,
} from './engine/geoNavIntegrations';
import {
  geminiBreaker,
  googleRoutesBreaker,
  indiaGovBreaker,
  openMeteoBreaker,
  osrmBreaker,
  satelliteBreaker,
} from './engine/resilience';
import { persistenceStore } from './engine/persistenceStore';
import { isSupabaseConfigured } from './utils/supabaseAdmin';
import { attachCommanderUser, requireAdminRank, type AuthenticatedRequest } from './middleware/auth';
import { validateBody } from './middleware/validate';
import { errorHandler, securityHeaders } from './middleware/security';
import {
  AdminGenerateDemoCodeSchema,
  AdminRankUpdateSchema,
  BriefingRequestSchema,
  ChaosEventSchema,
  CreateOrderSchema,
  DemoCodeRedeemSchema,
  DrillEvaluateSchema,
  DrillGenerateSchema,
  MissionPatchSchema,
  MissionSaveSchema,
  NoteCreateSchema,
  ProfileUpdateSchema,
  RecoveryPlanSchema,
  ScenarioSelectSchema,
} from './validation/schemas';

// Load local .env if present
const envPath = path.resolve(process.cwd(), '.env');
if (fs.existsSync(envPath)) {
  const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq > 0) {
      const k = trimmed.slice(0, eq).trim();
      const v = trimmed.slice(eq + 1).trim();
      if (k && !(k in process.env)) {
        process.env[k] = v;
      }
    }
  }
}

const app = express();
app.set('trust proxy', 1);
const portFlag = process.argv.find((a) => a.startsWith('--port='))?.split('=')[1];
const PORT = Number(portFlag || process.env.PORT || 3001);
const startedAtMs = Date.now();
let sseSubscribers = 0;

app.use(
  helmet({
    contentSecurityPolicy: false, // allow Leaflet CARTO/OSM tiles & inline styles
  })
);
app.use(securityHeaders);
app.use(cors());
app.use(express.json({ limit: '256kb' }));

const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path.endsWith('/stream') || req.path.endsWith('/health'),
});

const aiLimiter = rateLimit({
  windowMs: 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'AI rate limit reached. Please wait a moment.', code: 'AI_RATE_LIMITED' },
});

const authCodeLimiter = rateLimit({
  windowMs: 5 * 60_000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many secret auth code attempts. Please wait before trying again.',
    code: 'AUTH_CODE_RATE_LIMITED',
  },
});

app.use('/api', apiLimiter);

const simManager = new SimulationManager();
const engine = simManager.getDefaultEngine();

if (process.env.VITEST !== 'true') {
  simManager.refreshTelemetryForEngine(engine, false).catch(() => undefined);

  setInterval(() => {
    simManager.tickActiveSessions();
  }, 1400);
}

function getEngineForReq(req: AuthenticatedRequest): SwarmSimulationEngine {
  return simManager.getEngine(req.user!.sessionKey);
}

const OPENAPI_SPEC = {
  openapi: '3.0.3',
  info: {
    title: 'PathWeave Emergency Logistics API',
    version: '1.1.0',
    description:
      'REST + SSE API for multi-agent disaster relief orchestration, hazard-aware A* routing, Supabase persistence, and @google/genai tactical evaluation.',
  },
  paths: {
    '/api/v1/health': { get: { summary: 'System health & simulation heartbeat' } },
    '/api/v1/system/resilience': { get: { summary: 'Circuit breaker & system health telemetry' } },
    '/api/v1/system/config-status': { get: { summary: 'Supabase & Gemini integration readiness' } },
    '/api/v1/state': { get: { summary: 'Full multi-agent simulation snapshot' } },
    '/api/v1/stream': { get: { summary: 'SSE real-time telemetry stream' } },
    '/api/v1/scenarios': { get: { summary: 'List disaster theater scenarios' } },
    '/api/v1/scenario': { post: { summary: 'Switch or reset active disaster scenario' } },
    '/api/v1/weather/live': { get: { summary: 'Fetch live atmospheric telemetry' } },
    '/api/v1/weather/sync': { post: { summary: 'Sync live atmospheric conditions into SENTINEL-WX' } },
    '/api/v1/satellite/live': { get: { summary: 'Fetch live orbital satellite, seismic, and radar telemetry' } },
    '/api/v1/satellite/sync': { post: { summary: 'Sync live orbital satellite and atmospheric feeds into SENTINEL-WX' } },
    '/api/v1/orders': {
      get: { summary: 'List active & completed relief orders' },
      post: { summary: 'Create a Zod-validated emergency relief order' },
    },
    '/api/v1/vehicles': { get: { summary: 'List fleet vehicles & live GPS coordinates' } },
    '/api/v1/vehicles/{id}/action': { post: { summary: 'Refuel or recall a fleet asset' } },
    '/api/v1/routes/analyze': { get: { summary: 'Compare A* safe detour vs direct & UAV routes' } },
    '/api/v1/routes/geometry': { get: { summary: 'Fetch road polyline geometry (Google Routes / OSRM) and Google Maps directions URL' } },
    '/api/v1/routes/export.gpx': { get: { summary: 'Export NavIC-tagged emergency corridor as GPX 1.1 XML' } },
    '/api/v1/navigation/status': { get: { summary: 'Get Google Maps, NavIC (IRNSS), and Indian Govt (Bhuvan + NDMA SACHET) status' } },
    '/api/v1/india-gov/sync': { post: { summary: 'Sync live NDMA SACHET disaster alerts and Bhuvan WMS config' } },
    '/api/v1/replay': { get: { summary: 'Fetch rolling timeline replay frames' } },
    '/api/v1/depots/{id}/toggle': { post: { summary: 'Toggle regional supplier depot online/offline' } },
    '/api/v1/edges/{id}/toggle': { post: { summary: 'Collapse or reopen a road/bridge corridor' } },
    '/api/v1/chaos': { post: { summary: 'Inject flash flood, bridge collapse, surge, or depot outage' } },
    '/api/v1/briefing': { post: { summary: 'Generate Zod-validated Gemini AI SITREP' } },
    '/api/v1/drills/generate': { post: { summary: 'Generate Gemini Crisis Commander Drill' } },
    '/api/v1/drills/evaluate': { post: { summary: 'Evaluate commander drill response via Gemini' } },
    '/api/v1/missions/plan': { post: { summary: 'Generate multi-day recovery plan via Gemini' } },
    '/api/v1/missions': { get: { summary: 'List saved operation snapshots' }, post: { summary: 'Save current mission snapshot' } },
    '/api/v1/profile': { get: { summary: 'Get commander profile' }, put: { summary: 'Update commander profile' } },
    '/api/v1/notes': { get: { summary: 'List field notes' }, post: { summary: 'Add field note' } },
    '/api/v1/audit': { get: { summary: 'Filterable swarm & operator audit log' } },
    '/api/v1/export/orders.csv': { get: { summary: 'Export relief orders as RFC-4180 CSV' } },
    '/api/v1/postman.json': { get: { summary: 'Download Postman v2.1 API Collection' } },
  },
};

function buildApiRouter(): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const st = engine.getState();
    res.json({
      ok: true,
      service: 'PathWeave',
      version: '1.1.0',
      scenarioId: st.scenarioId,
      simTime: st.simTimeLabel,
      weatherSource: st.liveWeather.source,
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/system/config-status', (_req, res) => {
    res.json({
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      googleRoutesConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
      googleMapsEmbedConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
    });
  });

  router.get('/scenarios', (_req, res) => {
    res.json(SCENARIO_CATALOG);
  });

  router.get('/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

  // Public Secret Auth Code redemption endpoint for Instant Demo Commander Access
  router.post(
    '/auth/demo-code',
    authCodeLimiter,
    validateBody(DemoCodeRedeemSchema),
    async (req, res) => {
      const { secretCode, fullName } = req.body as { secretCode: string; fullName: string };
      const result = await demoAccessService.redeemSecretCode(secretCode, fullName);
      if (!result.valid) {
        res.status(401).json({
          error: result.reason ?? 'Invalid or expired secret auth code',
          code: 'INVALID_DEMO_CODE',
        });
        return;
      }
      res.json(result);
    }
  );

  // All operational, AI, telemetry, and persistence routes require authenticated commander session
  router.use(attachCommanderUser);

  router.get('/postman.json', (req, res) => {
    const baseUrl = `${req.protocol}://${req.get('host') ?? `localhost:${PORT}`}`;
    const items = Object.entries(OPENAPI_SPEC.paths).flatMap(([p, methods]) =>
      Object.entries(methods as Record<string, { summary: string }>).map(([method, meta]) => ({
        name: `${method.toUpperCase()} ${p}`,
        request: {
          method: method.toUpperCase(),
          header: [{ key: 'Content-Type', value: 'application/json' }],
          url: { raw: `${baseUrl}${p}`, host: [baseUrl], path: p.split('/').filter(Boolean) },
          description: meta.summary,
        },
      }))
    );
    res.setHeader('Content-Disposition', 'attachment; filename="pathweave-postman-v2.1.json"');
    res.json({
      info: {
        name: 'PathWeave Emergency Logistics API',
        schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
      },
      item: items,
    });
  });

  router.get('/system/resilience', (_req, res) => {
    res.json({
      uptimeSeconds: Math.round((Date.now() - startedAtMs) / 1000),
      sseSubscribers,
      activeSessions: simManager.getActiveCount(),
      memoryMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
      breakers: [
        openMeteoBreaker.getStatus(),
        satelliteBreaker.getStatus(),
        indiaGovBreaker.getStatus(),
        googleRoutesBreaker.getStatus(),
        geminiBreaker.getStatus(),
        osrmBreaker.getStatus(),
      ],
    });
  });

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
        routesApiConfigured: Boolean(process.env.GOOGLE_MAPS_API_KEY?.trim()),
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

    const sendState = (state: ReturnType<SwarmSimulationEngine['getState']>) => {
      res.write(`data: ${JSON.stringify(state)}\n\n`);
    };

    sseSubscribers += 1;
    sendState(userEngine.getState());
    const unsubscribe = userEngine.subscribe(sendState);

    req.on('close', () => {
      sseSubscribers = Math.max(0, sseSubscribers - 1);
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

  router.post('/control', (req: AuthenticatedRequest, res) => {
    const userEngine = getEngineForReq(req);
    const { running, speedMultiplier, autonomyMode, stepTicks } = req.body as {
      running?: boolean;
      speedMultiplier?: 1 | 2 | 5;
      autonomyMode?: AutonomyMode;
      stepTicks?: number;
    };
    if (typeof running === 'boolean') userEngine.setRunning(running);
    if (speedMultiplier === 1 || speedMultiplier === 2 || speedMultiplier === 5) {
      userEngine.setSpeed(speedMultiplier);
    }
    if (autonomyMode === 'AUTONOMOUS' || autonomyMode === 'SUPERVISED') {
      userEngine.setAutonomyMode(autonomyMode);
    }
    if (typeof stepTicks === 'number' && stepTicks > 0) {
      userEngine.step(Math.min(10, stepTicks));
    }
    res.json(userEngine.getState());
  });

  router.post('/orders', validateBody(CreateOrderSchema), (req: AuthenticatedRequest, res) => {
    res.json(getEngineForReq(req).createManualOrder(req.body));
  });

  router.post('/vehicles/:id/action', (req: AuthenticatedRequest, res) => {
    const { action } = req.body as { action?: 'REFUEL' | 'RECALL' };
    if (action !== 'REFUEL' && action !== 'RECALL') {
      res.status(400).json({ error: 'action must be REFUEL or RECALL' });
      return;
    }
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

  // AI Endpoints (rate-limited + Zod-validated)
  router.post('/briefing', aiLimiter, validateBody(BriefingRequestSchema), async (req: AuthenticatedRequest, res) => {
    const { question, apiKey } = req.body;
    const briefing = await generateBriefing(getEngineForReq(req).getState(), question, apiKey);
    res.json(briefing);
  });

  router.post(
    '/missions/plan',
    aiLimiter,
    validateBody(RecoveryPlanSchema),
    async (req: AuthenticatedRequest, res) => {
      const { days, apiKey } = req.body;
      const plan = await generateRecoveryPlanContent(getEngineForReq(req).getState(), days, apiKey);
      res.json(plan);
    }
  );

  // Protected Commander Routes (Supabase JWT or Admin Secret Auth Code)
  router.get('/profile', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    const profile = await persistenceStore.getProfile(
      req.user!.id,
      req.user!.email,
      req.user!.accessToken
    );
    res.json({
      ...profile,
      authMode: req.user!.mode,
      rankRole: req.user!.rankRole,
      canManageDemoCodes: req.user!.mode === 'SUPABASE_JWT' && isAdminRank(req.user!.rankRole),
      isHigherRankAdmin: req.user!.mode === 'SUPABASE_JWT' && isHigherRankAdmin(req.user!.rankRole),
    });
  });

  // Admin & Higher-Rank Admin Secret Auth Code Management
  router.get('/admin/demo-codes', requireAdminRank, async (req: AuthenticatedRequest, res) => {
    const codes = await demoAccessService.listCodes(req.user!.accessToken);
    res.json({
      rankRole: req.user!.rankRole,
      codes,
    });
  });

  router.post(
    '/admin/demo-codes',
    requireAdminRank,
    validateBody(AdminGenerateDemoCodeSchema),
    async (req: AuthenticatedRequest, res) => {
      const { label, expiresInHours, maxUses } = req.body as {
        label: string;
        expiresInHours: number;
        maxUses: number;
      };
      const created = await demoAccessService.generateCode({
        adminId: req.user!.id,
        adminEmail: req.user!.email,
        adminRank: req.user!.rankRole as 'ADMIN' | 'SUPREME_COMMANDER',
        label,
        expiresInHours,
        maxUses,
        accessToken: req.user!.accessToken,
      });
      res.status(201).json(created);
    }
  );

  router.delete(
    '/admin/demo-codes/:id',
    requireAdminRank,
    async (req: AuthenticatedRequest, res) => {
      const revoked = await demoAccessService.revokeCode(
        String(req.params.id),
        req.user!.accessToken
      );
      if (!revoked) {
        res.status(404).json({ error: 'Secret auth code not found' });
        return;
      }
      res.json({ revoked: true, id: String(req.params.id) });
    }
  );

  router.post(
    '/admin/ranks',
    requireAdminRank,
    validateBody(AdminRankUpdateSchema),
    async (req: AuthenticatedRequest, res) => {
      if (!isHigherRankAdmin(req.user!.rankRole)) {
        res.status(403).json({
          error: 'Forbidden: Only Higher-Rank Admins (SUPREME_COMMANDER) can change commander ranks.',
          code: 'HIGHER_RANK_ADMIN_REQUIRED',
        });
        return;
      }
      const { targetEmail, rankRole } = req.body as {
        targetEmail: string;
        rankRole: 'FIELD_OFFICER' | 'SENIOR_COORDINATOR' | 'ADMIN' | 'SUPREME_COMMANDER';
      };
      const outcome = await demoAccessService.updateCommanderRank(
        targetEmail,
        rankRole,
        req.user!.accessToken
      );
      if (!outcome.ok) {
        res.status(400).json({ error: outcome.error ?? 'Failed to update commander rank' });
        return;
      }
      res.json({ ok: true, targetEmail, rankRole });
    }
  );

  router.put(
    '/profile',
    attachCommanderUser,
    validateBody(ProfileUpdateSchema),
    async (req: AuthenticatedRequest, res) => {
      const updated = await persistenceStore.upsertProfile(
        req.user!.id,
        req.user!.email,
        req.body,
        req.user!.accessToken
      );
      res.json(updated);
    }
  );

  router.get('/missions', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    const missions = await persistenceStore.listMissions(req.user!.id, req.user!.accessToken);
    res.json(missions);
  });

  router.post(
    '/missions',
    attachCommanderUser,
    validateBody(MissionSaveSchema),
    async (req: AuthenticatedRequest, res) => {
      const saved = await persistenceStore.saveMission(
        req.user!.id,
        req.body.title,
        getEngineForReq(req).getState(),
        req.user!.accessToken
      );
      res.status(201).json(saved);
    }
  );

  router.patch(
    '/missions/:id',
    attachCommanderUser,
    validateBody(MissionPatchSchema),
    async (req: AuthenticatedRequest, res) => {
      const updated = await persistenceStore.patchMission(
        req.user!.id,
        String(req.params.id),
        req.body,
        req.user!.accessToken
      );
      if (!updated) {
        res.status(404).json({ error: 'Mission not found' });
        return;
      }
      res.json(updated);
    }
  );

  router.delete('/missions/:id', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    const deleted = await persistenceStore.deleteMission(
      req.user!.id,
      String(req.params.id),
      req.user!.accessToken
    );
    res.json({ deleted });
  });

  router.get('/drills', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    const drills = await persistenceStore.listDrills(req.user!.id, req.user!.accessToken);
    res.json(drills);
  });

  router.post(
    '/drills/generate',
    aiLimiter,
    attachCommanderUser,
    validateBody(DrillGenerateSchema),
    async (req: AuthenticatedRequest, res) => {
      const st = getEngineForReq(req).getState();
      const generated = await generateCrisisDrillContent(
        st,
        req.body.difficulty,
        req.body.apiKey
      );
      const saved = await persistenceStore.createDrill(
        {
          userId: req.user!.id,
          scenarioId: st.scenarioId,
          title: generated.title,
          dilemmaPrompt: generated.dilemma_prompt,
          constraints: generated.constraints,
          expectedPoints: generated.expected_points,
          source: generated.source,
        },
        req.user!.accessToken
      );
      // Security: never expose expectedPoints to frontend before evaluation
      const { expectedPoints: _hidden, ...safeDrill } = saved;
      res.status(201).json(safeDrill);
    }
  );

  router.post(
    '/drills/evaluate',
    aiLimiter,
    attachCommanderUser,
    validateBody(DrillEvaluateSchema),
    async (req: AuthenticatedRequest, res) => {
      const drill = await persistenceStore.getDrillOwned(
        req.user!.id,
        req.body.drillId,
        req.user!.accessToken
      );
      if (!drill) {
        res.status(404).json({ error: 'Drill not found' });
        return;
      }
      if (drill.status === 'evaluated') {
        res.status(409).json({ error: 'Drill already evaluated; duplicate submission blocked' });
        return;
      }

      const evaluation = await evaluateCrisisDrillAnswer(
        {
          title: drill.title,
          dilemmaPrompt: drill.dilemmaPrompt,
          expectedPoints: drill.expectedPoints,
          userResponse: req.body.userResponse,
        },
        req.body.apiKey
      );

      const saved = await persistenceStore.saveDrillEvaluation(
        req.user!.id,
        drill.id,
        {
          userResponse: req.body.userResponse,
          score: evaluation.score,
          resultTier: evaluation.result,
          feedback: evaluation.feedback,
          correctPoints: evaluation.correct_points,
          missingPoints: evaluation.missing_points,
          improvedResponse: evaluation.improved_answer,
          followUpQuestion: evaluation.follow_up_question,
        },
        req.user!.accessToken
      );

      res.json({ ...saved, evaluationSource: evaluation.source });
    }
  );

  router.get('/notes', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    res.json(await persistenceStore.listNotes(req.user!.id, req.user!.accessToken));
  });

  router.post(
    '/notes',
    attachCommanderUser,
    validateBody(NoteCreateSchema),
    async (req: AuthenticatedRequest, res) => {
      const created = await persistenceStore.addNote(
        req.user!.id,
        req.body.scenarioId,
        req.body.noteText,
        req.body.noteType,
        req.user!.accessToken
      );
      res.status(201).json(created);
    }
  );

  router.delete('/notes/:id', attachCommanderUser, async (req: AuthenticatedRequest, res) => {
    const deleted = await persistenceStore.deleteNote(
      req.user!.id,
      String(req.params.id),
      req.user!.accessToken
    );
    res.json({ deleted });
  });

  return router;
}

const apiRouter = buildApiRouter();
app.use('/api/v1', apiRouter);
app.use('/api', apiRouter);

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../dist');
app.use(express.static(distPath));

// SPA fallback for React Router routes (/dashboard, /login, /drills, /history, /profile)
app.get('/{*splat}', (req, res, next) => {
  if (req.path.startsWith('/api')) {
    next();
    return;
  }
  const indexHtml = path.join(distPath, 'index.html');
  if (fs.existsSync(indexHtml)) {
    res.sendFile(indexHtml);
  } else {
    res.status(404).send('Frontend bundle not built yet. Run npm run build.');
  }
});

app.use(errorHandler);

if (process.env.VITEST !== 'true') {
  app.listen(PORT, () => {
    console.log(`PathWeave Backend listening on http://localhost:${PORT}`);
  });
}

export { app, engine };
