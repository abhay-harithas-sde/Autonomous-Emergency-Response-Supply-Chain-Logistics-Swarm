/** Shared record shapes persisted by HybridPersistenceStore. */
export interface CommanderProfile {
  id: string;
  fullName: string;
  email: string;
  agency: string;
  experienceLevel: string;
  preferredScenario: string;
  defaultAutonomyMode: 'AUTONOMOUS' | 'SUPERVISED';
  alertThresholdHours: number;
  onboardingCompleted: boolean;
  updatedAt: string;
}

export interface SavedMissionRecord {
  id: string;
  userId: string;
  title: string;
  scenarioId: string;
  simTimeLabel: string;
  fulfillmentPct: number;
  activeConvoys: number;
  reroutesExecuted: number;
  populationServed: number;
  isFavourite: boolean;
  isArchived: boolean;
  createdAt: string;
}

export interface CommanderDrillRecord {
  id: string;
  userId: string;
  scenarioId: string;
  title: string;
  dilemmaPrompt: string;
  constraints: string[];
  expectedPoints: string[];
  userResponse?: string;
  score?: number;
  resultTier?: string;
  feedback?: string;
  correctPoints?: string[];
  missingPoints?: string[];
  improvedResponse?: string;
  followUpQuestion?: string;
  status: 'pending' | 'evaluated';
  source: 'GEMINI_AI' | 'SWARM_SYNTHESIS';
  createdAt: string;
}

export interface MissionNoteRecord {
  id: string;
  userId: string;
  scenarioId: string;
  noteText: string;
  noteType: string;
  createdAt: string;
}
