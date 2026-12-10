import { z } from 'zod';

export const SupplyTypeSchema = z.enum([
  'MEDICAL_KITS',
  'CLEAN_WATER',
  'MRE_RATIONS',
  'GENERATORS',
  'COLD_CHAIN_MEDS',
  'SHELTER_TARPS',
]);

export const PrioritySchema = z.enum(['CRITICAL', 'HIGH', 'MODERATE']);

export const ScenarioIdSchema = z.enum([
  'coastal-cyclone',
  'mountain-seismic',
  'urban-grid-collapse',
  'river-dam-breach',
]);

export const CreateOrderSchema = z.object({
  hubId: z.string().min(1).max(40),
  supply: SupplyTypeSchema,
  quantity: z.number().int().min(1).max(500),
  priority: PrioritySchema.optional().default('HIGH'),
});

export const ScenarioSelectSchema = z.object({
  scenarioId: ScenarioIdSchema,
});

export const ChaosEventSchema = z.object({
  type: z.enum(['FLASH_FLOOD', 'BRIDGE_COLLAPSE', 'DEMAND_SPIKE', 'DEPOT_OUTAGE', 'CLEAR_MANUAL']),
  x: z.number().min(0).max(1000).optional(),
  y: z.number().min(0).max(640).optional(),
  edgeId: z.string().max(40).optional(),
  hubId: z.string().max(40).optional(),
  depotId: z.string().max(40).optional(),
});

export const BriefingRequestSchema = z.object({
  question: z.string().max(400).optional(),
  apiKey: z.string().max(200).optional(),
});

export const DrillGenerateSchema = z.object({
  difficulty: z.enum(['Standard', 'Severe', 'Catastrophic']).optional().default('Severe'),
  apiKey: z.string().max(200).optional(),
});

export const DrillEvaluateSchema = z.object({
  drillId: z.string().min(1).max(80),
  userResponse: z.string().min(10).max(2000),
  apiKey: z.string().max(200).optional(),
});

export const RecoveryPlanSchema = z.object({
  days: z.number().int().min(3).max(14).optional().default(5),
  apiKey: z.string().max(200).optional(),
});

export const ProfileUpdateSchema = z.object({
  fullName: z.string().min(2).max(100),
  agency: z.string().min(2).max(100).optional().default('Emergency Response Ops'),
  experienceLevel: z
    .enum(['Trainee Coordinator', 'Field Officer', 'Senior Coordinator', 'Swarm Director'])
    .optional()
    .default('Senior Coordinator'),
  preferredScenario: ScenarioIdSchema.optional().default('coastal-cyclone'),
  defaultAutonomyMode: z.enum(['AUTONOMOUS', 'SUPERVISED']).optional().default('AUTONOMOUS'),
  alertThresholdHours: z.number().min(0.5).max(24).optional().default(3.0),
  onboardingCompleted: z.boolean().optional().default(true),
});

export const MissionSaveSchema = z.object({
  title: z.string().min(2).max(120),
});

export const MissionPatchSchema = z.object({
  isFavourite: z.boolean().optional(),
  isArchived: z.boolean().optional(),
});

export const NoteCreateSchema = z.object({
  scenarioId: ScenarioIdSchema,
  noteText: z.string().min(2).max(1000),
  noteType: z.enum(['tactical', 'weather', 'supply']).optional().default('tactical'),
});

export const DemoCodeRedeemSchema = z.object({
  secretCode: z.string().trim().min(6, 'Enter a valid secret auth code').max(120),
  fullName: z.string().trim().min(2).max(80).optional().default('Demo Commander'),
});

export const AdminGenerateDemoCodeSchema = z.object({
  label: z.string().trim().min(2).max(80).optional().default('Hackathon Demo Access'),
  expiresInHours: z.number().int().min(1).max(720).optional().default(24),
  maxUses: z.number().int().min(1).max(500).optional().default(10),
});

export const AdminRankUpdateSchema = z.object({
  targetEmail: z.string().trim().email(),
  rankRole: z.enum(['FIELD_OFFICER', 'SENIOR_COORDINATOR', 'ADMIN', 'SUPREME_COMMANDER']),
});

export const ControlSchema = z.object({
  running: z.boolean().optional(),
  speedMultiplier: z.union([z.literal(1), z.literal(2), z.literal(5)]).optional(),
  autonomyMode: z.enum(['AUTONOMOUS', 'SUPERVISED']).optional(),
  stepTicks: z.number().int().min(1).max(10).optional(),
});

export const VehicleActionSchema = z.object({
  action: z.enum(['REFUEL', 'RECALL']),
});

// Gemini Structured Output Schemas
export const GeminiBriefingJsonSchema = z.object({
  headline: z.string().min(5),
  summary: z.string().min(10),
  risks: z.array(z.string()).max(5),
  recommendations: z.array(z.string()).max(5),
});

export const GeminiDrillJsonSchema = z.object({
  title: z.string().min(4),
  dilemma_prompt: z.string().min(20),
  constraints: z.array(z.string()).min(2).max(5),
  expected_points: z.array(z.string()).min(2).max(6),
});

export const GeminiDrillEvalJsonSchema = z.object({
  evidence_cited: z.array(z.string()).max(6).optional(),
  dimension_scores: z
    .object({
      triage: z.number().min(0).max(10),
      modal_matching: z.number().min(0).max(10),
      hazard_routing: z.number().min(0).max(10),
      clarity: z.number().min(0).max(10),
    })
    .optional(),
  score: z.number().min(0).max(10),
  result: z.enum(['Exceptional', 'Strong', 'Adequate', 'Needs Improvement']),
  correct_points: z.array(z.string()),
  missing_points: z.array(z.string()),
  feedback: z.string().min(10),
  improved_answer: z.string().min(15),
  follow_up_question: z.string().optional(),
});

export const GeminiRecoveryPlanJsonSchema = z.object({
  plan_title: z.string().min(4),
  total_days: z.number().int().min(1).max(14),
  milestones: z
    .array(
      z.object({
        day: z.number().int().min(1),
        focus: z.string(),
        task: z.string(),
        priority_hub: z.string(),
        success_metric: z.string(),
      })
    )
    .min(2),
});
