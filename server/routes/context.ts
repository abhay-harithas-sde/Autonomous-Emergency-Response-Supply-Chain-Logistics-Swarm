import type { RequestHandler } from 'express';
import type { SimulationManager } from '../engine/simulationManager';
import type { SwarmSimulationEngine } from '../engine/swarmEngine';
import type { AuthenticatedRequest } from '../middleware/auth';

/** Shared runtime dependencies injected into modular API route registrars. */
export interface ApiRouteContext {
  simManager: SimulationManager;
  getEngineForReq: (req: AuthenticatedRequest) => SwarmSimulationEngine;
  port: number;
  startedAtMs: number;
  getSseSubscribers: () => number;
  incrementSseSubscribers: (delta: number) => void;
  aiLimiter: RequestHandler;
  authCodeLimiter: RequestHandler;
}
