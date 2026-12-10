import './utils/envLoader';
import express, { Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { SCENARIO_CATALOG } from '../shared/scenarios';
import { SwarmSimulationEngine } from './engine/swarmEngine';
import { SimulationManager } from './engine/simulationManager';
import { demoAccessService } from './engine/demoAccessService';
import {
  openMeteoBreaker,
  geminiBreaker,
  osrmBreaker,
  satelliteBreaker,
  indiaGovBreaker,
  googleRoutesBreaker,
} from './engine/resilience';
import { isSupabaseConfigured } from './utils/supabaseAdmin';
import { attachCommanderUser, type AuthenticatedRequest } from './middleware/auth';
import { validateBody } from './middleware/validate';
import { errorHandler, requestIdMiddleware, securityHeaders } from './middleware/security';
import {
  getTelemetryMetricsSnapshot,
  structuredObservabilityMiddleware,
} from './middleware/observability';
import { getBriefingCacheStats } from './engine/geminiService';
import { getRouteCacheStats } from './engine/geoNavIntegrations';
import { DemoCodeRedeemSchema } from './validation/schemas';
import { OPENAPI_SPEC } from './routes/openapiSpec';
import { registerSimulationRoutes } from './routes/simulationRoutes';
import { registerCommanderRoutes } from './routes/commanderRoutes';
import type { ApiRouteContext } from './routes/context';

function resolveListenPort(): number {
  const portArg = process.argv.find((arg) => arg.startsWith('--port='));
  if (portArg) {
    const parsed = Number(portArg.split('=')[1]);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return Number(process.env.PORT || 8000);
}

const PORT = resolveListenPort();
const app = express();
const startedAtMs = Date.now();
let sseSubscribers = 0;

// Render / reverse proxies set X-Forwarded-For for client IP rate-limiting
app.set('trust proxy', 1);

function buildAllowedOrigins(): string[] {
  const configured = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  return configured;
}

const configuredOrigins = buildAllowedOrigins();

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  if (configuredOrigins.includes(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9-]+\.onrender\.com$/i.test(origin)) return true;
  return false;
}

app.use(
  helmet({
    crossOriginEmbedderPolicy: false,
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: [
          "'self'",
          'data:',
          'blob:',
          'https://*.basemaps.cartocdn.com',
          'https://*.tile.openstreetmap.org',
          'https://server.arcgisonline.com',
          'https://bhuvan-vec1.nrsc.gov.in',
          'https://tilecache.rainviewer.com',
          'https://*.googleapis.com',
          'https://*.gstatic.com',
        ],
        connectSrc: [
          "'self'",
          'https://*.supabase.co',
          'wss://*.supabase.co',
          'https://api.rainviewer.com',
          'https://bhuvan-vec1.nrsc.gov.in',
          'https://sachet.ndma.gov.in',
          'https://eonet.gsfc.nasa.gov',
          'https://earthquake.usgs.gov',
          'https://api.open-meteo.com',
          'https://router.project-osrm.org',
          'https://fonts.googleapis.com',
          'https://fonts.gstatic.com',
        ],
        frameSrc: ["'self'", 'https://www.google.com', 'https://maps.google.com'],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
    },
  })
);
app.use(requestIdMiddleware);
app.use(structuredObservabilityMiddleware);
app.use(securityHeaders);
app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, isOriginAllowed(origin));
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '256kb' }));

const apiLimiter = rateLimit({
  windowMs: 60_000,
  max: 240,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/stream',
});

const aiLimiter = rateLimit({
  windowMs: 60_000,
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many AI reasoning requests. Please wait a few seconds.' },
});

const authCodeLimiter = rateLimit({
  windowMs: 15 * 60_000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many auth code attempts. Please wait 15 minutes before retrying.' },
});

app.use('/api', apiLimiter);

const simManager = new SimulationManager();
const engine = simManager.getDefaultEngine();

if (process.env.VITEST !== 'true') {
  setInterval(() => simManager.tickActiveSessions(), 1500);
}

/** Resolves an isolated per-user simulation engine for the authenticated commander. */
function getEngineForReq(req: AuthenticatedRequest): SwarmSimulationEngine {
  return req.user?.id ? simManager.getEngine(req.user.id) : engine;
}

/** Assembles the versioned API router from modular telemetry, tactical, and commander routes. */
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
      weatherSource: st.liveWeather?.source ?? 'SYNTHETIC_MODEL',
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/live', (_req, res) => {
    res.json({
      status: 'LIVE',
      uptimeSeconds: Math.round((Date.now() - startedAtMs) / 1000),
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/health/ready', (_req, res) => {
    const breakers = [
      openMeteoBreaker.getStatus(),
      geminiBreaker.getStatus(),
      osrmBreaker.getStatus(),
      satelliteBreaker.getStatus(),
      indiaGovBreaker.getStatus(),
      googleRoutesBreaker.getStatus(),
    ];
    const openBreakers = breakers.filter((b) => b.state === 'OPEN').map((b) => b.name);
    const ready = openBreakers.length < 3;
    res.status(ready ? 200 : 503).json({
      ready,
      status: ready ? 'READY' : 'DEGRADED',
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
      openBreakers,
      timestamp: new Date().toISOString(),
    });
  });

  router.get('/system/config-status', (_req, res) => {
    const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
    res.json({
      supabaseConfigured: isSupabaseConfigured(),
      geminiConfigured,
      googleRoutesConfigured: Boolean(
        process.env.GOOGLE_MAPS_API_KEY?.trim() || geminiConfigured
      ),
      googleMapsEmbedConfigured: Boolean(process.env.VITE_GOOGLE_MAPS_API_KEY?.trim()),
    });
  });

  router.get('/scenarios', (_req, res) => {
    res.json(SCENARIO_CATALOG);
  });

  router.get('/openapi.json', (_req, res) => {
    res.json(OPENAPI_SPEC);
  });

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
      apiTelemetry: getTelemetryMetricsSnapshot(),
      briefingCache: getBriefingCacheStats(),
      routeCache: getRouteCacheStats(),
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

  const ctx: ApiRouteContext = {
    simManager,
    getEngineForReq,
    port: PORT,
    startedAtMs,
    getSseSubscribers: () => sseSubscribers,
    incrementSseSubscribers: (delta) => {
      sseSubscribers = Math.max(0, sseSubscribers + delta);
    },
    aiLimiter,
    authCodeLimiter,
  };

  registerSimulationRoutes(router, ctx);
  registerCommanderRoutes(router, ctx);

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

export { app, engine, simManager };
