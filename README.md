# PathWeave — Autonomous Emergency Response & Supply Chain Logistics Swarm

## 1. Project Overview & Problem Statement
During emergencies such as cyclones, floods, earthquakes, or grid blackouts, coordinating essential supplies is disrupted by damaged roads, washed-out bridges, warehouse outages, and rapidly shifting weather. **PathWeave** solves this through a collaborative network of **5 specialized AI agents** that monitor real-time weather and vehicle locations, balance regional supplier inventories (including cold-chain medical supplies), compute hazard-aware A* delivery routes, and autonomously dispatch and reroute heterogeneous convoys.

## 2. Core Features
- **5-Agent Swarm Engine (`SwarmSimulationEngine`)**: `SENTINEL-WX`, `BROKER-INV`, `PATHFINDER-NAV`, `DISPATCH-FLT`, and `ORCHESTRATOR-CMD` collaborating over a real-time event bus with `AUTONOMOUS` and `SUPERVISED` (Human-in-the-Loop) modes.
- **Dual Geospatial Maps**: Switch live between the **Tactical A* Schematic Grid** (SVG) and **Live Geo Map (Leaflet + CARTO Dark / OpenStreetMap)** across 4 regional disaster theaters (`coastal-cyclone`, `mountain-seismic`, `urban-grid-collapse`, `river-dam-breach`).
- **Interactive Carousels**: Fleet Telemetry (`Track`, `Refuel`, `Recall`), Relief Hubs Triage (`Dispatch`, `Surge`), Swarm Agents Spotlight, and Disaster Theater Mission Switcher.
- **Swarm Intel & Route Lab**: 5-Agent Collaboration Mesh, Hub × Supply Deficit Heatmap Matrix, A* Route What-If Analyzer, and 24h Storm Trajectory Forecast.
- **Gemini 2.5 Flash AI (`@google/genai`) + Zod Validation**: Executive Tactical SITREPs, AI Crisis Commander Drills with 0–10 evaluation (keeping rubric `expectedPoints` hidden server-side), and Multi-Day Recovery Plans with 1-shot JSON repair retry.
- **Supabase Auth, PostgreSQL, RLS & Realtime**: Authenticated profiles, saved mission snapshots, persisted relief orders, AI briefings, crisis drills, and field notes protected by Row Level Security (`to authenticated` + `(select auth.uid()) = user_id`).
- **Resilience & Security**: Circuit breakers + exponential backoff retries (`Open-Meteo` & `Gemini`), `helmet`, `express-rate-limit`, Zod body validation, React `ErrorBoundary`, and Developer API Portal (`/api/v1/openapi.json`, Postman v2.1, CSV, Markdown SITREP).

## 3. Technology Stack
- **Frontend**: React 19, TypeScript, Vite (code-split chunks + lazy routes), Tailwind CSS v4, Framer Motion, React Router, Leaflet, Lucide Icons
- **Backend**: Node.js 22, Express 5, TypeScript, `@google/genai`, `@supabase/supabase-js`, Zod, Helmet, Express Rate Limit, Server-Sent Events (SSE)
- **Database & Auth**: Supabase PostgreSQL, Supabase Auth, Row Level Security (RLS), Supabase Realtime
- **Integrations**: Open-Meteo Forecast API, CARTO / OpenStreetMap Tiles, Gemini 2.5 Flash
- **Testing & DevOps**: Vitest, Playwright (Google Chrome E2E), GitHub Actions CI, Docker, Nginx Reverse Proxy

## 4. Architecture & Same-Origin Deployment Modes
1. **Production Reverse Proxy (Recommended — `docker-compose.yml` + `nginx/nginx.conf`)**:
   - Nginx listens on a single public port (`80` / mapped to `8000`), routes `/api/v1/stream` (SSE with `proxy_buffering off`) and `/api/` to `backend:3001`, and routes `/` to `frontend:80` — zero CORS issues and decoupled scaling.
2. **Single-Server / Single-Port (`npm run build && npm run start:8000`)**:
   - Express serves the production `dist/` SPA bundle and `/api/v1/*` + SSE on **`http://localhost:8000`**.
