-- Track exchange-only realized profit baselines and snapshots for exploit-proof Solo & Clan tournaments

alter table public.tournament_entries
  add column if not exists start_exchange_profit   double precision not null default 0,
  add column if not exists current_exchange_profit double precision not null default 0;

alter table public.tournament_clan_entries
  add column if not exists member_baselines        jsonb not null default '{}'::jsonb,
  add column if not exists current_exchange_profit double precision not null default 0;
