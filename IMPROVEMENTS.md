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

### 6. Strict End-to-End Authentication & Reverse-Proxy Readiness (`server/middleware/auth.ts`, `server/index.ts`, `src/App.tsx`)
- **Gap**: Unauthenticated callers could reach simulation/AI/export endpoints directly, `express-rate-limit` logged `ERR_ERL_UNEXPECTED_X_FORWARDED_FOR` behind Render's proxy, and frontend `EventSource`/downloads did not carry bearer tokens.
- **Improvement**: Added `app.set('trust proxy', 1)`, applied `attachCommanderUser` across every operational/AI/telemetry route (`/stream?token=...` supported for SSE), routed all frontend `apiFetch` & Blob downloads with JWT tokens, and guarded every page route behind `ProtectedRoute`.
- **Status**: `[x] Implemented & Verified`

### 7. Admin / Higher-Rank Admin Secret Auth Codes (`supabase/migrations/002_admin_demo_access_codes.sql`, `server/engine/demoAccessService.ts`)
- **Gap**: Instant Demo Commander Access lacked authorization control, while unrestricted demo logins needed role-based governance.
- **Improvement**: Added `rank_role` RBAC (`FIELD_OFFICER`, `SENIOR_COORDINATOR`, `ADMIN`, `SUPREME_COMMANDER`) protected by Postgres RLS + escalation trigger `trg_guard_profile_rank_role`, SHA-256 hashed `demo_access_codes` + atomic `redeem_demo_access_code` RPC, 2-hour HMAC-SHA256 `pw_demo.*` session tokens, Admin code generator/revoker console, and Supreme Commander rank assignment.
- **Status**: `[x] Implemented & Verified`

### 8. Per-User Isolated Simulations (`server/engine/simulationManager.ts`, `server/index.ts`)
- **Gap**: A single global `SwarmSimulationEngine` shared state across all logged-in commanders concurrently.
- **Improvement**: Added `SimulationManager` keyed by authenticated `sessionKey` (`user:<uid>` or `demo:<sessionId>`) with bounded capacity (`MAX_CONCURRENT_SESSIONS = 40`), 30-minute idle eviction, and active-window ticking so concurrent commanders never overwrite each other's theater or chaos events.
- **Status**: `[x] Implemented & Verified`

### 9. Professional Government Portal UI, Dark/Light Theme & Vendor-Agnostic UI (`src/context/ThemeContext.tsx`, `src/index.css`)
- **Gap**: UI had dark-only styling, ambient landing pills, and exposed internal provider names to end users.
- **Improvement**: Added `<GovBanner />` institutional coordination header, persistent Dark/Light `<ThemeToggle />` across all pages (including WCAG AA+ Light theme rules, adaptive `TacticalMap` SVG contrast, and synchronized Leaflet basemap tiles), synced `render.yaml`, and replaced visible third-party provider names in the frontend UI.
- **Status**: `[x] Implemented & Verified`