3. **Local Dev Proxy (`npm run dev`)**:
   - Vite runs on **`http://localhost:8000`** and proxies `/api` to Express on `:3001` (same-origin for the browser).

## 5. Folder Structure
```text
├── shared/                 # Domain types, 4 disaster scenarios, generated Supabase DB types
├── server/
│   ├── engine/             # SwarmSimulationEngine, A* pathfinder, Gemini, Open-Meteo, CircuitBreaker, Persistence
│   ├── middleware/         # Auth JWT verification, Zod body validation, security headers
│   ├── validation/         # Zod request & Gemini response schemas
│   └── index.ts            # Express REST API v1 + SSE + static SPA server
├── src/
│   ├── pages/              # LandingPage, AuthPage, OnboardingPage, DrillsPage, HistoryPage
│   ├── components/         # TacticalMap, LeafletGeoMap, Carousels, SwarmIntelLab, ApiExplorerPanel, ErrorBoundary
│   ├── context/            # AuthContext (Supabase Auth + Demo Commander fallback)
│   └── App.tsx             # Live Command Center (/dashboard)
├── supabase/migrations/    # PostgreSQL schema, RLS policies, indexes, Realtime publication
├── nginx/                  # Reverse proxy & frontend SPA Nginx configs
└── tests/                  # Vitest unit/HTTP integration tests + Playwright Chrome E2E suite
```

## 6. Installation & Environment Configuration
1. Copy `.env.example` to `.env` (never commit `.env`):
   - `PORT=3001`
   - `GEMINI_API_KEY=...` *(optional; deterministic Swarm Synthesis fallback works without it)*
   - `SUPABASE_URL=`, `SUPABASE_ANON_KEY=`, `VITE_SUPABASE_URL=`, `VITE_SUPABASE_ANON_KEY=` *(optional; Demo Commander mode works without them)*
2. Install dependencies:
   ```bash
   npm install
   ```
3. Apply [supabase/migrations/001_pathweave_schema_and_rls.sql](file:///d:/HACKATHONS%20AND%20BUILDATHONS/PROMPTWARS/supabase/migrations/001_pathweave_schema_and_rls.sql) in your Supabase SQL Editor (or via `supabase db push` / Supabase MCP).

## 7. Running & Testing
```bash
# Development (single browser origin http://localhost:8000 -> API :3001)
npm run dev

# Production single-port build & serve on http://localhost:8000
npm run build
npm run start:8000

# Production multi-container Nginx reverse proxy on http://localhost:8000
docker compose up --build

# Automated Testing
npx tsc --noEmit     # TypeScript check
npm test             # Vitest unit + API integration + resilience tests
npm run test:e2e     # Playwright Chrome end-to-end user-journey suite
```

## 8. Key API Endpoints (`/api/v1`)
- `GET /api/v1/health` • `GET /api/v1/openapi.json` • `GET /api/v1/postman.json`
- `GET /api/v1/system/resilience` • `GET /api/v1/audit` • `GET /api/v1/export/orders.csv`
- `GET /api/v1/state` • `GET /api/v1/stream` (SSE) • `GET /api/v1/routes/analyze`
- `GET /api/v1/weather/live` • `POST /api/v1/weather/sync`
- `POST /api/v1/orders` • `POST /api/v1/chaos` • `POST /api/v1/briefing`
- `POST /api/v1/drills/generate` • `POST /api/v1/drills/evaluate` • `POST /api/v1/missions/plan`
- `GET/PUT /api/v1/profile` • `GET/POST/PATCH/DELETE /api/v1/missions` • `GET/POST/DELETE /api/v1/notes`

## 9. Known Limitations & Future Improvements
- **Simulated Vehicle Telemetry**: Vehicle GPS positions simulate physics along graph corridors; future versions can ingest live IoT/GPS MQTT streams.
- **Email Confirmation**: For rapid hackathon demos with Supabase Auth, disable *Confirm email* in Supabase Auth settings or use *Instant Demo Commander Access*.
- **Future Improvements**: Live OSRM street-geometry polylines, multi-region Redis Pub/Sub SSE scaling, and push notifications for critical hub depletion alerts.
