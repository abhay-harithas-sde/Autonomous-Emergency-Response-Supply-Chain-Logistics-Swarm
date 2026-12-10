import type { AddressInfo } from 'net';
import { describe, expect, it, vi } from 'vitest';
import { buildDeterministicBriefing } from '../server/engine/aiBriefing';
import {
  demoAccessService,
  DemoAccessCodeService,
  verifyDemoToken,
} from '../server/engine/demoAccessService';
import {
  clearBriefingCache,
  evaluateCrisisDrillAnswer,
  getBriefingCacheStats,
} from '../server/engine/geminiService';
import { fetchOsrmRoadGeometry } from '../server/engine/osrmIntegration';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import { fetchOpenMeteoWeather } from '../server/engine/weatherIntegration';
import { app } from '../server/index';

describe('Deep Branch Coverage: Demo Vault, Weather Codes, AI Briefings & Route Guards', () => {
  it('covers DemoAccessCodeService generate, maxUses limit, expiry, revoke, and token edge cases', async () => {
    const svc = new DemoAccessCodeService();
    const { secretCode, record } = await svc.generateCode({
      adminId: 'adm-1',
      adminEmail: 'supreme@pathweave.test',
      adminRank: 'SUPREME_COMMANDER',
      label: 'Branch Test Pass',
      expiresInHours: 1,
      maxUses: 1,
    });
    expect(record.storage).toBe('SERVER_MEMORY');
    expect((await svc.listCodes()).length).toBeGreaterThanOrEqual(1);

    const ok = await svc.redeemSecretCode(secretCode, 'Tester One');
    expect(ok.valid).toBe(true);
    const exhausted = await svc.redeemSecretCode(secretCode, 'Tester Two');
    expect(exhausted.valid).toBe(false);
    expect(exhausted.reason).toContain('maximum uses');

    expect(await svc.revokeCode(record.id)).toBe(true);
    expect(await svc.revokeCode('nonexistent-id')).toBe(false);
    const revoked = await svc.redeemSecretCode(secretCode, 'Tester Three');
    expect(revoked.valid).toBe(false);
    expect(revoked.reason).toContain('revoked');

    const expiredPair = await svc.generateCode({
      adminId: 'adm-1',
      adminEmail: 'supreme@pathweave.test',
      adminRank: 'ADMIN',
      label: 'Expired Pass',
      expiresInHours: -1,
      maxUses: 2,
    });
    const expRedeem = await svc.redeemSecretCode(expiredPair.secretCode, 'Tester Four');
    expect(expRedeem.valid).toBe(false);
    expect(expRedeem.reason).toContain('expired');

    const rankRes = await svc.updateCommanderRank('officer@pathweave.test', 'ADMIN');
    expect(rankRes.ok).toBe(false);

    expect(verifyDemoToken('invalid-token')).toBeNull();
    expect(verifyDemoToken('pw_demo.nodot')).toBeNull();
    expect(verifyDemoToken('pw_demo.a.')).toBeNull();
  });

  it('covers buildDeterministicBriefing question modes, offline depots, and supervised approvals', () => {
    const eng = new SwarmSimulationEngine('river-dam-breach');
    eng.setAutonomyMode('SUPERVISED');
    eng.injectChaosEvent({ type: 'DEPOT_OUTAGE' });
    eng.step(4);
    const st = eng.getState();

    const b1 = buildDeterministicBriefing(st, 'What road route and flood risk exist?');
    const b2 = buildDeterministicBriefing(st, 'Check depot supply shortage levels');
    const b3 = buildDeterministicBriefing(st, 'What uav fleet vehicle assets are idle?');
    expect(b1.summary).toContain('Route Integrity');
    expect(b2.summary).toContain('regional depots online');
    expect(b3.summary).toContain('Fleet telemetry');
    expect(b1.risks.length).toBeGreaterThan(0);
    expect(b1.recommendations.length).toBeGreaterThan(0);
  });

  it('covers fetchOpenMeteoWeather WMO codes and HTTP error fallback paths', async () => {
    const origFetch = globalThis.fetch;
    const codes = [0, 2, 45, 55, 65, 75, 82, 95, 79];
    try {
      for (const wmo of codes) {
        globalThis.fetch = vi.fn(async () =>
          new Response(
            JSON.stringify({
              current: {
                temperature_2m: 28,
                precipitation: 12,
                cloud_cover: 60,
                weather_code: wmo,
                wind_speed_10m: 25,
                wind_gusts_10m: 45,
              },
              hourly: {
                time: ['2026-12-10T00:00', '2026-12-10T03:00', '2026-12-10T06:00', '2026-12-10T09:00'],
                precipitation: [1, 2, 3, 4],
                wind_speed_10m: [20, 25, 30, 35],
              },
            }),
            { status: 200 }
          )
        ) as unknown as typeof fetch;
        const wx = await fetchOpenMeteoWeather({ lat: 12.9, lng: 80.1, zoom: 10, regionLabel: 'Test' });
        expect(wx.source).toBe('OPEN_METEO_API');
        expect(wx.weatherLabel.length).toBeGreaterThan(3);
      }

      globalThis.fetch = vi.fn(async () =>
        new Response(JSON.stringify({ current: { temperature_2m: 24 }, hourly: {} }), { status: 200 })
      ) as unknown as typeof fetch;
      const sparse = await fetchOpenMeteoWeather({ lat: 12.9, lng: 80.1, zoom: 10, regionLabel: 'Sparse' });
      expect(sparse.hourlyForecast.length).toBe(8);

      const eng = new SwarmSimulationEngine('coastal-cyclone');
      const st = eng.getState();
      globalThis.fetch = vi.fn(async () =>
        new Response(
          JSON.stringify({
            routes: [{ distance: 12400, duration: 900, geometry: { coordinates: [[80.1, 12.9], [80.2, 13.0]] } }],
          }),
          { status: 200 }
        )
      ) as unknown as typeof fetch;
      const osrmOk = await fetchOsrmRoadGeometry(st.nodes[0], st.nodes[1], st.geoAnchor);
      expect(osrmOk.source).toBe('OSRM_API');

      clearBriefingCache();
      expect(getBriefingCacheStats().entries).toBe(0);
      const lowDrill = await evaluateCrisisDrillAnswer({
        title: 'Wait Test',
        dilemmaPrompt: 'Flooded bridge',
        expectedPoints: ['UAV'],
        userResponse: 'Wait for roads to clear and delay dispatch.',
      });
      expect(lowDrill.result).toBe('Needs Improvement');

      globalThis.fetch = vi.fn(async () => new Response('fail', { status: 503 })) as unknown as typeof fetch;
      const fallback = await fetchOpenMeteoWeather({ lat: 12.9, lng: 80.1, zoom: 10, regionLabel: 'Fail' });
      expect(fallback.source).toBe('SYNTHETIC_MODEL');
    } finally {
      globalThis.fetch = origFetch;
    }
  });

  it('covers validation errors, 404 corridor guards, audit filters, and health probes over HTTP', async () => {
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const issued = await demoAccessService.generateCode({
        adminId: 'adm-http',
        adminEmail: 'adm@pathweave.test',
        adminRank: 'ADMIN',
        label: 'HTTP Branch Suite',
        expiresInHours: 1,
        maxUses: 5,
      });
      const authRes = await fetch(`${base}/api/v1/auth/demo-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretCode: issued.secretCode, fullName: 'HTTP Tester' }),
      });
      const { accessToken } = (await authRes.json()) as { accessToken: string };
      const headers = { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' };

      expect((await fetch(`${base}/api/v1/auth/demo-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ secretCode: 'PW-NOPE-0000-0000', fullName: 'Bad' }),
      })).status).toBe(401);

      expect((await fetch(`${base}/api/v1/health/live`)).status).toBe(200);
      expect((await fetch(`${base}/api/v1/health/ready`)).status).toBe(200);
      expect((await fetch(`${base}/api/v1/system/config-status`)).status).toBe(200);
      expect((await fetch(`${base}/api/v1/scenarios`)).status).toBe(200);
      expect((await fetch(`${base}/api/v1/openapi.json`, { headers })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/audit?actor=SENTINEL-WX&severity=critical`, { headers })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/storm-forecast?ticks=8`, { headers })).status).toBe(200);

      expect((await fetch(`${base}/api/v1/orders`, { headers })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/vehicles`, { headers })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/navigation/status`, { headers })).status).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/federation/webhook-preview?eventType=FEDERATION_HANDOFF_READY`, { headers })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/federation/webhook-preview?eventType=UNKNOWN_DEFAULT`, { headers })).status
      ).toBe(200);

      expect(
        (await fetch(`${base}/api/v1/control`, { method: 'POST', headers, body: JSON.stringify({ running: false, speedMultiplier: 2, autonomyMode: 'SUPERVISED', stepTicks: 1 }) })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/chaos`, { method: 'POST', headers, body: JSON.stringify({ type: 'CLEAR_MANUAL' }) })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/vehicles/VEH-1/action`, { method: 'POST', headers, body: JSON.stringify({ action: 'REFUEL' }) })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/depots/DEP-1/toggle`, { method: 'POST', headers })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/edges/E-1/toggle`, { method: 'POST', headers })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/decisions/DEC-MISSING/approve`, { method: 'POST', headers })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/decisions/DEC-MISSING/reject`, { method: 'POST', headers })).status
      ).toBe(200);
      expect(
        (await fetch(`${base}/api/v1/admin/ranks`, { method: 'POST', headers, body: JSON.stringify({ targetEmail: 'x@test.com', rankRole: 'ADMIN' }) })).status
      ).toBe(403);

      expect(
        (await fetch(`${base}/api/v1/orders`, { method: 'POST', headers, body: JSON.stringify({ hubId: '' }) })).status
      ).toBe(400);
      expect(
        (await fetch(`${base}/api/v1/routes/analyze?from=`, { headers })).status
      ).toBe(400);
      expect(
        (await fetch(`${base}/api/v1/routes/geometry?from=BAD&to=BAD2`, { headers })).status
      ).toBe(400);
      expect(
        (await fetch(`${base}/api/v1/routes/export.gpx?from=BAD&to=BAD2`, { headers })).status
      ).toBe(400);
      expect(
        (await fetch(`${base}/api/v1/admin/demo-codes`, { headers })).status
      ).toBe(403);
    } finally {
      server.close();
    }
  });
});
