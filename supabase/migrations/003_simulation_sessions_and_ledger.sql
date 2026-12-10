-- Phase 2 & 5 Scaling Schema: Durable Simulation Session Checkpoints & Cryptographic Audit Ledger
create table if not exists public.simulation_sessions (
  user_id uuid primary key references auth.users (id) on delete cascade,
  scenario_id text not null default 'coastal-cyclone',
  tick integer not null default 0,
  state_json jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.simulation_sessions enable row level security;

drop policy if exists "Commanders read own simulation checkpoints" on public.simulation_sessions;
create policy "Commanders read own simulation checkpoints"
  on public.simulation_sessions for select
  using (auth.uid() = user_id);

drop policy if exists "Commanders write own simulation checkpoints" on public.simulation_sessions;
create policy "Commanders write own simulation checkpoints"
  on public.simulation_sessions for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create table if not exists public.audit_ledger_entries (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  entry_index integer not null,
  actor text not null,
  action text not null,
  scenario_id text not null,
  detail text not null,
  prev_hash text not null,
  entry_hash text not null,
  created_at timestamptz not null default now()
);

alter table public.audit_ledger_entries enable row level security;

drop policy if exists "Commanders read own ledger entries" on public.audit_ledger_entries;
create policy "Commanders read own ledger entries"
  on public.audit_ledger_entries for select
  using (auth.uid() = user_id);

drop policy if exists "Commanders insert own ledger entries" on public.audit_ledger_entries;
create policy "Commanders insert own ledger entries"
  on public.audit_ledger_entries for insert
  with check (auth.uid() = user_id);
