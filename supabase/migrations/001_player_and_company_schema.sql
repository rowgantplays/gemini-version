-- ============================================================================
-- Bengaluru Vehicle Simulator — Player Accounts, Transport Company & Fleet Schema
-- Migration: 001_player_and_company_schema.sql
-- Dialect: PostgreSQL (Supabase)
--
-- Security model:
--   * Every player-owned table enforces Row Level Security (RLS).
--   * auth.uid() must match owner / member checks; one player cannot read or
--     modify another player's private profile, finances, vehicles, or employees.
--   * Never expose the Supabase service_role key in frontend code.
-- ============================================================================

create extension if not exists "pgcrypto";

-- ----------------------------------------------------------------------------
-- Shared updated_at trigger helper
-- ----------------------------------------------------------------------------
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ----------------------------------------------------------------------------
-- 1. Player Profiles (linked 1:1 with auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.player_profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  player_code text unique not null default ('BLR-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  username text unique not null,
  display_name text not null,
  avatar_url text,
  is_guest boolean not null default false,
  career_level integer not null default 1 check (career_level >= 1),
  reputation integer not null default 10 check (reputation >= 0),
  cash_wallet numeric(14, 2) not null default 500 check (cash_wallet >= 0),
  personal_bank_balance numeric(14, 2) not null default 2000 check (personal_bank_balance >= 0),
  completed_missions integer not null default 0 check (completed_missions >= 0),
  owned_vehicles jsonb not null default '["auto"]'::jsonb,
  garage_state jsonb not null default '{}'::jsonb,
  career_state jsonb not null default '{}'::jsonb,
  active_vehicle_id text not null default 'auto',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_player_profiles_updated on public.player_profiles;
create trigger trg_player_profiles_updated
  before update on public.player_profiles
  for each row execute function public.set_updated_at();

alter table public.player_profiles enable row level security;

drop policy if exists "Players can read own profile" on public.player_profiles;
create policy "Players can read own profile"
  on public.player_profiles for select
  using (auth.uid() = id);

drop policy if exists "Players can insert own profile" on public.player_profiles;
create policy "Players can insert own profile"
  on public.player_profiles for insert
  with check (auth.uid() = id);

drop policy if exists "Players can update own profile" on public.player_profiles;
create policy "Players can update own profile"
  on public.player_profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. Transport Companies
-- ----------------------------------------------------------------------------
create table if not exists public.companies (
  id uuid primary key default gen_random_uuid(),
  company_code text unique not null default ('CMP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))),
  owner_id uuid not null references public.player_profiles (id) on delete cascade,
  name text not null check (char_length(trim(name)) between 3 and 60),
  logo_id text not null default 'emerald_wheel',
  company_type text not null check (company_type in (
    'auto_services',
    'bike_taxi',
    'car_taxi',
    'bus_transport',
    'cargo_logistics',
    'multi_transport'
  )),
  office_mode text not null default 'rented' check (office_mode in ('rented', 'owned')),
  office_tier integer not null default 1 check (office_tier between 1 and 5),
  garage_mode text not null default 'rented' check (garage_mode in ('rented', 'owned')),
  garage_capacity integer not null default 4 check (garage_capacity between 2 and 60),
  bank_balance numeric(14, 2) not null default 0 check (bank_balance >= 0),
  reputation integer not null default 10 check (reputation >= 0),
  daily_revenue numeric(14, 2) not null default 0,
  monthly_revenue numeric(14, 2) not null default 0,
  operating_expenses numeric(14, 2) not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_companies_owner on public.companies (owner_id);

drop trigger if exists trg_companies_updated on public.companies;
create trigger trg_companies_updated
  before update on public.companies
  for each row execute function public.set_updated_at();

alter table public.companies enable row level security;

-- Multiplayer-ready membership table (owner, partner, manager, employee)
create table if not exists public.company_members (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  player_id uuid not null references public.player_profiles (id) on delete cascade,
  role text not null check (role in ('owner', 'partner', 'manager', 'employee')),
  share_pct numeric(5, 2) not null default 0 check (share_pct >= 0 and share_pct <= 100),
  joined_at timestamptz not null default now(),
  unique (company_id, player_id)
);

create index if not exists idx_company_members_player on public.company_members (player_id);
alter table public.company_members enable row level security;

-- Helper: check if caller owns or belongs to a company
create or replace function public.is_company_owner(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.companies
    where id = target_company_id and owner_id = auth.uid()
  );
$$;

create or replace function public.is_company_member(target_company_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.companies
    where id = target_company_id and owner_id = auth.uid()
  ) or exists (
    select 1 from public.company_members
    where company_id = target_company_id and player_id = auth.uid()
  );
$$;

drop policy if exists "Company members can read company" on public.companies;
create policy "Company members can read company"
  on public.companies for select
  using (public.is_company_member(id));

drop policy if exists "Players can create own company" on public.companies;
create policy "Players can create own company"
  on public.companies for insert
  with check (auth.uid() = owner_id);

drop policy if exists "Owners can update company" on public.companies;
create policy "Owners can update company"
  on public.companies for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

drop policy if exists "Owners can delete company" on public.companies;
create policy "Owners can delete company"
  on public.companies for delete
  using (auth.uid() = owner_id);

drop policy if exists "Members can view membership" on public.company_members;
create policy "Members can view membership"
  on public.company_members for select
  using (public.is_company_member(company_id));

drop policy if exists "Owners can manage membership" on public.company_members;
create policy "Owners can manage membership"
  on public.company_members for all
  using (public.is_company_owner(company_id))
  with check (public.is_company_owner(company_id));

-- Multiplayer-ready invites table (for future co-op / hiring real players)
create table if not exists public.company_invites (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  invited_by uuid not null references public.player_profiles (id) on delete cascade,
  invitee_player_id uuid references public.player_profiles (id) on delete cascade,
  role text not null default 'employee' check (role in ('partner', 'manager', 'employee')),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '7 days')
);

alter table public.company_invites enable row level security;

drop policy if exists "Owners or invitees can view invites" on public.company_invites;
create policy "Owners or invitees can view invites"
  on public.company_invites for select
  using (public.is_company_owner(company_id) or invitee_player_id = auth.uid());

drop policy if exists "Owners can create invites" on public.company_invites;
create policy "Owners can create invites"
  on public.company_invites for insert
  with check (public.is_company_owner(company_id) and invited_by = auth.uid());

drop policy if exists "Owners or invitees can update invites" on public.company_invites;
create policy "Owners or invitees can update invites"
  on public.company_invites for update
  using (public.is_company_owner(company_id) or invitee_player_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 3. Company Vehicle Fleet
-- ----------------------------------------------------------------------------
create table if not exists public.company_vehicles (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  catalog_id text not null,
  name text not null,
  vehicle_class text not null check (vehicle_class in ('auto', 'bike', 'car', 'minibus', 'bus', 'truck', 'van')),
  registration_no text unique not null,
  purchase_price numeric(12, 2) not null check (purchase_price >= 0),
  condition_pct integer not null default 100 check (condition_pct between 0 and 100),
  fuel_pct integer not null default 100 check (fuel_pct between 0 and 100),
  maintenance_cost numeric(12, 2) not null default 120 check (maintenance_cost >= 0),
  assigned_driver_id uuid,
  assigned_route text,
  daily_earnings numeric(12, 2) not null default 0,
  total_distance_km numeric(12, 2) not null default 0,
  status text not null default 'idle' check (status in ('idle', 'active', 'maintenance')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_company_vehicles_company on public.company_vehicles (company_id);
alter table public.company_vehicles enable row level security;

drop policy if exists "Members can view company vehicles" on public.company_vehicles;
create policy "Members can view company vehicles"
  on public.company_vehicles for select
  using (public.is_company_member(company_id));

drop policy if exists "Owners can manage company vehicles" on public.company_vehicles;
create policy "Owners can manage company vehicles"
  on public.company_vehicles for all
  using (public.is_company_owner(company_id))
  with check (public.is_company_owner(company_id));

-- ----------------------------------------------------------------------------
-- 4. Company AI Employees & Drivers
-- ----------------------------------------------------------------------------
create table if not exists public.company_employees (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  name text not null,
  role text not null check (role in (
    'auto_driver',
    'bike_rider',
    'taxi_driver',
    'bus_driver',
    'truck_driver',
    'mechanic',
    'office_manager'
  )),
  avatar_color text not null default '#059669',
  salary_per_cycle numeric(12, 2) not null check (salary_per_cycle >= 0),
  skill_level integer not null default 1 check (skill_level between 1 and 10),
  experience integer not null default 0 check (experience >= 0),
  rating numeric(3, 2) not null default 4.2 check (rating between 1.0 and 5.0),
  assigned_vehicle_id uuid references public.company_vehicles (id) on delete set null,
  status text not null default 'idle' check (status in ('idle', 'driving', 'resting', 'managing')),
  hired_at timestamptz not null default now()
);

create index if not exists idx_company_employees_company on public.company_employees (company_id);
alter table public.company_employees enable row level security;

drop policy if exists "Members can view company employees" on public.company_employees;
create policy "Members can view company employees"
  on public.company_employees for select
  using (public.is_company_member(company_id));

drop policy if exists "Owners can manage company employees" on public.company_employees;
create policy "Owners can manage company employees"
  on public.company_employees for all
  using (public.is_company_owner(company_id))
  with check (public.is_company_owner(company_id));

-- Add FK from vehicles.assigned_driver_id -> employees.id cleanly
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'fk_vehicle_assigned_driver'
  ) then
    alter table public.company_vehicles
      add constraint fk_vehicle_assigned_driver
      foreign key (assigned_driver_id) references public.company_employees (id) on delete set null;
  end if;
end $$;

-- ----------------------------------------------------------------------------
-- 5. Company Missions & Contracts
-- ----------------------------------------------------------------------------
create table if not exists public.company_contracts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id) on delete cascade,
  contract_type text not null check (contract_type in (
    'passenger',
    'corporate',
    'airport',
    'school_bus',
    'city_bus',
    'goods_delivery',
    'warehouse',
    'long_distance'
  )),
  title text not null,
  client_name text not null,
  required_class text not null check (required_class in ('auto', 'bike', 'car', 'minibus', 'bus', 'truck', 'van')),
  payout numeric(12, 2) not null check (payout > 0),
  penalty numeric(12, 2) not null default 0 check (penalty >= 0),
  deadline_at timestamptz not null,
  assigned_vehicle_id uuid references public.company_vehicles (id) on delete set null,
  status text not null default 'active' check (status in ('available', 'active', 'completed', 'failed')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

create index if not exists idx_company_contracts_company on public.company_contracts (company_id);
alter table public.company_contracts enable row level security;

drop policy if exists "Members can view contracts" on public.company_contracts;
create policy "Members can view contracts"
  on public.company_contracts for select
  using (public.is_company_member(company_id));

drop policy if exists "Owners can manage contracts" on public.company_contracts;
create policy "Owners can manage contracts"
  on public.company_contracts for all
  using (public.is_company_owner(company_id))
  with check (public.is_company_owner(company_id));

-- ----------------------------------------------------------------------------
-- 6. Financial Ledger & Trip History
-- ----------------------------------------------------------------------------
create table if not exists public.financial_transactions (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.player_profiles (id) on delete cascade,
  company_id uuid references public.companies (id) on delete set null,
  account text not null check (account in ('personal_cash', 'personal_bank', 'company_bank')),
  tx_type text not null check (tx_type in ('income', 'expense', 'transfer_in', 'transfer_out', 'salary', 'maintenance', 'purchase', 'sale', 'penalty')),
  amount numeric(14, 2) not null check (amount > 0),
  description text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_fin_tx_player on public.financial_transactions (player_id, created_at desc);
alter table public.financial_transactions enable row level security;

drop policy if exists "Players can read own transactions" on public.financial_transactions;
create policy "Players can read own transactions"
  on public.financial_transactions for select
  using (auth.uid() = player_id or (company_id is not null and public.is_company_owner(company_id)));

drop policy if exists "Players can insert own transactions" on public.financial_transactions;
create policy "Players can insert own transactions"
  on public.financial_transactions for insert
  with check (auth.uid() = player_id);

create table if not exists public.trip_history (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.player_profiles (id) on delete cascade,
  company_id uuid references public.companies (id) on delete set null,
  vehicle_name text not null,
  driver_name text not null,
  route_label text not null,
  distance_km numeric(10, 2) not null default 0,
  payout numeric(12, 2) not null default 0,
  source text not null check (source in ('player', 'ai_driver', 'contract')),
  created_at timestamptz not null default now()
);

create index if not exists idx_trip_history_player on public.trip_history (player_id, created_at desc);
alter table public.trip_history enable row level security;

drop policy if exists "Players can read own trips" on public.trip_history;
create policy "Players can read own trips"
  on public.trip_history for select
  using (auth.uid() = player_id or (company_id is not null and public.is_company_member(company_id)));

drop policy if exists "Players can insert own trips" on public.trip_history;
create policy "Players can insert own trips"
  on public.trip_history for insert
  with check (auth.uid() = player_id);

-- ----------------------------------------------------------------------------
-- 7. Full Cloud Save Snapshot Table (seamless cross-device sync)
-- ----------------------------------------------------------------------------
create table if not exists public.player_cloud_saves (
  player_id uuid primary key references public.player_profiles (id) on delete cascade,
  save_version integer not null default 1,
  payload jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.player_cloud_saves enable row level security;

drop policy if exists "Players can access own cloud save" on public.player_cloud_saves;
create policy "Players can access own cloud save"
  on public.player_cloud_saves for all
  using (auth.uid() = player_id)
  with check (auth.uid() = player_id);

-- ----------------------------------------------------------------------------
-- 8. Public Multiplayer-Ready Company Leaderboard View (non-sensitive fields)
-- ----------------------------------------------------------------------------
create or replace view public.company_leaderboard
with (security_invoker = true) as
select
  c.company_code,
  c.name,
  c.logo_id,
  c.company_type,
  c.reputation,
  c.office_tier,
  c.created_at
from public.companies c
order by c.reputation desc, c.created_at asc;

-- ----------------------------------------------------------------------------
-- 9. Auto-create Player Profile Trigger on auth.users signup (Email/Google/Guest)
-- ----------------------------------------------------------------------------
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  raw_name text;
  base_username text;
begin
  raw_name := coalesce(
    new.raw_user_meta_data ->> 'display_name',
    new.raw_user_meta_data ->> 'full_name',
    new.raw_user_meta_data ->> 'name',
    case when new.is_anonymous then 'Guest Driver' else split_part(coalesce(new.email, 'driver'), '@', 1) end
  );
  base_username := coalesce(
    nullif(regexp_replace(lower(coalesce(new.raw_user_meta_data ->> 'username', raw_name)), '[^a-z0-9_]', '', 'g'), ''),
    'driver'
  ) || '_' || substr(replace(new.id::text, '-', ''), 1, 6);

  insert into public.player_profiles (
    id,
    username,
    display_name,
    avatar_url,
    is_guest
  )
  values (
    new.id,
    base_username,
    left(raw_name, 48),
    new.raw_user_meta_data ->> 'avatar_url',
    coalesce(new.is_anonymous, false)
  )
  on conflict (id) do update
  set
    is_guest = coalesce(new.is_anonymous, false),
    avatar_url = coalesce(excluded.avatar_url, public.player_profiles.avatar_url);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 10. Atomic Account Transfer RPC (personal_cash <-> personal_bank <-> company_bank)
-- ----------------------------------------------------------------------------
create or replace function public.rpc_transfer_funds(
  p_from text,
  p_to text,
  p_amount numeric,
  p_company_id uuid default null,
  p_note text default 'Account transfer'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_profile public.player_profiles%rowtype;
  v_company public.companies%rowtype;
begin
  if v_uid is null then
    raise exception 'Authentication required';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Transfer amount must be positive';
  end if;
  if p_from = p_to then
    raise exception 'Source and destination accounts must differ';
  end if;

  select * into v_profile from public.player_profiles where id = v_uid for update;
  if not found then
    raise exception 'Player profile not found';
  end if;

  if p_from = 'company_bank' or p_to = 'company_bank' then
    if p_company_id is null then
      raise exception 'Company ID required';
    end if;
    select * into v_company from public.companies
      where id = p_company_id and owner_id = v_uid for update;
    if not found then
      raise exception 'Company not found or unauthorized';
    end if;
  end if;

  -- Debit source
  if p_from = 'personal_cash' then
    if v_profile.cash_wallet < p_amount then raise exception 'Insufficient personal cash'; end if;
    update public.player_profiles set cash_wallet = cash_wallet - p_amount where id = v_uid;
  elsif p_from = 'personal_bank' then
    if v_profile.personal_bank_balance < p_amount then raise exception 'Insufficient personal bank balance'; end if;
    update public.player_profiles set personal_bank_balance = personal_bank_balance - p_amount where id = v_uid;
  elsif p_from = 'company_bank' then
    if v_company.bank_balance < p_amount then raise exception 'Insufficient company bank balance'; end if;
    update public.companies set bank_balance = bank_balance - p_amount where id = p_company_id;
  else
    raise exception 'Invalid source account';
  end if;

  -- Credit destination
  if p_to = 'personal_cash' then
    update public.player_profiles set cash_wallet = cash_wallet + p_amount where id = v_uid;
  elsif p_to = 'personal_bank' then
    update public.player_profiles set personal_bank_balance = personal_bank_balance + p_amount where id = v_uid;
  elsif p_to = 'company_bank' then
    update public.companies set bank_balance = bank_balance + p_amount where id = p_company_id;
  else
    raise exception 'Invalid destination account';
  end if;

  insert into public.financial_transactions (player_id, company_id, account, tx_type, amount, description)
  values
    (v_uid, p_company_id, p_from, 'transfer_out', p_amount, p_note || ' -> ' || p_to),
    (v_uid, p_company_id, p_to, 'transfer_in', p_amount, p_note || ' <- ' || p_from);

  return jsonb_build_object('ok', true, 'amount', p_amount, 'from', p_from, 'to', p_to);
end;
$$;
