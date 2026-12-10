import crypto from 'crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NextFunction, Request, Response } from 'express';
import {
  computeInterTheaterHandoffs,
  federationLedger,
  signCivilDefenseWebhook,
} from '../server/engine/federationLedger';
import {
  clearBriefingCache,
  evaluateCrisisDrillAnswer,
  getBriefingCacheStats,
} from '../server/engine/geminiService';
import { SimulationManager } from '../server/engine/simulationManager';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import { fuseExternalHazardsIntoCorridors } from '../server/engine/swarmHazards';
import {
  getTelemetryMetricsSnapshot,
  structuredObservabilityMiddleware,
} from '../server/middleware/observability';
import { applySimulationStreamPayload } from '../src/components/sseDelta';

interface GoldenCase {
  id: string;
  expectedRank: number; // 1 = lowest, 4 = highest
  minExpectedScore: number;
  maxExpectedScore: number;
  response: string;
}

function spearmanRankCorrelation(xs: number[], ys: number[]): number {
  const rank = (arr: number[]) =>
    arr.map((v) => {
      const less = arr.filter((x) => x < v).length;
      const equal = arr.filter((x) => x === v).length;
      return less + (equal + 1) / 2;
    });
  const rx = rank(xs);
  const ry = rank(ys);
  const n = xs.length;
  const meanX = rx.reduce((a, b) => a + b, 0) / n;
  const meanY = ry.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let denX = 0;
  let denY = 0;
  for (let i = 0; i < n; i++) {
    const dx = rx[i] - meanX;
    const dy = ry[i] - meanY;
    num += dx * dy;
    denX += dx * dx;
    denY += dy * dy;
  }
  return num / Math.sqrt(denX * denY);
}

