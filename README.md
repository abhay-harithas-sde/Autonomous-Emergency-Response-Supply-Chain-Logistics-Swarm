# PathWeave — Autonomous Emergency Response & Supply Chain Logistics Swarm

## 1. Project Overview & Problem Statement
During emergencies such as cyclones, floods, earthquakes, or grid blackouts, coordinating essential supplies is disrupted by damaged roads, washed-out bridges, warehouse outages, and rapidly shifting weather. **PathWeave** solves this through a collaborative network of **5 specialized AI agents** that monitor real-time weather and orbital hazards, balance regional supplier inventories (including cold-chain medical supplies), compute hazard-aware A* delivery routes, forecast incoming corridor closures, and autonomously dispatch and reroute heterogeneous convoys.

## 2. Core Features
- **5-Agent Swarm Engine (`SwarmSimulationEngine`)**: `SENTINEL-WX`, `BROKER-INV`, `PATHFINDER-NAV`, `DISPATCH-FLT`, and `ORCHESTRATOR-CMD` collaborating over an isolated per-user session bus with `AUTONOMOUS` and `SUPERVISED` (Human-in-the-Loop) modes.
- **Predictive Storm Corridor Look-Ahead & Batched Triage**: Projects weather fronts up to `+15` ticks (`/api/v1/storm-forecast`), prioritizes pending dispatches by `(priority, depletionHoursLeft, coldChainSensitivity)`, and pre-stages idle UAVs at online airstrip depots.
- **Dual Geospatial Maps & Live Gov/Orbital Telemetry**: Switch live between the **Tactical A* Schematic Grid** (keyboard-accessible SVG) and **Live Geo Map** (Satellite Imagery, ISRO NRSC Bhuvan WMS, Dark Tactical, Civic OSM + RainViewer radar, NavIC IRNSS constellation telemetry, NDMA SACHET CAP hazard fusion, Google Routes / OSRM polyline cache, and GPX 1.1 export).
- **Interactive Carousels & Swarm Intel Lab**: Fleet Telemetry (`Track`, `Refuel`, `Recall`), Relief Hubs Triage (`Dispatch`, `Surge`), Swarm Agents Spotlight, Disaster Theater Switcher, Collaboration Mesh, Hub × Supply Deficit Matrix, A* Route What-If Analyzer, and 24h Storm Forecast.
- **Calibrated Commander AI + Semantic Cache**: Executive quantified tactical SITREPs (backed by a `30s` semantic cache), CoT evidence-first Crisis Commander Drills (`0–10` rubric with server-hidden `expectedPoints`), and Multi-Day Recovery Plans with Zod repair retries and deterministic fallback.
- **Role-Gated Auth, Admin Secret Code Vault & Persistence**: Postgres RLS persistence (`simulation_sessions`, `missions`, `commander_drills`, `mission_notes`, `audit_ledger_entries`), Admin/Higher-Rank Admin secret access code lifecycle, HMAC-signed session tokens, and durable `SimulationStore` checkpointing.
- **Sovereign Federation & Observability**: SHA-256 hash-chained dispatch audit ledger (`/api/v1/audit/verify`), HMAC-SHA256 civil-defense webhooks (`/api/v1/federation/webhook-preview`), cross-theater mutual-aid handoffs (`/api/v1/federation/handoffs`), `/api/v1/health/{live,ready}`, `X-Request-Id` tracing, delta SSE streaming, and 6 `CircuitBreaker` guards.

## 3. Technology Stack
- **Frontend**: React 19, TypeScript, Vite (code-split lazy routes), Tailwind CSS v4, Framer Motion, React Router, Leaflet, Lucide Icons
- **Backend**: Node.js 22, Express 5, TypeScript, `@google/genai`, `@supabase/supabase-js`, Zod, Helmet, Express Rate Limit, Delta Server-Sent Events (SSE)
- **Geospatial & External Feeds**: Open-Meteo, NASA EONET, USGS Earthquake Hazards, RainViewer Radar, NDMA SACHET CAP, ISRO NRSC Bhuvan WMS, NavIC (IRNSS), Google Routes API / OSRM
- **Quality, Testing & DevOps**: ESLint 9 (`max-lines <= 460`, `max-depth <= 4`, `jsx-a11y`, `react-hooks`), 100% JSDoc coverage, Vitest + V8 Coverage (`91.8%` lines / `>= 80%` gate), Playwright Chromium + `@axe-core/playwright` (WCAG 2.1 AA), GitHub Actions CI, Docker, Nginx Reverse Proxy

## 4. Architecture & Same-Origin Deployment Modes
1. **Production Reverse Proxy (`docker-compose.yml` + `nginx/nginx.conf`)**:
   - Nginx listens on a single public port (`80` / mapped to `8000`), routes `/api/v1/stream` (SSE with `proxy_buffering off`) and `/api/` to `backend:3001`, and routes `/` to `frontend:80` — zero CORS issues and decoupled scaling.
2. **Single-Server / Single-Port (`npm run build && npm run start:8000`)**:
   - Express serves the production `dist/` SPA bundle and `/api/v1/*` + Delta SSE on **`http://localhost:8000`**.
3. **Local Dev Proxy (`npm run dev`)**:
   - Vite runs on **`http://localhost:8000`** and proxies `/api` to Express on `:3001` (same-origin for the browser).

## 5. Folder Structure
```text
├── shared/                 # Domain types, modularized disaster scenarios, generated DB types
├── server/
│   ├── engine/             # Swarm engine modules, A* pathfinder, AI calibration, cache, ledger, store
│   ├── routes/             # Telemetry, tactical, commander, and OpenAPI 3.0.3 routes
│   ├── middleware/         # Auth JWT/demo guard, X-Request-Id, structured JSON observability, Zod validation
│   ├── validation/         # Zod request & AI structured output schemas
│   └── index.ts            # Express REST API v1 + probes + SPA server
├── src/
│   ├── pages/              # LandingPage, AuthPage, OnboardingPage, DrillsPage, HistoryPage
│   ├── components/         # TacticalMap, LeafletGeoMap, Carousels, SwarmIntelLab, ApiExplorerPanel, SSE delta
│   ├── context/            # AuthContext & ThemeContext (Dark/Light WCAG 2.1 AA)
│   └── App.tsx             # Live Command Center (/dashboard)
├── supabase/migrations/    # PostgreSQL schema, RLS policies, Admin codes, durable checkpoints & ledger
├── nginx/                  # Reverse proxy & frontend SPA Nginx configs
└── tests/                  # Vitest unit/load/AI-benchmark tests + Playwright Chrome WCAG AA E2E suite
```

## 6. Installation & Environment Configuration
1. Copy `.env.example` to `.env` (never commit `.env`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Apply SQL migrations in [supabase/migrations/](file:///d:/HACKATHONS%20AND%20BUILDATHONS/PROMPTWARS/supabase/migrations/) (`001_pathweave_schema_and_rls.sql`, `002_admin_demo_access_codes.sql`, `003_simulation_sessions_and_ledger.sql`) in your Supabase SQL Editor or via `supabase db push`.

## 7. Running & Testing
```bash
# Development (single browser origin http://localhost:8000 -> API :3001)
npm run dev

# Full quality gate (ESLint 9, tsc --noEmit, Vitest, Vite production build)
npm run verify

# Enforced >= 80% backend/shared coverage gate
npm run test:coverage

# Production single-port build & serve on http://localhost:8000
npm run build
npm run start:8000

# Playwright Chromium E2E + Axe WCAG 2.1 AA accessibility checks
npm run test:e2e
```
