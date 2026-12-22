-- CHAYNIY TOWN shared-player schema (initial draft)
-- Apply only after creating the project's Supabase instance and reviewing this migration.

create extension if not exists pgcrypto;

create table if not exists public.players (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.player_identities (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  provider text not null check (provider in ('telegram', 'supabase_apple')),
  provider_subject text not null,
  created_at timestamptz not null default now(),
  unique (provider, provider_subject),
  unique (player_id, provider)
);

create table if not exists public.player_game_state (
  player_id uuid primary key references public.players(id) on delete cascade,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.account_link_codes (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references public.players(id) on delete cascade,
  code_hash text not null unique,
  intended_provider text not null check (intended_provider in ('telegram', 'supabase_apple')),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists account_link_codes_expiry_idx
  on public.account_link_codes (expires_at)
  where consumed_at is null;

create table if not exists public.legacy_imports (
  player_id uuid primary key references public.players(id) on delete cascade,
  imported_at timestamptz not null default now(),
  source_version text not null,
  source_digest text not null
);

alter table public.players enable row level security;
alter table public.player_identities enable row level security;
alter table public.player_game_state enable row level security;
alter table public.account_link_codes enable row level security;
alter table public.legacy_imports enable row level security;

-- No direct client policies are intentionally added in this first draft.
-- All reads/writes go through authenticated Edge Functions using server-side
-- authorization and the service role. Never ship the service-role key to clients.
