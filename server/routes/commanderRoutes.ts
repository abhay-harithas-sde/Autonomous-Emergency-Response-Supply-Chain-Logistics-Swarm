import type { Router } from 'express';
import { isAdminRank, isHigherRankAdmin } from '../../shared/types';
import { generateBriefing } from '../engine/aiBriefing';
import {
  evaluateCrisisDrillAnswer,
  generateCrisisDrillContent,
  generateRecoveryPlanContent,
} from '../engine/geminiService';
import { demoAccessService } from '../engine/demoAccessService';
import {
  computeInterTheaterHandoffs,
  federationLedger,
  signCivilDefenseWebhook,
} from '../engine/federationLedger';
import { persistenceStore } from '../engine/persistenceStore';
import { attachCommanderUser, requireAdminRank, type AuthenticatedRequest } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import {
  BriefingRequestSchema,
  RecoveryPlanSchema,
  AdminGenerateDemoCodeSchema,
  AdminRankUpdateSchema,
  ProfileUpdateSchema,
  MissionSaveSchema,
  MissionPatchSchema,
  DrillGenerateSchema,
  DrillEvaluateSchema,
  NoteCreateSchema,
} from '../validation/schemas';
import type { ApiRouteContext } from './context';

/**
 * Registers commander AI briefings, drills, recovery plans, profiles,
 * admin secret access code vault, saved missions, and tactical notes routes.
 */
export function registerCommanderRoutes(router: Router, ctx: ApiRouteContext): void {
  const { getEngineForReq, aiLimiter } = ctx;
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

      res.json({
        ...saved,
        evaluationSource: evaluation.source,
        evidenceCited: evaluation.evidence_cited ?? [],
        dimensionScores: evaluation.dimension_scores ?? null,
      });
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

  router.get('/audit/verify', (_req, res) => {
    res.json({
      verification: federationLedger.verify(),
      recentEntries: federationLedger.listRecent(25),
    });
  });

  router.get('/federation/handoffs', (req: AuthenticatedRequest, res) => {
    const st = getEngineForReq(req).getState();
    res.json({
      scenarioId: st.scenarioId,
      proposals: computeInterTheaterHandoffs(st),
    });
  });

  router.get('/federation/webhook-preview', (req: AuthenticatedRequest, res) => {
    const st = getEngineForReq(req).getState();
    const rawType = String(req.query.eventType || 'HUB_CRITICAL_DEPLETION');
    const eventType =
      rawType === 'ISOLATED_CORRIDOR_ALERT' || rawType === 'FEDERATION_HANDOFF_READY'
        ? rawType
        : 'HUB_CRITICAL_DEPLETION';
    res.json(signCivilDefenseWebhook(st, eventType));
  });
}
