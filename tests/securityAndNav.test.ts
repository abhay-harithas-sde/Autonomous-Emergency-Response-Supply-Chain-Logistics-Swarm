import { describe, expect, it } from 'vitest';
import {
  generatePlainSecretCode,
  hashSecretCode,
  signDemoToken,
  verifyDemoToken,
} from '../server/engine/demoAccessService';
import {
  buildNavicGpxCorridor,
  computeNavicConstellationStatus,
} from '../server/engine/geoNavIntegrations';
import { SimulationManager } from '../server/engine/simulationManager';
import { errorHandler, securityHeaders } from '../server/middleware/security';

describe('Security Tokens, NavIC PNT & Multi-User Session Manager', () => {
  it('hashes secret codes case-insensitively and preserves PW-XXXX-XXXX-XXXX format', () => {
    const code = generatePlainSecretCode();
    expect(code).toMatch(/^PW-[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
    expect(hashSecretCode(code)).toBe(hashSecretCode(`  ${code.toLowerCase()}  `));
  });

  it('verifies HMAC-signed demo tokens and rejects expired or tampered tokens', () => {
    const valid = signDemoToken({
      userId: 'demo-user-1',
      email: 'judge@pathweave.test',
      fullName: 'Judge One',
      codeId: 'code-1',
      iat: Date.now() - 1000,
      exp: Date.now() + 60_000,
    });
    const decoded = verifyDemoToken(valid);
    expect(decoded?.userId).toBe('demo-user-1');

    expect(verifyDemoToken(`${valid}tamper`)).toBeNull();

    const expired = signDemoToken({
      userId: 'demo-user-2',
      email: 'expired@pathweave.test',
      fullName: 'Expired',
      codeId: 'code-2',
      iat: Date.now() - 120_000,
      exp: Date.now() - 5000,
    });
    expect(verifyDemoToken(expired)).toBeNull();
  });

  it('computes NavIC 7-satellite coverage metrics inside India and OUTSIDE remotely', () => {
    const chennai = computeNavicConstellationStatus({
      lat: 12.92,
      lng: 80.18,
      zoom: 10,
      regionLabel: 'Chennai Coast',
    });
    expect(chennai.coverageZone).toBe('PRIMARY_INDIA');
    expect(chennai.totalTracked).toBe(7);
    expect(chennai.lockedCount).toBe(7);
    expect(chennai.pdopEstimate).toBeLessThan(2.5);

    const pacific = computeNavicConstellationStatus({
      lat: 0,
      lng: -120,
      zoom: 5,
      regionLabel: 'Pacific Ocean',
    });
    expect(pacific.coverageZone).toBe('OUTSIDE');
    expect(pacific.lockedCount).toBe(0);
  });

  it('escapes XML entities cleanly in NavIC GPX 1.1 corridor exports', () => {
    const navic = computeNavicConstellationStatus({
      lat: 12.92,
      lng: 80.18,
      zoom: 10,
      regionLabel: 'Bayfall',
    });
    const gpx = buildNavicGpxCorridor(
      {
        id: 'N-D1',
        name: 'Depot <Alpha> & North',
        x: 100,
        y: 100,
        kind: 'DEPOT',
        elevationM: 50,
        status: 'OPERATIONAL',
      },
      {
        id: 'N-H1',
        name: 'Hub "Beta"',
        x: 300,
        y: 250,
        kind: 'HUB',
        elevationM: 30,
        status: 'OPERATIONAL',
      },
      [
        [12.9, 80.1],
        [12.95, 80.2],
      ],
      navic
    );

    expect(gpx).toContain('<gpx version="1.1"');
    expect(gpx).toContain('Depot &lt;Alpha&gt; &amp; North');
    expect(gpx).toContain('Hub &quot;Beta&quot;');
  });

  it('isolates simulation engines across distinct commander IDs', () => {
    const manager = new SimulationManager();
    const cmdA = manager.getEngine('commander-a');
    const cmdB = manager.getEngine('commander-b');

    expect(cmdA).not.toBe(cmdB);
    expect(manager.getActiveCount()).toBe(2);

    cmdA.resetScenario('mountain-seismic');
    expect(cmdA.getState().scenarioId).toBe('mountain-seismic');
    expect(cmdB.getState().scenarioId).toBe('coastal-cyclone');
  });

  it('sets defensive securityHeaders allowing same-origin GNSS and redacts production errors', () => {
    const headers: Record<string, string> = {};
    const mockRes = {
      setHeader: (k: string, v: string) => {
        headers[k] = v;
      },
      statusCode: 200,
      body: undefined as unknown,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(payload: unknown) {
        this.body = payload;
        return this;
      },
    };
    let nextCalled = false;
    securityHeaders({} as never, mockRes as never, () => {
      nextCalled = true;
    });
    expect(nextCalled).toBe(true);
    expect(headers['X-Content-Type-Options']).toBe('nosniff');
    expect(headers['Permissions-Policy']).toContain('geolocation=(self)');

    const prevEnv = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      errorHandler(new Error('secret db string'), {} as never, mockRes as never, () => undefined);
      expect(mockRes.statusCode).toBe(500);
      expect((mockRes.body as { detail?: string }).detail).toBeUndefined();
    } finally {
      process.env.NODE_ENV = prevEnv;
    }
  });
});
