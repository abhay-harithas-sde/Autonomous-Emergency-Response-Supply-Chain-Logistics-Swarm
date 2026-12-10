import { describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'net';
import { CircuitBreaker } from '../server/engine/resilience';
import { demoAccessService } from '../server/engine/demoAccessService';
import * as supabaseAdminModule from '../server/utils/supabaseAdmin';
import { app } from '../server/index';

describe('CircuitBreaker Resilience Pattern', () => {
  it('retries transient failures and succeeds', async () => {
    const cb = new CircuitBreaker('test-svc', 3, 5000);
    let calls = 0;

    const result = await cb.execute(
      async () => {
        calls += 1;
        if (calls < 2) throw new Error('Transient 503');
        return 'ok';
      },
      { retries: 2, baseDelayMs: 5 }
    );

    expect(result).toBe('ok');
    expect(calls).toBe(2);
    expect(cb.getStatus().state).toBe('CLOSED');
    expect(cb.getStatus().successCount).toBe(1);
  });

  it('trips to OPEN after failure threshold and fails fast', async () => {
    const cb = new CircuitBreaker('failing-svc', 2, 10_000);

    await expect(
      cb.execute(async () => {
        throw new Error('Down');
      }, { retries: 0 })
    ).rejects.toThrow('Down');
    expect(cb.getStatus().state).toBe('CLOSED');

    await expect(
      cb.execute(async () => {
        throw new Error('Down');
      }, { retries: 0 })
    ).rejects.toThrow('Down');
    expect(cb.getStatus().state).toBe('OPEN');

    await expect(cb.execute(async () => 'should-not-run')).rejects.toThrow('is OPEN');
  });
});

describe('PathWeave REST API v1 & Security Integration', () => {
  it('blocks unauthenticated access to protected features and allows verified commander requests', async () => {
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const cfgSpy = vi.spyOn(supabaseAdminModule, 'isSupabaseConfigured').mockReturnValue(true);
    const userSpy = vi.spyOn(supabaseAdminModule, 'getSupabaseAdmin').mockReturnValue({
      auth: {
        getUser: async (token: string) =>
          token === 'valid-commander-jwt'
            ? {
                data: {
                  user: {
                    id: '11111111-1111-4111-8111-111111111111',
                    email: 'commander@unit.test',
                  },
                },
                error: null,
              }
            : { data: { user: null }, error: { message: 'Invalid token' } },
      },
    } as never);
    const rlsSpy = vi.spyOn(supabaseAdminModule, 'getSupabaseForUser').mockReturnValue(null);

    try {
      // Public endpoints remain accessible without auth
      const healthRes = await fetch(`${base}/api/v1/health`);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(healthRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      const healthJson = (await healthRes.json()) as { ok: boolean; service: string };
      expect(healthJson.ok).toBe(true);
      expect(healthJson.service).toBe('PathWeave');

      const scenariosRes = await fetch(`${base}/api/v1/scenarios`);
      expect(scenariosRes.status).toBe(200);

      // Protected features MUST reject unauthenticated or invalid-token callers
      for (const blockedPath of [
        '/api/v1/state',
        '/api/v1/system/resilience',
        '/api/v1/audit',
        '/api/v1/export/orders.csv',
        '/api/v1/missions',
        '/api/v1/satellite/live',
        '/api/v1/navigation/status',
        '/api/v1/routes/export.gpx?from=N-D1&to=N-H1',
      ]) {
        const unauthRes = await fetch(`${base}${blockedPath}`);
        expect(unauthRes.status).toBe(401);
      }

      const badTokenRes = await fetch(`${base}/api/v1/state`, {
        headers: { Authorization: 'Bearer forged-token' },
      });
      expect(badTokenRes.status).toBe(401);

      const authHeaders = { Authorization: 'Bearer valid-commander-jwt' };
      const authJsonHeaders = {
        ...authHeaders,
        'Content-Type': 'application/json',
      };

      const resRes = await fetch(`${base}/api/v1/system/resilience`, { headers: authHeaders });
      expect(resRes.status).toBe(200);
      const resJson = (await resRes.json()) as { breakers: { name: string }[] };
      expect(resJson.breakers.length).toBe(6);

      const navStatusRes = await fetch(`${base}/api/v1/navigation/status`, { headers: authHeaders });
      expect(navStatusRes.status).toBe(200);
      const navStatusJson = (await navStatusRes.json()) as {
        navic: { coverageZone: string; lockedCount: number };
        indiaGov: { bhuvanWmsUrl: string };
        googleMaps: { theaterMapUrl: string };
      };
      expect(navStatusJson.navic.coverageZone).toBe('PRIMARY_INDIA');
      expect(navStatusJson.navic.lockedCount).toBeGreaterThanOrEqual(5);
      expect(navStatusJson.indiaGov.bhuvanWmsUrl).toContain('bhuvan-vec1.nrsc.gov.in');
      expect(navStatusJson.googleMaps.theaterMapUrl).toContain('https://www.google.com/maps/');

      const indiaSyncRes = await fetch(`${base}/api/v1/india-gov/sync`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(indiaSyncRes.status).toBe(200);

      const satLiveRes = await fetch(`${base}/api/v1/satellite/live`, { headers: authHeaders });
      expect(satLiveRes.status).toBe(200);
      const satLiveJson = (await satLiveRes.json()) as { passLabel: string };
      expect(satLiveJson.passLabel).toBeTruthy();

      const satSyncRes = await fetch(`${base}/api/v1/satellite/sync`, {
        method: 'POST',
        headers: authHeaders,
      });
      expect(satSyncRes.status).toBe(200);
      const satSyncJson = (await satSyncRes.json()) as {
        satelliteTelemetry?: { syncedAt: string };
      };
      expect(satSyncJson.satelliteTelemetry?.syncedAt).toBeTruthy();

      const postmanRes = await fetch(`${base}/api/v1/postman.json`, { headers: authHeaders });
      expect(postmanRes.status).toBe(200);
      const postmanJson = (await postmanRes.json()) as { item: unknown[] };
      expect(postmanJson.item.length).toBeGreaterThan(8);

      const csvRes = await fetch(`${base}/api/v1/export/orders.csv`, { headers: authHeaders });
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('content-type')).toContain('text/csv');
      const csvText = await csvRes.text();
      expect(csvText.split('\n')[0]).toContain('hubName,supply,quantity');

      const auditRes = await fetch(`${base}/api/v1/audit`, { headers: authHeaders });
      expect(auditRes.status).toBe(200);
      const auditJson = (await auditRes.json()) as { total: number };
      expect(auditJson.total).toBeGreaterThan(0);

      const badOrder = await fetch(`${base}/api/v1/orders`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({ hubId: 'HUB-1', quantity: -5 }),
      });
      expect(badOrder.status).toBe(400);

      // Drills generate -> evaluate -> duplicate submission prevention
      const drillGen = await fetch(`${base}/api/v1/drills/generate`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({ difficulty: 'Severe' }),
      });
      expect(drillGen.status).toBe(201);
      const drillData = (await drillGen.json()) as { id: string; expectedPoints?: unknown };
      expect(drillData.expectedPoints).toBeUndefined();

      const drillEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({
          drillId: drillData.id,
          userResponse:
            'Deploy Cargo UAV for cold-chain insulin over air corridor and Amphibious Craft via highland detour.',
        }),
      });
      expect(drillEval.status).toBe(200);
      const evalJson = (await drillEval.json()) as { score: number; status: string };
      expect(evalJson.status).toBe('evaluated');
      expect(evalJson.score).toBeGreaterThanOrEqual(0);

      const dupEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({
          drillId: drillData.id,
          userResponse: 'Duplicate attempt should be blocked.',
        }),
      });
      expect(dupEval.status).toBe(409);

      // Saved missions CRUD & favourite
      const saveMission = await fetch(`${base}/api/v1/missions`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({ title: 'Test Snapshot' }),
      });
      expect(saveMission.status).toBe(201);
      const missionObj = (await saveMission.json()) as { id: string };
      const patchMission = await fetch(`${base}/api/v1/missions/${missionObj.id}`, {
        method: 'PATCH',
        headers: authJsonHeaders,
        body: JSON.stringify({ isFavourite: true }),
      });
      expect(patchMission.status).toBe(200);
      expect(((await patchMission.json()) as { isFavourite: boolean }).isFavourite).toBe(true);

      // Timeline Replay & OSRM Route Geometry endpoints
      const replayRes = await fetch(`${base}/api/v1/replay`, { headers: authHeaders });
      expect(replayRes.status).toBe(200);
      const replayJson = (await replayRes.json()) as { frames: unknown[] };
      expect(replayJson.frames.length).toBeGreaterThanOrEqual(1);

      const geomRes = await fetch(`${base}/api/v1/routes/geometry?from=N-D1&to=N-H1`, {
        headers: authHeaders,
      });
      expect(geomRes.status).toBe(200);
      const geomJson = (await geomRes.json()) as {
        coordinates: [number, number][];
        googleMapsDirUrl: string;
      };
      expect(geomJson.coordinates.length).toBeGreaterThanOrEqual(2);
      expect(geomJson.googleMapsDirUrl).toContain('https://www.google.com/maps/dir/');

      const gpxRes = await fetch(`${base}/api/v1/routes/export.gpx?from=N-D1&to=N-H1`, {
        headers: authHeaders,
      });
      expect(gpxRes.status).toBe(200);
      expect(gpxRes.headers.get('content-type')).toContain('application/gpx+xml');
      const gpxText = await gpxRes.text();
      expect(gpxText).toContain('<gpx');
      expect(gpxText).toContain('NavIC');

      // CSP, Origin-aware CORS & Zod payload hardening
      const secHealth = await fetch(`${base}/api/v1/health`, {
        headers: { Origin: 'https://pathweave-swarm-logistics.onrender.com' },
      });
      const csp = secHealth.headers.get('content-security-policy') ?? '';
      expect(csp).toContain("default-src 'self'");
      expect(csp).toContain("object-src 'none'");
      expect(secHealth.headers.get('access-control-allow-origin')).toBe(
        'https://pathweave-swarm-logistics.onrender.com'
      );

      const blockedCors = await fetch(`${base}/api/v1/health`, {
        headers: { Origin: 'https://untrusted-origin.example' },
      });
      expect(blockedCors.headers.get('access-control-allow-origin')).toBeNull();

      const badControl = await fetch(`${base}/api/v1/control`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({ speedMultiplier: 99, stepTicks: 500 }),
      });
      expect(badControl.status).toBe(400);

      const badVehAction = await fetch(`${base}/api/v1/vehicles/VEH-1/action`, {
        method: 'POST',
        headers: authJsonHeaders,
        body: JSON.stringify({ action: 'SELF_DESTRUCT' }),
      });
      expect(badVehAction.status).toBe(400);
    } finally {
      cfgSpy.mockRestore();
      userSpy.mockRestore();
      rlsSpy.mockRestore();
      server.close();
    }
  }, 25_000);

  it('enforces Admin / Higher-Rank Admin RBAC for secret demo auth codes and signed demo sessions', async () => {
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    const cfgSpy = vi.spyOn(supabaseAdminModule, 'isSupabaseConfigured').mockReturnValue(true);
    const userSpy = vi.spyOn(supabaseAdminModule, 'getSupabaseAdmin').mockReturnValue({
      auth: {
        getUser: async (token: string) => {
          const users: Record<string, { id: string; email: string }> = {
            'jwt-officer': { id: '22222222-2222-4222-8222-222222222222', email: 'officer@unit.test' },
            'jwt-admin': { id: '33333333-3333-4333-8333-333333333333', email: 'admin@unit.test' },
            'jwt-supreme': { id: '44444444-4444-4444-8444-444444444444', email: 'supreme@unit.test' },
          };
          const found = users[token];
          return found
            ? { data: { user: found }, error: null }
            : { data: { user: null }, error: { message: 'Invalid' } };
        },
      },
      rpc: async () => ({ data: { valid: false, reason: 'Invalid secret auth code' }, error: null }),
    } as never);
    const rlsSpy = vi.spyOn(supabaseAdminModule, 'getSupabaseForUser').mockReturnValue(null);
    const rankSpy = vi
      .spyOn(demoAccessService, 'resolveCommanderRank')
      .mockImplementation(async (userId) => {
        if (userId.startsWith('3333')) return 'ADMIN';
        if (userId.startsWith('4444')) return 'SUPREME_COMMANDER';
        return 'FIELD_OFFICER';
      });

    try {
      // 1. Field Officer CANNOT generate or list secret demo codes
      const officerGen = await fetch(`${base}/api/v1/admin/demo-codes`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-officer', 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Unauthorized Attempt', expiresInHours: 12, maxUses: 3 }),
      });
      expect(officerGen.status).toBe(403);

      // 2. Admin CAN generate a secret demo auth code
      const adminGen = await fetch(`${base}/api/v1/admin/demo-codes`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ label: 'Judge Hackathon Pass', expiresInHours: 12, maxUses: 2 }),
      });
      expect(adminGen.status).toBe(201);
      const genJson = (await adminGen.json()) as {
        secretCode: string;
        record: { id: string; codePrefix: string };
      };
      expect(genJson.secretCode).toMatch(/^PW-/);

      // 3. Invalid secret auth code is rejected
      const badCode = await fetch(`${base}/api/v1/auth/demo-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretCode: 'PW-INVALID-CODE-0000' }),
      });
      expect(badCode.status).toBe(401);

      // 4. Valid secret auth code unlocks signed pw_demo.* token
      const redeem = await fetch(`${base}/api/v1/auth/demo-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretCode: genJson.secretCode, fullName: 'Hackathon Judge' }),
      });
      expect(redeem.status).toBe(200);
      const redeemJson = (await redeem.json()) as { accessToken: string };
      expect(redeemJson.accessToken.startsWith('pw_demo.')).toBe(true);

      // 5. Demo token works on Command Center features, but is BLOCKED from Admin endpoints
      const demoStateRes = await fetch(`${base}/api/v1/state`, {
        headers: { Authorization: `Bearer ${redeemJson.accessToken}` },
      });
      expect(demoStateRes.status).toBe(200);

      const demoAdminAttempt = await fetch(`${base}/api/v1/admin/demo-codes`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${redeemJson.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ label: 'Escalation Attempt' }),
      });
      expect(demoAdminAttempt.status).toBe(403);

      // 6. Tampered demo token is rejected
      const tamperedRes = await fetch(`${base}/api/v1/state`, {
        headers: { Authorization: `Bearer ${redeemJson.accessToken}tampered` },
      });
      expect(tamperedRes.status).toBe(401);

      // 7. Standard ADMIN cannot promote ranks (SUPREME_COMMANDER only)
      const adminPromote = await fetch(`${base}/api/v1/admin/ranks`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-admin', 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetEmail: 'officer@unit.test', rankRole: 'ADMIN' }),
      });
      expect(adminPromote.status).toBe(403);

      // 8. Admin revokes code, and subsequent redemption is blocked
      const revokeRes = await fetch(`${base}/api/v1/admin/demo-codes/${genJson.record.id}`, {
        method: 'DELETE',
        headers: { Authorization: 'Bearer jwt-admin' },
      });
      expect(revokeRes.status).toBe(200);

      const postRevokeRedeem = await fetch(`${base}/api/v1/auth/demo-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretCode: genJson.secretCode }),
      });
      expect(postRevokeRedeem.status).toBe(401);

      // 9. Per-user simulation isolation: officer scenario switch & chaos must not affect admin
      const switchOfficer = await fetch(`${base}/api/v1/scenario`, {
        method: 'POST',
        headers: { Authorization: 'Bearer jwt-officer', 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioId: 'mountain-seismic' }),
      });
      expect(switchOfficer.status).toBe(200);
      expect(((await switchOfficer.json()) as { scenarioId: string }).scenarioId).toBe(
        'mountain-seismic'
      );

      const adminState = await fetch(`${base}/api/v1/state`, {
        headers: { Authorization: 'Bearer jwt-admin' },
      });
      expect(adminState.status).toBe(200);
      expect(((await adminState.json()) as { scenarioId: string }).scenarioId).toBe(
        'coastal-cyclone'
      );
    } finally {
      cfgSpy.mockRestore();
      userSpy.mockRestore();
      rlsSpy.mockRestore();
      rankSpy.mockRestore();
      server.close();
    }
  });
});