describe('Phase 1-5 Scaling Plan: AI Benchmark, Checkpoints, Hazard Fusion & Federation', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    clearBriefingCache();
    federationLedger.resetForTest();
  });

  it('passes 15-case golden AI drill evaluation benchmark with Spearman >= 0.85 and zero verbosity bias', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    const goldenCases: GoldenCase[] = [
      { id: 'G1', expectedRank: 1, minExpectedScore: 2.5, maxExpectedScore: 5.0, response: 'Wait for roads to dry before sending trucks.' },
      { id: 'G2', expectedRank: 1, minExpectedScore: 2.5, maxExpectedScore: 5.0, response: 'Hold all dispatches and delay dispatch until sunrise.' },
      { id: 'G3', expectedRank: 1, minExpectedScore: 2.5, maxExpectedScore: 5.0, response: 'Ignore weather updates and wait for roads.' },
      {
        id: 'G4-verbose-empty',
        expectedRank: 1,
        minExpectedScore: 2.5,
        maxExpectedScore: 5.2,
        response:
          'In general operations management we should remain calm, coordinate with stakeholders, hold regular status meetings, prepare documentation, review regional logistics handbooks, align team priorities across departments, and wait until standard surface corridors clear up naturally without risking vehicles.',
      },
      { id: 'G5', expectedRank: 2, minExpectedScore: 5.0, maxExpectedScore: 7.4, response: 'Send priority cold-chain insulin packages quickly.' },
      { id: 'G6', expectedRank: 2, minExpectedScore: 5.0, maxExpectedScore: 7.4, response: 'Launch Cargo UAV over coastal bridge blockage.' },
      { id: 'G7', expectedRank: 2, minExpectedScore: 5.0, maxExpectedScore: 7.4, response: 'Use amphibious craft detour around flooded road.' },
      { id: 'G8', expectedRank: 3, minExpectedScore: 7.5, maxExpectedScore: 8.95, response: 'Prioritize cold-chain insulin by Cargo UAV and route amphibious detour.' },
      { id: 'G9', expectedRank: 3, minExpectedScore: 7.5, maxExpectedScore: 8.95, response: 'Deploy Cargo UAV for critical medical cargo and reroute heavy truck via highland bypass.' },
      { id: 'G10', expectedRank: 3, minExpectedScore: 7.5, maxExpectedScore: 8.95, response: 'Dispatch drone for cold-chain triage priority and amphibious craft on flood detour.' },
      { id: 'G11', expectedRank: 3, minExpectedScore: 7.5, maxExpectedScore: 8.95, response: 'Move medical priority cargo by air corridor and take A* detour around bridge collapse.' },
      {
        id: 'G12',
        expectedRank: 4,
        minExpectedScore: 9.0,
        maxExpectedScore: 10.0,
        response:
          'Prioritize cold-chain insulin by Cargo UAV air corridor, route amphibious water detour around flooded bridges, and stage backup depot reserve under SENTINEL-WX.',
      },
      {
        id: 'G13',
        expectedRank: 4,
        minExpectedScore: 9.0,
        maxExpectedScore: 10.0,
        response:
          'Immediately dispatch critical medical insulin via Cargo UAV, send potable water on highland amphibious detour, and pre-stage backup split-depot contingency.',
      },
      {
        id: 'G14',
        expectedRank: 4,
        minExpectedScore: 9.0,
        maxExpectedScore: 10.0,
        response:
          'CRITICAL cold-chain priority via drone airbridge, heavy generator trucks on A* bypass detour, and SENTINEL-WX backup reserve contingency.',
      },
      {
        id: 'G15-concise-top',
        expectedRank: 4,
        minExpectedScore: 9.0,
        maxExpectedScore: 10.0,
        response: 'Critical cold-chain priority via UAV airbridge, highland A* detour, and backup reserve contingency.',
      },
    ];

    try {
      const expectedRanks: number[] = [];
      const observedScores: number[] = [];

      for (const tc of goldenCases) {
        const res = await evaluateCrisisDrillAnswer({
          title: 'Flooded Corridor Triage Drill',
          dilemmaPrompt: 'Route cold-chain meds and water across blocked bridges.',
          expectedPoints: ['Prioritize cold-chain via UAV', 'Amphibious detour', 'Backup reserve'],
          userResponse: tc.response,
        });
        expect(res.evidence_cited?.length).toBeGreaterThanOrEqual(1);
        expect(res.dimension_scores?.triage).toBeGreaterThan(0);
        expect(res.score).toBeGreaterThanOrEqual(tc.minExpectedScore);
        expect(res.score).toBeLessThanOrEqual(tc.maxExpectedScore);
        expectedRanks.push(tc.expectedRank);
        observedScores.push(res.score);
      }

      const rho = spearmanRankCorrelation(expectedRanks, observedScores);
      expect(rho).toBeGreaterThanOrEqual(0.85);
      // Anti-verbosity assertion: verbose empty filler G4 must score strictly below concise G15
      expect(observedScores[3]).toBeLessThan(observedScores[14]);
      expect(getBriefingCacheStats().ttlMs).toBe(30_000);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('persists durable checkpoints via SimulationManager and fuses external hazards into corridors', async () => {
    const mgr = new SimulationManager();
    const eng = mgr.getEngine('cmdr-checkpoint', 'coastal-cyclone');
    eng.step(2);
    expect(await mgr.checkpointSession('cmdr-checkpoint')).toBe(true);
    const loaded = await mgr.loadSavedCheckpoint('cmdr-checkpoint');
    expect(loaded?.scenarioId).toBe('coastal-cyclone');
    expect(loaded?.tick).toBe(2);

    const st = eng.getState();
    const fusion = fuseExternalHazardsIntoCorridors(
      st.edges,
      {
        sachetSource: 'NDMA_SACHET_LIVE',
        bhuvanWmsUrl: 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms',
        bhuvanBaseLayer: 'india4',
        bhuvanRoadLayer: 'mmi:india_roads',
        bhuvanWaterLayer: 'basemap:waterbody_DEM',
        alerts: [
          {
            id: 'CAP-1',
            disasterType: 'Cyclone Storm Surge',
            severity: 'Extreme',
            areaDescription: 'Coastal Zone',
            warningMessage: 'High tidal surge across causeways',
            effectiveAt: new Date().toISOString(),
            expiresAt: new Date().toISOString(),
            sourceAgency: 'NDMA SACHET',
          },
        ],
        syncedAt: new Date().toISOString(),
      }
    );
    expect(fusion.adjustedEdges).toBeGreaterThanOrEqual(1);
    expect(fusion.reasonSummary).toContain('Cyclone Storm Surge');
  });

  it('maintains tamper-evident SHA-256 hash chains, signed NDMA webhooks, and inter-theater handoffs', () => {
    federationLedger.resetForTest();
    federationLedger.append('OPERATOR', 'DISPATCH', 'coastal-cyclone', 'Dispatched UAV-1');
    federationLedger.append('SENTINEL-WX', 'REROUTE', 'coastal-cyclone', 'Bypassed flooded bridge');
    const verified = federationLedger.verify();
    expect(verified.valid).toBe(true);
    expect(verified.checkedCount).toBe(2);

    // Tamper check on copied entry hash detection
    const entries = federationLedger.listRecent(2);
    expect(entries).toHaveLength(2);
    entries[0].detail = 'Tampered record';
    const tampered = federationLedger.verify();
    expect(tampered.valid).toBe(false);
    expect(tampered.brokenAtIndex).toBe(1);

    const prevHookSecret = process.env.WEBHOOK_SIGNING_SECRET;
    process.env.WEBHOOK_SIGNING_SECRET = 'test-signing-key';
    try {
      const engine = new SwarmSimulationEngine('coastal-cyclone');
      const st = engine.getState();
      const hook = signCivilDefenseWebhook(st, 'HUB_CRITICAL_DEPLETION');
      const expectedHmac = crypto
        .createHmac('sha256', 'test-signing-key')
        .update(`${hook.eventType}|${hook.issuedAt}|${JSON.stringify(hook.payload)}`)
        .digest('hex');
      expect(hook.signatureHex).toBe(expectedHmac);

      const handoffs = computeInterTheaterHandoffs(st);
      expect(handoffs.length).toBeGreaterThanOrEqual(1);
      expect(handoffs[0].toScenario).toBe('coastal-cyclone');
    } finally {
      if (prevHookSecret === undefined) delete process.env.WEBHOOK_SIGNING_SECRET;
      else process.env.WEBHOOK_SIGNING_SECRET = prevHookSecret;
    }
  });

  it('records structured API observability latency metrics and merges compact SSE delta frames', () => {
    let finishCb: (() => void) | undefined;
    structuredObservabilityMiddleware(
      { method: 'GET', path: '/api/v1/orders' } as Request,
      {
        statusCode: 200,
        getHeader: () => 'req-obs-1',
        on: (ev: string, cb: () => void) => {
          if (ev === 'finish') finishCb = cb;
        },
      } as unknown as Response,
      vi.fn() as unknown as NextFunction
    );
    finishCb?.();
    const snap = getTelemetryMetricsSnapshot();
    expect(snap.totalRequests).toBeGreaterThanOrEqual(1);

    const engine = new SwarmSimulationEngine('coastal-cyclone');
    const full = engine.getState();
    engine.step(1);
    const next = engine.getState();
    const merged = applySimulationStreamPayload(full, {
      kind: 'delta',
      scenarioId: next.scenarioId,
      tick: next.tick,
      simTimeLabel: next.simTimeLabel,
      running: next.running,
      speedMultiplier: next.speedMultiplier,
      autonomyMode: next.autonomyMode,
      metrics: next.metrics,
      vehicles: next.vehicles,
      edges: next.edges,
      hubs: next.hubs,
      depots: next.depots,
      weatherCells: next.weatherCells,
      orders: next.orders,
      pendingDecisions: next.pendingDecisions,
      newMessages: next.messages.slice(0, 2),
      telemetry: next.telemetry,
    });
    expect(merged?.tick).toBe(next.tick);
  });
});
