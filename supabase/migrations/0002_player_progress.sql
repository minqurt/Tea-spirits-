-- Per-player cloud progress for CHAYNIY TOWN.
-- Apply in the Supabase SQL Editor before deploying the player-sync function.

create table if not exists public.player_progress (
  telegram_user_id text primary key,
  state jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  revision bigint not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.player_progress enable row level security;
-- No anon/authenticated policies: all access is mediated by the Edge Function
-- using the service-role key, which must never be shipped to the client.

create or replace function public.save_player_progress(p_telegram_user_id text, p_state jsonb)
returns table(saved_revision bigint, saved_at timestamptz)
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_telegram_user_id is null or length(p_telegram_user_id) < 1
     or jsonb_typeof(p_state) <> 'object' then
    raise exception 'invalid player progress';
  end if;

  return query
  insert into public.player_progress as current
    (telegram_user_id, state, revision, created_at, updated_at)
  values
    (p_telegram_user_id, p_state, 1, now(), now())
  on conflict (telegram_user_id) do update
    set state = excluded.state,
        revision = current.revision + 1,
        updated_at = now()
  returning current.revision, current.updated_at;
end;
$$;

revoke all on function public.save_player_progress(text, jsonb) from public, anon, authenticated;
grant execute on function public.save_player_progress(text, jsonb) to service_role;
