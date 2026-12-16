-- Shared Weekly Clan Contracts progress on clans + per-member claim ledger

alter table public.clans
  add column if not exists weekly_contracts jsonb not null default '{}'::jsonb;

create table if not exists public.clan_contract_claims (
  id bigserial primary key,
  clan_tag text not null,
  user_id bigint not null references public.players(user_id) on delete cascade,
  week_key text not null,
  contract_id text not null,
  claimed_at timestamptz not null default now(),
  unique (user_id, week_key, contract_id)
);

create index if not exists clan_contract_claims_clan_week_idx
  on public.clan_contract_claims (clan_tag, week_key);

alter table public.clan_contract_claims enable row level security;

revoke all on table public.clan_contract_claims from anon, authenticated;
grant all on table public.clan_contract_claims to service_role;
grant usage, select on sequence public.clan_contract_claims_id_seq to service_role;
