import fs from 'fs';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { app } from '../server/index';
import { signDemoToken } from '../server/engine/demoAccessService';
import { loadLocalEnvFile } from '../server/utils/envLoader';
import { OPENAPI_SPEC } from '../server/routes/openapiSpec';

describe('Load Testing, API Contracts, Env Parity & Full-Feature Verification', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('documents every server/frontend environment variable cleanly in .env.example', () => {
    const envExample = fs.readFileSync(path.resolve('.env.example'), 'utf8');
    const requiredKeys = [
      'PORT',
      'GEMINI_API_KEY',
      'SUPABASE_URL',
      'SUPABASE_ANON_KEY',
      'SUPABASE_SERVICE_ROLE_KEY',
      'VITE_SUPABASE_URL',
      'VITE_SUPABASE_ANON_KEY',
      'ADMIN_EMAILS',
      'DEMO_TOKEN_SECRET',
      'GOOGLE_MAPS_API_KEY',
      'VITE_GOOGLE_MAPS_API_KEY',
      'WEBHOOK_SIGNING_SECRET',
      'CORS_ORIGIN',
      'LOG_STRUCTURED',
    ];

    for (const key of requiredKeys) {
      expect(envExample).toContain(`${key}=`);
    }
  });

  it('publishes complete OpenAPI 3.0.3 paths with bearerAuth security scheme', () => {
    expect(OPENAPI_SPEC.components.securitySchemes.bearerAuth.type).toBe('http');
    const paths = Object.keys(OPENAPI_SPEC.paths);
    expect(paths).toContain('/api/v1/health/live');
    expect(paths).toContain('/api/v1/health/ready');
    expect(paths).toContain('/api/v1/storm-forecast');
    expect(paths).toContain('/api/v1/audit/verify');
    expect(paths).toContain('/api/v1/federation/handoffs');
    expect(paths).toContain('/api/v1/federation/webhook-preview');
    expect(paths).toContain('/api/v1/auth/demo-code');
    expect(paths).toContain('/api/v1/admin/demo-codes');
    expect(paths).toContain('/api/v1/admin/ranks');
    expect(paths).toContain('/api/v1/drills');
    expect(paths).toContain('/api/v1/missions/{id}');
    expect(paths).toContain('/api/v1/notes/{id}');
  });

  it('sustains 50 concurrent API requests with zero 5xx errors and unique X-Request-Id headers', async () => {
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const token = signDemoToken({
      userId: 'load-test-cmdr',
      sessionId: 'load-sess-1',
      email: 'load@pathweave.test',
      fullName: 'Load Commander',
      codeId: 'code-load-1',
      label: 'Load Test',
      issuedByRank: 'ADMIN',
      exp: Date.now() + 600_000,
    });

    try {
      const endpoints = [
        '/api/v1/health/live',
        '/api/v1/health/ready',
        '/api/v1/state',
        '/api/v1/storm-forecast',
        '/api/v1/audit/verify',
        '/api/v1/federation/handoffs',
        '/api/v1/federation/webhook-preview',
        '/api/v1/system/resilience',
      ];

      const t0 = Date.now();
      const responses = await Promise.all(
        Array.from({ length: 50 }).map(async (_, idx) => {
          const ep = endpoints[idx % endpoints.length];
          const res = await fetch(`${base}${ep}`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          return {
            status: res.status,
            reqId: res.headers.get('x-request-id'),
          };
        })
      );
      const elapsedMs = Date.now() - t0;

      for (const r of responses) {
        expect(r.status).toBe(200);
        expect(r.reqId).toBeTruthy();
      }
      const uniqueIds = new Set(responses.map((r) => r.reqId));
      expect(uniqueIds.size).toBe(50);
      expect(elapsedMs).toBeLessThan(3000);
    } finally {
      server.close();
    }
  });

  it('exercises full end-to-end REST features: orders, chaos, briefing, drills, plans, missions, notes, GPX & CSV', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;
    const token = signDemoToken({
      userId: `e2e-cmdr-${Date.now()}`,
      sessionId: 'e2e-sess-1',
      email: 'e2e@pathweave.test',
      fullName: 'E2E Commander',
      codeId: 'code-e2e-1',
      label: 'Full Matrix',
      issuedByRank: 'ADMIN',
      exp: Date.now() + 600_000,
    });
    const authJson = {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    };

    try {
      const stateRes = await fetch(`${base}/api/v1/state`, { headers: authJson });
      expect(stateRes.status).toBe(200);
      const initialState = (await stateRes.json()) as {
        hubs: { id: string; nodeId: string }[];
        nodes: { id: string }[];
        scenarioId: string;
      };

      const orderRes = await fetch(`${base}/api/v1/orders`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({
          hubId: initialState.hubs[0].id,
          supply: 'COLD_CHAIN_MEDS',
          quantity: 10,
          priority: 'CRITICAL',
        }),
      });
      expect(orderRes.status).toBe(200);

      const chaosRes = await fetch(`${base}/api/v1/chaos`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ type: 'FLASH_FLOOD', x: 420, y: 290 }),
      });
      expect(chaosRes.status).toBe(200);

      const briefingRes = await fetch(`${base}/api/v1/briefing`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ question: 'Which corridors face storm impact?' }),
      });
      expect(briefingRes.status).toBe(200);
      const briefingData = (await briefingRes.json()) as {
        headline: string;
        stormForecast?: unknown[];
      };
      expect(briefingData.headline.length).toBeGreaterThan(5);
      expect(Array.isArray(briefingData.stormForecast)).toBe(true);

      const drillGen = await fetch(`${base}/api/v1/drills/generate`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ difficulty: 'Severe' }),
      });
      expect(drillGen.status).toBe(201);
      const drill = (await drillGen.json()) as { id: string };

      const drillEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({
          drillId: drill.id,
          userResponse:
            'Prioritize cold-chain insulin by Cargo UAV airbridge, route water on amphibious detour, and stage backup depot reserve.',
        }),
      });
      expect(drillEval.status).toBe(200);

      const duplicateEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ drillId: drill.id, userResponse: 'Duplicate attempt test response.' }),
      });
      expect(duplicateEval.status).toBe(409);

      const missingEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ drillId: 'nonexistent-drill-id', userResponse: 'Missing drill test.' }),
      });
      expect(missingEval.status).toBe(404);

      const planRes = await fetch(`${base}/api/v1/missions/plan`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ days: 4 }),
      });
      expect(planRes.status).toBe(200);

      const profUp = await fetch(`${base}/api/v1/profile`, {
        method: 'PUT',
        headers: authJson,
        body: JSON.stringify({ fullName: 'Lead Coordinator', alertThresholdHours: 4 }),
      });
      expect(profUp.status).toBe(200);

      const missionSave = await fetch(`${base}/api/v1/missions`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({ title: 'Contract Verification Op' }),
      });
      expect(missionSave.status).toBe(201);
      const savedMission = (await missionSave.json()) as { id: string };

      const missionPatchMissing = await fetch(`${base}/api/v1/missions/missing-id-000`, {
        method: 'PATCH',
        headers: authJson,
        body: JSON.stringify({ isFavourite: true }),
      });
      expect(missionPatchMissing.status).toBe(404);

      const missionPatchOk = await fetch(`${base}/api/v1/missions/${savedMission.id}`, {
        method: 'PATCH',
        headers: authJson,
        body: JSON.stringify({ isFavourite: true }),
      });
      expect(missionPatchOk.status).toBe(200);

      const handoffsRes = await fetch(`${base}/api/v1/federation/handoffs`, { headers: authJson });
      expect(handoffsRes.status).toBe(200);
      const hookPreview = await fetch(
        `${base}/api/v1/federation/webhook-preview?eventType=ISOLATED_CORRIDOR_ALERT`,
        { headers: authJson }
      );
      expect(hookPreview.status).toBe(200);
      const listNotesRes = await fetch(`${base}/api/v1/notes`, { headers: authJson });
      expect(listNotesRes.status).toBe(200);

      const noteSave = await fetch(`${base}/api/v1/notes`, {
        method: 'POST',
        headers: authJson,
        body: JSON.stringify({
          scenarioId: 'coastal-cyclone',
          noteText: 'Bridge pier inspected clean',
          noteType: 'tactical',
        }),
      });
      expect(noteSave.status).toBe(201);
      const savedNote = (await noteSave.json()) as { id: string };

      const gpxRes = await fetch(
        `${base}/api/v1/routes/export.gpx?from=${initialState.nodes[0].id}&to=${initialState.hubs[0].nodeId}`,
        { headers: authJson }
      );
      expect(gpxRes.status).toBe(200);
      expect(await gpxRes.text()).toContain('<gpx');

      const csvRes = await fetch(`${base}/api/v1/export/orders.csv`, { headers: authJson });
      expect(csvRes.status).toBe(200);
      expect(await csvRes.text()).toContain('hubName,supply');

      const verifyLedger = await fetch(`${base}/api/v1/audit/verify`, { headers: authJson });
      expect(verifyLedger.status).toBe(200);
      const ledgerJson = (await verifyLedger.json()) as { verification: { valid: boolean } };
      expect(ledgerJson.verification.valid).toBe(true);

      const resCleanup1 = await fetch(`${base}/api/v1/notes/${savedNote.id}`, {
        method: 'DELETE',
        headers: authJson,
      });
      expect(resCleanup1.status).toBe(200);
      const resCleanup2 = await fetch(`${base}/api/v1/missions/${savedMission.id}`, {
        method: 'DELETE',
        headers: authJson,
      });
      expect(resCleanup2.status).toBe(200);

      const tmpEnv = path.resolve('tests/.tmp-env-test');
      fs.writeFileSync(tmpEnv, '# comment\nPATHWEAVE_TEMP_TEST="hello-env"\n', 'utf8');
      try {
        expect(loadLocalEnvFile(tmpEnv)).toBe(1);
        expect(process.env.PATHWEAVE_TEMP_TEST).toBe('hello-env');
      } finally {
        delete process.env.PATHWEAVE_TEMP_TEST;
        fs.unlinkSync(tmpEnv);
      }
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
      server.close();
    }
  }, 15_000);
});
