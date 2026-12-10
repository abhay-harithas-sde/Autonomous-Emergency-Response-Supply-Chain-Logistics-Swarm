-- PathWeave Migration 002: Commander Rank Roles & Admin-Generated Secret Demo Auth Codes

-- 1. Add rank_role to public.profiles
alter table public.profiles
  add column if not exists rank_role text not null default 'FIELD_OFFICER';

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'profiles_rank_role_check'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_rank_role_check
      check (rank_role in ('FIELD_OFFICER', 'SENIOR_COORDINATOR', 'ADMIN', 'SUPREME_COMMANDER'));
  end if;
end $$;

-- Prevent non-admin authenticated clients from self-escalating rank_role via PostgREST
create or replace function public.guard_profile_rank_role()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_rank text;
begin
  if auth.role() = 'authenticated' then
    if tg_op = 'INSERT' then
      new.rank_role := 'FIELD_OFFICER';
    elsif tg_op = 'UPDATE' and new.rank_role is distinct from old.rank_role then
      select p.rank_role into caller_rank from public.profiles p where p.id = auth.uid();
      if caller_rank is distinct from 'SUPREME_COMMANDER' then
        raise exception 'Only Higher-Rank Admins (SUPREME_COMMANDER) may change rank_role';
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_guard_profile_rank_role on public.profiles;
create trigger trg_guard_profile_rank_role
  before insert or update on public.profiles
  for each row execute function public.guard_profile_rank_role();

-- Helper function: is current user ADMIN or SUPREME_COMMANDER?
create or replace function public.is_admin_commander(p_uid uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles
    where id = p_uid
      and rank_role in ('ADMIN', 'SUPREME_COMMANDER')
  );
$$;

-- 2. Admin-issued Secret Demo Auth Codes table (stores SHA-256 hash only, never plaintext)
create table if not exists public.demo_access_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  code_prefix text not null,
  label text not null default 'Hackathon Demo Access',
  created_by uuid not null references auth.users(id) on delete cascade,
  created_by_email text not null,
  created_by_rank text not null check (created_by_rank in ('ADMIN', 'SUPREME_COMMANDER')),
  max_uses integer not null default 5 check (max_uses >= 1 and max_uses <= 1000),
  uses_count integer not null default 0 check (uses_count >= 0),
  expires_at timestamptz not null,
  revoked boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_demo_access_codes_hash on public.demo_access_codes (code_hash);
create index if not exists idx_demo_access_codes_created on public.demo_access_codes (created_at desc);

alter table public.demo_access_codes enable row level security;

drop policy if exists "Admins can view demo access codes" on public.demo_access_codes;
create policy "Admins can view demo access codes"
  on public.demo_access_codes for select to authenticated
  using (public.is_admin_commander(auth.uid()));

drop policy if exists "Admins can create demo access codes" on public.demo_access_codes;
create policy "Admins can create demo access codes"
  on public.demo_access_codes for insert to authenticated
  with check (
    public.is_admin_commander(auth.uid())
    and created_by = auth.uid()
  );

drop policy if exists "Admins can update or revoke demo access codes" on public.demo_access_codes;
create policy "Admins can update or revoke demo access codes"
  on public.demo_access_codes for update to authenticated
  using (public.is_admin_commander(auth.uid()))
  with check (public.is_admin_commander(auth.uid()));

-- 3. Atomic RPC to redeem a hashed secret demo auth code (callable via server/anon without exposing table)
create or replace function public.redeem_demo_access_code(p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  rec public.demo_access_codes%rowtype;
begin
  select * into rec
  from public.demo_access_codes
  where code_hash = p_code_hash
  for update;

  if not found then
    return jsonb_build_object('valid', false, 'reason', 'Invalid secret auth code');
  end if;

  if rec.revoked then
    return jsonb_build_object('valid', false, 'reason', 'This secret auth code has been revoked');
  end if;

  if rec.expires_at <= now() then
    return jsonb_build_object('valid', false, 'reason', 'This secret auth code has expired');
  end if;

  if rec.uses_count >= rec.max_uses then
    return jsonb_build_object('valid', false, 'reason', 'This secret auth code has reached its maximum uses');
  end if;

  update public.demo_access_codes
  set uses_count = uses_count + 1
  where id = rec.id;

  return jsonb_build_object(
    'valid', true,
    'id', rec.id,
    'label', rec.label,
    'codePrefix', rec.code_prefix,
    'createdByEmail', rec.created_by_email,
    'createdByRank', rec.created_by_rank,
    'usesCount', rec.uses_count + 1,
    'maxUses', rec.max_uses,
    'expiresAt', rec.expires_at
  );
end;
$$;

revoke all on function public.redeem_demo_access_code(text) from public;
grant execute on function public.redeem_demo_access_code(text) to anon, authenticated, service_role;

-- 4. Higher-Rank Admin (SUPREME_COMMANDER) RPC to assign commander ranks
create or replace function public.admin_set_commander_rank(p_target_email text, p_new_rank text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_rank text;
  updated_id uuid;
begin
  select rank_role into caller_rank from public.profiles where id = auth.uid();
  if caller_rank is distinct from 'SUPREME_COMMANDER' then
    return jsonb_build_object('ok', false, 'error', 'Higher-Rank Admin (SUPREME_COMMANDER) privileges required');
  end if;

  if p_new_rank not in ('FIELD_OFFICER', 'SENIOR_COORDINATOR', 'ADMIN', 'SUPREME_COMMANDER') then
    return jsonb_build_object('ok', false, 'error', 'Invalid rank_role');
  end if;

  update public.profiles
  set rank_role = p_new_rank, updated_at = now()
  where lower(email) = lower(trim(p_target_email))
  returning id into updated_id;

  if updated_id is null then
    return jsonb_build_object('ok', false, 'error', 'Commander profile not found for email');
  end if;

  return jsonb_build_object('ok', true, 'id', updated_id, 'email', lower(trim(p_target_email)), 'rankRole', p_new_rank);
end;
$$;

revoke all on function public.admin_set_commander_rank(text, text) from public;
grant execute on function public.admin_set_commander_rank(text, text) to authenticated, service_role;
