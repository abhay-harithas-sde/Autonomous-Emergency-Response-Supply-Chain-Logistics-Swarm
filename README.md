# PathWeave — Autonomous Emergency Response & Supply Chain Logistics Swarm

**PathWeave** is a production-hardened, multi-agent disaster response and humanitarian logistics command portal (`v1.1.0`). Built for mission-critical emergency coordination, it fuses real-time atmospheric, orbital, seismic, and national civil-defense feeds with hazard-aware **A\*** pathfinding, batched multi-depot inventory allocation, **+15-tick predictive corridor look-ahead**, and calibrated AI commander briefings.

- **Live Deployment**: [https://pathweave-swarm-logistics.onrender.com](https://pathweave-swarm-logistics.onrender.com)
- **OpenAPI Specification**: `/api/v1/openapi.json` (OpenAPI `3.0.3`) & `/api/v1/postman.json`

---

## 1. Problem & Multi-Agent Architecture

During cyclones, seismic landslides, grid blackouts, and river dam breaches, ground supply chains suffer cascading road closures, bridge washouts, cold-chain depletion, and warehouse outages. Static routing fails as hazards evolve mid-transit.

PathWeave solves this via **5 specialized collaborative agents** orchestrated per isolated commander session (`SimulationManager`):

| Agent ID | Role & Responsibilities |
|---|---|
| `SENTINEL-WX` | Tracks moving storm cells, fuses live Open-Meteo weather, NASA EONET orbital events, USGS seismic sensors, RainViewer radar, and NDMA SACHET CAP alerts onto road corridors, and runs `+15`-tick closure look-ahead (`swarmHazards.ts`). |
| `BROKER-INV` | Prioritizes relief orders by `(priority, depletionHoursLeft, coldChainSensitivity)` and executes multi-depot split sourcing when primary warehouses run low or drop offline (`swarmDispatch.ts`). |
| `PATHFINDER-NAV` | Computes hazard-aware **A\*** ground detours, amphibious flood crossings, and UAV air corridors (`pathfinder.ts`), caching Google Routes / OSRM polylines (`15m` LRU) and exporting NavIC GPX 1.1 files (`geoNavIntegrations.ts`). |
| `DISPATCH-FLT` | Advances heterogeneous fleet telemetry, pre-stages idle UAVs at online airstrip depots, tracks fuel burn, and triggers instant mid-transit rerouting on newly severed segments (`swarmKinematics.ts`). |
| `ORCHESTRATOR-CMD` | Governs `AUTONOMOUS` vs. `SUPERVISED` (Human-in-the-Loop) approval gates, coordinates emergency chaos injections, and records immutable cryptographic audit ledger entries (`swarmEngine.ts`, `federationLedger.ts`). |

### System Topology

```mermaid
flowchart LR
  Browser["React 19 + Vite SPA (Dark/Light WCAG AA)"] -->|Same-Origin :8000 / HTTPS| Proxy["Nginx Reverse Proxy / Express Static"]
  Proxy -->|/api/v1/* + Delta SSE| API["Express 5 REST + SSE Server"]
  API --> Auth["Auth Middleware (JWT + HMAC pw_demo.*)"]
  API --> Manager["SimulationManager (LRU Sessions + Store)"]
  Manager --> Engine["SwarmSimulationEngine (5-Agent Loop + A*)"]
  Engine --> Breakers["6 CircuitBreakers (Open-Meteo, NASA EONET, USGS, OSRM, Google Routes, Gemini)"]
  API --> AI["Gemini 2.5 Flash (30s SITREP Cache + CoT Drill Rubric)"]
  Manager --> DB["Supabase Postgres (RLS) + In-Memory Fallback"]
  Engine --> Ledger["SHA-256 Dispatch Ledger + HMAC-SHA256 CAP Webhooks"]
```

---

## 2. Core Features & Capabilities

### Autonomous Logistics & Predictive Routing
- **4 Pre-Engineered Disaster Theaters**: Coastal Cyclone Delta (`coastal-cyclone`), Garhwal Himalayan Seismic Corridor (`mountain-seismic`), Metro Grid Blackout (`urban-grid-collapse`), and Kaveri River Dam Breach (`river-dam-breach`).
- **Dual-Mode Geospatial Views**: Toggle seamlessly between the keyboard-inspectable **Tactical A\* Schematic SVG Grid** (`TacticalMap.tsx`) and **Live Geo Map** (`LeafletGeoMap.tsx`) supporting Satellite Imagery, ISRO NRSC Bhuvan WMS layers, RainViewer Precipitation Radar, Live OSM, and Google Maps theater deep-links.
- **NavIC (IRNSS) & India Gov Integration**: Real-time 7-satellite NavIC constellation lock/PDOP estimator (`computeNavicConstellationStatus`), live NDMA SACHET CAP alert prioritization (`fetchNdmaSachetAlerts`), and NavIC-annotated GPX `1.1` corridor exports (`/api/v1/routes/export.gpx`).
- **What-If Route Analyzer & Replay Timeline**: Interactive comparison of Safe A\* Ground Detours vs. Unchecked Direct Routes vs. UAV Air Corridors (`RouteWhatIfCard.tsx`), paired with frame-by-frame mission replay (`ReplayBar.tsx`).

### Calibrated Commander AI & Crisis Training
- **Quantified Executive SITREPs (`/api/v1/briefing`)**: Grounded in live route comparisons, `(Vehicle -> Depot -> Hub)` triples, and `+15`-tick storm forecasts; protected by Zod schema repair retries, deterministic synthesis fallback, and a bounded `30s` semantic cache.
- **CoT Evidence-First Crisis Drills (`/api/v1/drills/*`)**: Generates theater-specific dilemmas while withholding `expectedPoints` server-side before submission, scoring commander responses across `triage`, `modal_matching`, `hazard_routing`, and `clarity` at `temperature: 0.1`.
- **Multi-Day Recovery Planner (`/api/v1/missions/plan`)**: Produces phased logistics stabilization schedules calibrated to active corridor closures and population impact.

### Sovereign Federation & Access Governance
- **Admin Secret Auth Code Vault**: Higher-Rank (`SUPREME_COMMANDER`) and `ADMIN` operators issue, track, and revoke time- and usage-bounded `PW-XXXX-XXXX-XXXX` demo access codes (`AdminCodeVault.tsx`), hashed with SHA-256 and redeemed into short-lived HMAC-SHA256 `pw_demo.*` session tokens.
- **Cryptographic Dispatch Audit & Mutual Aid**: Append-only SHA-256 hash-chained ledger verification (`/api/v1/audit/verify`), HMAC-SHA256 signed civil-defense webhook envelopes (`/api/v1/federation/webhook-preview`), and cross-theater asset handoff proposals (`/api/v1/federation/handoffs`).
- **Institutional Light & Dark Themes**: Accessible WCAG 2.1 AA styling across Landing, Sign In/Register, Onboarding, Drills, History, and Live Command Center routes.

---

## 3. Security & Resilience Controls

- **Zero-Trust API Guard**: Every `/api/v1/*` operational, telemetry, simulation, and persistence route enforces verified Supabase JWTs or signed `pw_demo.*` session tokens (`401` when unauthenticated; `403` for non-admin elevation attempts).
- **No Hardcoded Secrets**: Ephemeral runtime `crypto.randomBytes(32)` fallbacks protect demo tokens and webhook signatures whenever optional secret environment variables are omitted.
- **HTTP & Network Hardening**: Express `trust proxy` configured for reverse-proxy deployments, Helmet CSP + `Permissions-Policy`, tiered `express-rate-limit` policies, Zod `validateBody` input sanitization, redacted production error payloads, `X-Request-Id` request tracing, and **0 vulnerabilities** verified by `npm audit`.
- **Circuit Breaker Fault Isolation**: All external API clients run behind stateful `CircuitBreaker` instances with exponential backoff jitter and deterministic fallbacks (`/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/system/resilience`).

---

## 4. Repository Layout

```text
├── shared/
│   ├── scenarios/                  # Catalog & 4 modular disaster theater topologies
│   ├── supabase.types.ts           # Generated database schema types
│   └── types.ts                    # Shared domain contracts & RBAC rank helpers
├── server/
│   ├── engine/                     # SwarmEngine, A* pathfinder, AI calibration, cache, ledger, Geo/NavIC/Weather/Satellite
│   ├── middleware/                 # Auth guard, structured JSON observability, Helmet/CORS/rate-limit, Zod validation
│   ├── routes/                     # simulationRoutes, commanderRoutes, openapiSpec, context
│   ├── utils/                      # envLoader & Supabase admin/RLS clients
│   ├── validation/                 # Strict Zod input & LLM structured output schemas
│   └── index.ts                    # Express 5 server, probes & single-origin SPA hosting
├── src/
│   ├── components/                 # TacticalMap, LeafletGeoMap, RouteWhatIfCard, ApiExplorerPanel, AdminCodeVault, Carousels
│   ├── context/                    # AuthContext & ThemeContext (dark/light)
│   ├── hooks/                      # useSimulationStream (Delta SSE + polling + offline sessionStorage)
│   ├── pages/                      # LandingPage, AuthPage, OnboardingPage, DrillsPage, HistoryPage
│   └── App.tsx                     # Command Center workspace
├── supabase/migrations/            # 001_pathweave_schema_and_rls.sql, 002_admin_demo_access_codes.sql, 003_simulation_sessions_and_ledger.sql
├── nginx/                          # Reverse proxy (nginx.conf) & SPA (frontend.conf) configurations
├── tests/                          # 10 Vitest suites (50 tests) + Playwright E2E/Axe specs (tests/e2e/pathweave.spec.ts)
├── docker-compose.yml              # Backend (:3001) + Frontend (:80) + Nginx Reverse Proxy (:8000)
├── render.yaml                     # Render Blueprint deployment configuration
└── .github/workflows/ci.yml        # Automated CI: lint, typecheck, unit/coverage gates & Playwright E2E
```

---

## 5. Setup & Local Development

### Prerequisites
- **Node.js `22+`** and `npm`
- Optional for full cloud persistence & live generative AI: Supabase project + Gemini API key (deterministic fallbacks operate automatically when omitted)

### Installation & Configuration
1. Clone and install dependencies:
   ```bash
   npm install
   ```
2. Copy environment template and populate keys (never commit `.env`):
   ```bash
   cp .env.example .env
   ```
   Key variables documented in [.env.example](./.env.example): `GEMINI_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `ADMIN_EMAILS`, `DEMO_TOKEN_SECRET`, `GOOGLE_MAPS_API_KEY`, `VITE_GOOGLE_MAPS_API_KEY`, `WEBHOOK_SIGNING_SECRET`, `CORS_ORIGIN`.
3. *(Optional Supabase)* Apply SQL migrations from `supabase/migrations/` (`001` → `003`) in your Supabase SQL Editor.

### Run Modes
- **Development (Vite `:8000` proxying API to Express `:3001`)**:
  ```bash
  npm run dev
  ```
- **Single-Port Production Build (`http://localhost:8000`)**:
  ```bash
  npm run build
  npm run start:8000
  ```
- **Multi-Container Reverse Proxy (`http://localhost:8000`)**:
  ```bash
  docker compose up --build
  ```

---

## 6. Quality, Testing & Verification

| Gate | Command | Verified Result |
|---|---|---|
| Dependency Security | `npm audit` | **0 vulnerabilities** across 474 packages |
| Static Analysis & JSDoc | `npx eslint . --max-warnings=0` | **0 errors, 0 warnings** (`max-lines <= 460`, `max-depth <= 4`, `jsx-a11y`, `react-hooks`, 100% JSDoc across 86 source files) |
| Full Verification | `npm run verify` | Passed (`eslint`, `tsc --noEmit`, `10/10` Vitest suites / **50/50 tests**, `tsc -b && vite build`) |
| V8 Code Coverage | `npm run test:coverage` | **93.09% Lines** / **91.15% Stmts** / **93.16% Funcs** / **75.57% Branches** |
| E2E & Accessibility | `npm run test:e2e` | **5/5 passed** (`tests/e2e/pathweave.spec.ts` on Chromium + `@axe-core/playwright` WCAG 2.1 AA, `0` violations) |
