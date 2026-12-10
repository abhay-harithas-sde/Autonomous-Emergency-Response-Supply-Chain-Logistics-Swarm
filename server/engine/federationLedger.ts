import crypto from 'crypto';
import { SCENARIO_CATALOG } from '../../shared/scenarios';
import type { ScenarioId, SimulationState } from '../../shared/types';

export interface ChainedLedgerEntry {
  index: number;
  timestamp: string;
  actor: string;
  action: string;
  scenarioId: ScenarioId;
  detail: string;
  prevHash: string;
  entryHash: string;
}

export interface LedgerVerificationResult {
  valid: boolean;
  checkedCount: number;
  headHash: string;
  brokenAtIndex: number | null;
}

export interface SignedWebhookEnvelope {
  eventId: string;
  eventType: 'HUB_CRITICAL_DEPLETION' | 'ISOLATED_CORRIDOR_ALERT' | 'FEDERATION_HANDOFF_READY';
  issuedAt: string;
  scenarioId: ScenarioId;
  signatureAlg: 'HMAC-SHA256';
  signatureHex: string;
  payload: Record<string, unknown>;
}

export interface InterTheaterHandoffProposal {
  id: string;
  fromScenario: ScenarioId;
  fromTitle: string;
  toScenario: ScenarioId;
  toHubName: string;
  assetType: 'CARGO_UAV' | 'AMPHIBIOUS_CRAFT' | 'HEAVY_TRUCK';
  recommendedUnits: string;
  estimatedTransitMin: number;
  rationale: string;
}

const GENESIS_HASH = '0'.repeat(64);
const MAX_LEDGER_ENTRIES = 500;
const EPHEMERAL_WEBHOOK_SECRET = crypto.randomBytes(32).toString('hex');

function computeEntryHash(
  index: number,
  timestamp: string,
  actor: string,
  action: string,
  scenarioId: ScenarioId,
  detail: string,
  prevHash: string
): string {
  return crypto
    .createHash('sha256')
    .update(`${index}|${timestamp}|${actor}|${action}|${scenarioId}|${detail}|${prevHash}`)
    .digest('hex');
}

class CryptographicFederationLedger {
  private chain: ChainedLedgerEntry[] = [];

  public append(
    actor: string,
    action: string,
    scenarioId: ScenarioId,
    detail: string
  ): ChainedLedgerEntry {
    const prev = this.chain[this.chain.length - 1];
    const index = prev ? prev.index + 1 : 0;
    const prevHash = prev ? prev.entryHash : GENESIS_HASH;
    const timestamp = new Date().toISOString();
    const entryHash = computeEntryHash(index, timestamp, actor, action, scenarioId, detail, prevHash);
    const entry: ChainedLedgerEntry = {
      index,
      timestamp,
      actor,
      action,
      scenarioId,
      detail,
      prevHash,
      entryHash,
    };
    this.chain.push(entry);
    if (this.chain.length > MAX_LEDGER_ENTRIES) {
      this.chain.shift();
    }
    return entry;
  }

  public verify(): LedgerVerificationResult {
    if (this.chain.length === 0) {
      return { valid: true, checkedCount: 0, headHash: GENESIS_HASH, brokenAtIndex: null };
    }
    for (let i = 0; i < this.chain.length; i++) {
      const cur = this.chain[i];
      if (i > 0 && cur.prevHash !== this.chain[i - 1].entryHash) {
        return {
          valid: false,
          checkedCount: i + 1,
          headHash: this.chain[this.chain.length - 1].entryHash,
          brokenAtIndex: cur.index,
        };
      }
      const expected = computeEntryHash(
        cur.index,
        cur.timestamp,
        cur.actor,
        cur.action,
        cur.scenarioId,
        cur.detail,
        cur.prevHash
      );
      if (expected !== cur.entryHash) {
        return {
          valid: false,
          checkedCount: i + 1,
          headHash: this.chain[this.chain.length - 1].entryHash,
          brokenAtIndex: cur.index,
        };
      }
    }
    return {
      valid: true,
      checkedCount: this.chain.length,
      headHash: this.chain[this.chain.length - 1].entryHash,
      brokenAtIndex: null,
    };
  }

  public listRecent(limit = 40): ChainedLedgerEntry[] {
    return this.chain.slice(-limit).reverse();
  }

  public resetForTest(): void {
    this.chain = [];
  }
}

export const federationLedger = new CryptographicFederationLedger();

/** Creates a tamper-evident HMAC-SHA256 civil-defense webhook notification envelope. */
export function signCivilDefenseWebhook(
  state: SimulationState,
  eventType: SignedWebhookEnvelope['eventType']
): SignedWebhookEnvelope {
  const secret =
    process.env.WEBHOOK_SIGNING_SECRET?.trim() ||
    process.env.DEMO_TOKEN_SECRET?.trim() ||
    EPHEMERAL_WEBHOOK_SECRET;
  const issuedAt = new Date().toISOString();
  const payload = {
    scenarioId: state.scenarioId,
    scenarioName: state.scenarioName,
    simTime: state.simTimeLabel,
    fulfillmentRatePct: state.metrics.fulfillmentRatePct,
    isolatedNodes: state.nodes.filter((n) => n.status === 'ISOLATED').map((n) => n.name),
    criticalHubs: state.hubs
      .filter((h) => h.depletionHoursLeft <= 3.5)
      .map((h) => ({ name: h.name, depletionHoursLeft: h.depletionHoursLeft })),
  };
  const signatureHex = crypto
    .createHmac('sha256', secret)
    .update(`${eventType}|${issuedAt}|${JSON.stringify(payload)}`)
    .digest('hex');

  return {
    eventId: `WH-${crypto.randomBytes(6).toString('hex')}`,
    eventType,
    issuedAt,
    scenarioId: state.scenarioId,
    signatureAlg: 'HMAC-SHA256',
    signatureHex,
    payload,
  };
}

/** Identifies cross-theater mutual-aid transfer proposals for critical or isolated hubs. */
export function computeInterTheaterHandoffs(state: SimulationState): InterTheaterHandoffProposal[] {
  const urgentHubs = [...state.hubs]
    .filter((h) => h.priority === 'CRITICAL' || h.depletionHoursLeft <= 4)
    .sort((a, b) => a.depletionHoursLeft - b.depletionHoursLeft)
    .slice(0, 3);

  const neighborScenarios = SCENARIO_CATALOG.filter((s) => s.id !== state.scenarioId);
  const proposals: InterTheaterHandoffProposal[] = [];

  for (let i = 0; i < urgentHubs.length && i < neighborScenarios.length; i++) {
    const hub = urgentHubs[i];
    const donor = neighborScenarios[i];
    proposals.push({
      id: `HANDOFF-${donor.id}-${hub.id}`,
      fromScenario: donor.id,
      fromTitle: donor.name,
      toScenario: state.scenarioId,
      toHubName: hub.name,
      assetType: hub.needs.COLD_CHAIN_MEDS > 0 ? 'CARGO_UAV' : 'HEAVY_TRUCK',
      recommendedUnits:
        hub.needs.COLD_CHAIN_MEDS > 0
          ? `${Math.min(25, hub.needs.COLD_CHAIN_MEDS)} cold-chain kits`
          : `${Math.min(120, Math.max(40, hub.needs.CLEAN_WATER))} relief units`,
      estimatedTransitMin: hub.needs.COLD_CHAIN_MEDS > 0 ? 28 : 55,
      rationale: `${hub.name} reserve at ${hub.depletionHoursLeft}h; mutual-aid airlift staged from ${donor.regionLabel}.`,
    });
  }

  return proposals;
}