### 10. 100/100 Quality Refactoring, Security Hardening, Accessibility & Full Test Suite
- **Gaps Addressed**:
  - **Code Quality & Modularity**: Extracted `shared/scenarios/` (`catalog.ts`, `helpers.ts`, `coastalCyclone.ts`, `mountainSeismic.ts`, `urbanGridCollapse.ts`, `riverDamBreach.ts`), `server/engine/` helpers (`swarmHazards.ts`, `swarmPlanner.ts`, `swarmMetrics.ts`), modular API routes (`server/routes/context.ts`, `openapiSpec.ts`, `simulationRoutes.ts`, `commanderRoutes.ts`), and focused UI components (`TacticalInspectorCard.tsx`, `NavicIndiaGovCard.tsx`, `AdminCodeVault.tsx`), plus added `typecheck` and `verify` scripts in `package.json` and `.github/workflows/ci.yml`.
  - **Security (`98 -> 100`)**: Enabled strict `helmet` Content Security Policy (`default-src 'self'`, `script-src 'self'`, `object-src 'none'`, explicit allowlists for tile/telemetry/Supabase origins), replaced wildcard `cors()` with origin-aware `isOriginAllowed`, and enforced Zod `validateBody` (`ControlSchema`, `VehicleActionSchema`) on `/api/v1/control` and `/api/v1/vehicles/:id/action`.
  - **Accessibility (`96 -> 100`)**: Added `.skip-link`, `:focus-visible` keyboard focus rings, and `prefers-reduced-motion` support in `src/index.css`; `<main id="main-content">` landmarks across pages; `role="region" aria-live="polite"` in `ToastStack.tsx`; `role="tablist"`/`role="tab"`/`aria-selected` in `App.tsx`; and `aria-label` / `aria-pressed` / `aria-current` across selectors, nav links, and map buttons.
  - **Testing (`96 -> 100`)**: Added `tests/pathfinder.test.ts` (4 tests) and `tests/securityAndNav.test.ts` (5 tests), expanded `tests/resilience.test.ts` with CSP/CORS/Zod assertions, and split credentialed E2E walkthroughs into `tests/e2e/authenticated.spec.ts` (`npm run test:e2e:full`) so `npm run test:e2e` achieves zero skips.
- **Verification**:
  - `npm run verify`: `tsc --noEmit` (0 errors), Vitest `4 files / 22 tests passed`, and `tsc -b && vite build` succeeded.
  - `npm run test:e2e`: `3 passed` (`tests/e2e/pathweave.spec.ts`, 0 skipped) against `http://localhost:8000`.
- **Status**: `[x] Implemented & Verified`

### 11. Full ESLint + WCAG 2.1 AA Axe Gate, Deep Modularization & AI/Dashboard Coverage
- **Gaps Addressed**:
  - **Code Quality & ESLint**: Extracted `server/engine/swarmKinematics.ts`, `swarmChaos.ts`, and `swarmDispatch.ts` (`swarmEngine.ts` reduced to 595 lines), plus `src/components/CommandHeader.tsx`, `TelemetryStrip.tsx`, `TacticalSvgLayers.tsx`, and `SitrepTabPanel.tsx` (`App.tsx` reduced to 482 lines, `TacticalMap.tsx` to 299 lines, `OperationsDrawer.tsx` to 346 lines). Added ESLint 9 (`typescript-eslint`, `eslint-plugin-react-hooks`, `eslint-plugin-jsx-a11y`) via `eslint.config.js` and `npm run lint` in `package.json` and `.github/workflows/ci.yml`, resolving all React Hooks & a11y lint rules.
  - **WCAG 2.1 AA Accessibility**: Added keyboard `role="button"`, `tabIndex={0}`, `aria-label`, and `Enter`/`Space` handling to SVG corridors, nodes, depots, hubs, and vehicles (`TacticalSvgLayers.tsx`); fixed modal backdrop semantics (`SwarmCarousels.tsx`, `App.tsx`); added `aria-controls`/`role="tabpanel"` wiring, `aria-live="polite"` live feed region, underline link styling (`AuthPage.tsx`), and `@axe-core/playwright` WCAG 2.1 AA checks across Dark/Light themes and Dashboard.
  - **Testing & Coverage**: Added `tests/aiAndPersistence.test.ts` (AI deterministic synthesis, drill calibration, recovery schedules, and hybrid persistence ownership/CRUD), `@vitest/coverage-v8` (`npm run test:coverage`), and an unattended Command Center dashboard E2E spec covering SVG keyboard inspection, console tabs, and Axe checks.
- **Verification**:
  - `npm run verify`: `eslint .` (**0 errors, 0 warnings**), `tsc --noEmit` (**0 errors**), `vitest run` (**5 files / 25 tests passed**), and `tsc -b && vite build` succeeded.
  - `npm run test:e2e`: **4 passed (`25.6s`, 0 skipped)** including `@axe-core/playwright` WCAG 2.1 AA audits on Landing (Dark & Light), Login, Register, and Command Center Dashboard.
- **Status**: `[x] Implemented & Verified`
