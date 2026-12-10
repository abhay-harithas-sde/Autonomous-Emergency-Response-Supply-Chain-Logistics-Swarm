# PathWeave — Production & Hackathon Improvement Plan

This document captures concrete architectural, algorithmic, and UX improvements identified after reviewing the live PathWeave codebase, and tracks their step-by-step implementation and verification.

---

## Improvement Roadmap

### 1. Real-World OSRM Street Geometry Integration (`server/engine/osrmIntegration.ts`)
- **Gap**: Road edges in `LeafletGeoMap` and `SwarmIntelLab` only used straight Euclidean lines between regional coordinates.
- **Improvement**: Added `osrmBreaker`-protected **OSRM Public Routing API** client (`fetchOsrmRoadGeometry` in `server/engine/osrmIntegration.ts`), exposed via `GET /api/v1/routes/geometry?from=...&to=...`, with response caching, Euclidean fallback (`buildEuclideanGeometry`), and live readout inside `SwarmIntelLab`.
- **Status**: `[x] Implemented & Verified`

### 2. Disaster Timeline Replay Buffer & Interactive Scrubber (`server/engine/swarmEngine.ts`, `src/components/ReplayBar.tsx`)
- **Gap**: Once ticks advanced, operators could not scrub backward in time to inspect storm progression or convoy detours.
- **Improvement**: Added rolling 60-frame `ReplayFrame` capture in `SwarmSimulationEngine` (`getReplayFrames()`), `GET /api/v1/replay`, and an interactive `<ReplayBar />` scrubber in the Command Center (`src/App.tsx`) to play/scrub historical vehicle and weather coordinates.
- **Status**: `[x] Implemented & Verified`

### 3. Proactive Threat Escalation & Idle UAV Pre-Staging (`server/engine/swarmEngine.ts`)
- **Gap**: Non-critical hubs stayed at `HIGH`/`MODERATE` priority even when reserve depletion dropped below `2.0h`, and idle Cargo UAVs remained at remote hubs.
- **Improvement**: Added automatic priority escalation to `CRITICAL` when any unmet hub reaches `<= 2.0h` reserve, plus periodic pre-staging of idle `CARGO_UAV` assets back to their stocked home airstrip/depot with 100% battery.
- **Status**: `[x] Implemented & Verified`

### 4. Toast Notification System & Commander Keyboard Shortcuts (`src/components/ToastStack.tsx`, `src/App.tsx`)
- **Gap**: Operator actions lacked immediate floating feedback and power-user keyboard controls.
- **Improvement**: Added Framer Motion `<ToastStack />` notifications on weather sync, chaos triggers, order dispatches, and snapshot saves, plus keyboard shortcuts (`Space` Play/Pause, `S` Step +1, `M` Map Toggle, `K`/`?` Shortcuts Modal).
- **Status**: `[x] Implemented & Verified`

### 5. Automated Tests & Verification (`tests/swarm.test.ts`, `tests/resilience.test.ts`, `tests/e2e/pathweave.spec.ts`)
- **Gap**: New replay, escalation, OSRM fallback, and shortcut/replay UI flows needed automated test coverage.
- **Improvement**: Expanded Vitest and Playwright Chrome E2E suites and verified everything against the unified single-origin server on `http://localhost:8000`.
- **Verification**:
  - `npx tsc --noEmit`: 0 errors
  - `npm test`: 12/12 Vitest tests passed (`tests/swarm.test.ts` + `tests/resilience.test.ts`)
  - `npm run build`: Clean code-split production build
  - `npm run test:e2e`: 3/3 Playwright Chrome E2E tests passed (`24.7s`) on `http://localhost:8000`
- **Status**: `[x] Implemented & Verified`
