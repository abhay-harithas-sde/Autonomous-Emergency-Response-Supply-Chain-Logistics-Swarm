-- PathWeave Database Schema, Row Level Security (RLS), and Realtime Setup
-- Compatible with Supabase PostgreSQL

create extension if not exists pgcrypto;

-- 1. COMMANDER PROFILES
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default 'Field Commander',
  email text,
  agency text default 'Emergency Response Ops',
  experience_level text default 'Senior Coordinator',
  preferred_scenario text default 'coastal-cyclone',
  default_autonomy_mode text default 'AUTONOMOUS',
  alert_threshold_hours numeric default 3.0,
  onboarding_completed boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 2. SAVED MISSIONS / OPERATION SNAPSHOTS
create table if not exists public.missions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  scenario_id text not null,
  sim_time_label text not null,
  fulfillment_pct integer default 0,
  active_convoys integer default 0,
  reroutes_executed integer default 0,
  population_served integer default 0,
  snapshot_json jsonb not null,
  is_favourite boolean default false,
  is_archived boolean default false,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 3. PERSISTED RELIEF ORDERS (REALTIME TRACKED)
create table if not exists public.relief_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_id uuid references public.missions(id) on delete cascade,
  external_order_id text not null,
  hub_name text not null,
  supply_type text not null,
  quantity integer not null,
  priority text not null,
  status text not null default 'PENDING_TRIAGE',
  assigned_depot text,
  assigned_vehicle text,
  safety_score integer,
  eta_minutes integer,
  reasoning text,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- 4. GEMINI AI BRIEFINGS & RECOVERY PLANS
create table if not exists public.ai_briefings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scenario_id text not null,
  kind text not null default 'SITREP', -- 'SITREP' | 'RECOVERY_PLAN'
  headline text not null,
  payload jsonb not null,
  created_at timestamptz default now()
);

-- 5. COMMANDER CRISIS DRILLS & EVALUATIONS
create table if not exists public.commander_drills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scenario_id text not null,
  title text not null,
  dilemma_prompt text not null,
  constraints jsonb not null,
  expected_points jsonb not null, -- hidden from frontend until evaluated
  user_response text,
  score numeric,
  result_tier text,
  feedback text,
  correct_points jsonb,
  missing_points jsonb,
  improved_response text,
  status text not null default 'pending', -- 'pending' | 'evaluated'
  created_at timestamptz default now(),
  evaluated_at timestamptz
);

-- 6. COMMANDER FIELD NOTES
create table if not exists public.mission_notes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  scenario_id text not null,
  note_text text not null,
  note_type text default 'tactical',
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- ENABLE ROW LEVEL SECURITY ON EVERY TABLE
alter table public.profiles enable row level security;
alter table public.missions enable row level security;
alter table public.relief_orders enable row level security;
alter table public.ai_briefings enable row level security;
alter table public.commander_drills enable row level security;
alter table public.mission_notes enable row level security;

-- PROFILE POLICIES
create policy "Users can read own profile"
  on public.profiles for select to authenticated
  using ( (select auth.uid()) = id );
create policy "Users can insert own profile"
  on public.profiles for insert to authenticated
  with check ( (select auth.uid()) = id );
create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using ( (select auth.uid()) = id ) with check ( (select auth.uid()) = id );

-- USER-OWNED RESOURCE POLICIES (scoped to authenticated + cached auth.uid())
create policy "Users manage own missions"
  on public.missions for all to authenticated
  using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );

create policy "Users manage own relief_orders"
  on public.relief_orders for all to authenticated
  using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );

create policy "Users manage own ai_briefings"
  on public.ai_briefings for all to authenticated
  using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );

create policy "Users manage own commander_drills"
  on public.commander_drills for all to authenticated
  using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );

create policy "Users manage own mission_notes"
  on public.mission_notes for all to authenticated
  using ( (select auth.uid()) = user_id ) with check ( (select auth.uid()) = user_id );

-- INDEXES ON RLS USER_ID COLUMNS (Supabase Postgres Best Practice)
create index if not exists idx_missions_user_id on public.missions (user_id);
create index if not exists idx_relief_orders_user_id on public.relief_orders (user_id);
create index if not exists idx_relief_orders_mission_id on public.relief_orders (mission_id);
create index if not exists idx_ai_briefings_user_id on public.ai_briefings (user_id);
create index if not exists idx_commander_drills_user_id on public.commander_drills (user_id);
create index if not exists idx_mission_notes_user_id on public.mission_notes (user_id);

-- SUPABASE REALTIME PUBLICATION
alter publication supabase_realtime add table public.missions;
alter publication supabase_realtime add table public.relief_orders;
