import { describe, expect, it } from 'vitest';
import type { AddressInfo } from 'net';
import { CircuitBreaker } from '../server/engine/resilience';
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
  it('serves health, security headers, resilience, CSV, Postman, audit, and validates inputs', async () => {
    const server = app.listen(0);
    const port = (server.address() as AddressInfo).port;
    const base = `http://127.0.0.1:${port}`;

    try {
      const healthRes = await fetch(`${base}/api/v1/health`);
      expect(healthRes.status).toBe(200);
      expect(healthRes.headers.get('x-content-type-options')).toBe('nosniff');
      expect(healthRes.headers.get('x-frame-options')).toBe('SAMEORIGIN');
      const healthJson = (await healthRes.json()) as { ok: boolean; service: string };
      expect(healthJson.ok).toBe(true);
      expect(healthJson.service).toBe('PathWeave');

      const resRes = await fetch(`${base}/api/v1/system/resilience`);
      expect(resRes.status).toBe(200);
      const resJson = (await resRes.json()) as { breakers: { name: string }[] };
      expect(resJson.breakers.length).toBe(3);

      const postmanRes = await fetch(`${base}/api/v1/postman.json`);
      expect(postmanRes.status).toBe(200);
      const postmanJson = (await postmanRes.json()) as { item: unknown[] };
      expect(postmanJson.item.length).toBeGreaterThan(8);

      const csvRes = await fetch(`${base}/api/v1/export/orders.csv`);
      expect(csvRes.status).toBe(200);
      expect(csvRes.headers.get('content-type')).toContain('text/csv');
      const csvText = await csvRes.text();
      expect(csvText.split('\n')[0]).toContain('hubName,supply,quantity');

      const auditRes = await fetch(`${base}/api/v1/audit`);
      expect(auditRes.status).toBe(200);
      const auditJson = (await auditRes.json()) as { total: number };
      expect(auditJson.total).toBeGreaterThan(0);

      const badOrder = await fetch(`${base}/api/v1/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ hubId: 'HUB-1', quantity: -5 }),
      });
      expect(badOrder.status).toBe(400);

      // Drills generate -> evaluate -> duplicate submission prevention
      const drillGen = await fetch(`${base}/api/v1/drills/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ difficulty: 'Severe' }),
      });
      expect(drillGen.status).toBe(201);
      const drillData = (await drillGen.json()) as { id: string; expectedPoints?: unknown };
      expect(drillData.expectedPoints).toBeUndefined();

      const drillEval = await fetch(`${base}/api/v1/drills/evaluate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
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
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          drillId: drillData.id,
          userResponse: 'Duplicate attempt should be blocked.',
        }),
      });
      expect(dupEval.status).toBe(409);

      // Saved missions CRUD & favourite
      const saveMission = await fetch(`${base}/api/v1/missions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Test Snapshot' }),
      });
      expect(saveMission.status).toBe(201);
      const missionObj = (await saveMission.json()) as { id: string };
      const patchMission = await fetch(`${base}/api/v1/missions/${missionObj.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isFavourite: true }),
      });
      expect(patchMission.status).toBe(200);
      expect(((await patchMission.json()) as { isFavourite: boolean }).isFavourite).toBe(true);

      // Timeline Replay & OSRM Route Geometry endpoints
      const replayRes = await fetch(`${base}/api/v1/replay`);
      expect(replayRes.status).toBe(200);
      const replayJson = (await replayRes.json()) as { frames: unknown[] };
      expect(replayJson.frames.length).toBeGreaterThanOrEqual(1);

      const geomRes = await fetch(`${base}/api/v1/routes/geometry?from=N-D1&to=N-H1`);
      expect(geomRes.status).toBe(200);
      const geomJson = (await geomRes.json()) as { coordinates: [number, number][] };
      expect(geomJson.coordinates.length).toBeGreaterThanOrEqual(2);
    } finally {
      server.close();
    }
  });
});
