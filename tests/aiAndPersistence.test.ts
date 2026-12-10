import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildDeterministicBriefing, generateBriefing } from '../server/engine/aiBriefing';
import {
  evaluateCrisisDrillAnswer,
  generateCrisisDrillContent,
  generateRecoveryPlanContent,
} from '../server/engine/geminiService';
import { persistenceStore } from '../server/engine/persistenceStore';
import { SwarmSimulationEngine } from '../server/engine/swarmEngine';
import * as supabaseAdminModule from '../server/utils/supabaseAdmin';

describe('AI Services & Hybrid Persistence Store', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('generates deterministic tactical briefings with risks and recommendations', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const engine = new SwarmSimulationEngine('coastal-cyclone');
      const state = engine.getState();

      const det = buildDeterministicBriefing(state, 'Which hospital needs urgent insulin?');
      expect(det.mode).toBe('SWARM_SYNTHESIS');
      expect(det.headline.length).toBeGreaterThan(4);
      expect(det.recommendations.length).toBeGreaterThanOrEqual(2);

      const live = await generateBriefing(state, 'Status of flooded corridors?');
      expect(live.summary.length).toBeGreaterThan(20);
      expect(live.headline.length).toBeGreaterThan(4);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('synthesizes crisis drills, calibrated evaluations, and multi-day recovery schedules offline', async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;

    try {
      const state = new SwarmSimulationEngine('mountain-seismic').getState();

      const drill = await generateCrisisDrillContent(state, 'Severe');
      expect(drill.source).toBe('SWARM_SYNTHESIS');
      expect(drill.constraints.length).toBeGreaterThanOrEqual(2);
      expect(drill.expected_points.length).toBeGreaterThanOrEqual(3);

      const strongEval = await evaluateCrisisDrillAnswer({
        title: drill.title,
        dilemmaPrompt: drill.dilemma_prompt,
        expectedPoints: drill.expected_points,
        userResponse:
          'Deploy Cargo UAV immediately over air corridors for cold-chain insulin, and route Amphibious Craft on highland A* detour.',
      });
      expect(strongEval.score).toBeGreaterThanOrEqual(8);
      expect(strongEval.result).toBe('Strong');
      expect(strongEval.missing_points).toEqual([]);

      const weakEval = await evaluateCrisisDrillAnswer({
        title: drill.title,
        dilemmaPrompt: drill.dilemma_prompt,
        expectedPoints: drill.expected_points,
        userResponse: 'Wait for roads to dry before sending standard vans.',
      });
      expect(weakEval.score).toBeLessThan(strongEval.score);
      expect(weakEval.missing_points.length).toBeGreaterThanOrEqual(2);

      const plan = await generateRecoveryPlanContent(state, 5);
      expect(plan.total_days).toBe(5);
      expect(plan.milestones).toHaveLength(5);
    } finally {
      if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
    }
  });

  it('enforces user ownership and fallback CRUD across profiles, missions, drills, and notes', async () => {
    vi.spyOn(supabaseAdminModule, 'getSupabaseForUser').mockReturnValue(null);

    const userA = `test-user-a-${Date.now()}`;
    const userB = `test-user-b-${Date.now()}`;
    const state = new SwarmSimulationEngine('urban-grid-collapse').getState();

    const defaultProfile = await persistenceStore.getProfile(userA, 'a@unit.test');
    expect(defaultProfile.onboardingCompleted).toBe(false);

    const updatedProfile = await persistenceStore.upsertProfile(userA, 'a@unit.test', {
      fullName: 'Cmdr. Alpha',
      agency: 'NDMA Ops',
      experienceLevel: 'Swarm Director',
      preferredScenario: 'urban-grid-collapse',
      defaultAutonomyMode: 'SUPERVISED',
      alertThresholdHours: 4.5,
      onboardingCompleted: true,
    });
    expect(updatedProfile.fullName).toBe('Cmdr. Alpha');
    expect(updatedProfile.onboardingCompleted).toBe(true);

    const saved = await persistenceStore.saveMission(userA, 'Metro Rescue Alpha', state);
    const patched = await persistenceStore.patchMission(userA, saved.id, { isFavourite: true });
    expect(patched?.isFavourite).toBe(true);
    expect(await persistenceStore.patchMission(userB, saved.id, { isArchived: true })).toBeNull();
    expect(await persistenceStore.deleteMission(userB, saved.id)).toBe(false);
    expect(await persistenceStore.deleteMission(userA, saved.id)).toBe(true);

    const drill = await persistenceStore.createDrill({
      userId: userA,
      scenarioId: state.scenarioId,
      title: 'Cold-Chain Airbridge',
      dilemmaPrompt: 'Route cold-chain meds across flooded sector.',
      constraints: ['Bridge offline'],
      expectedPoints: ['Use UAV'],
      source: 'SWARM_SYNTHESIS',
    });
    expect(await persistenceStore.getDrillOwned(userB, drill.id)).toBeNull();
    expect((await persistenceStore.getDrillOwned(userA, drill.id))?.id).toBe(drill.id);

    const note = await persistenceStore.addNote(userA, state.scenarioId, 'North causeway flooded', 'tactical');
    expect(note.noteText).toContain('North causeway');
    expect(await persistenceStore.deleteNote(userB, note.id)).toBe(false);
    expect(await persistenceStore.deleteNote(userA, note.id)).toBe(true);
  });
});
