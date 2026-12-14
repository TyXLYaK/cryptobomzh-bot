-- First-touch traffic source attribution & early-trade engagement tracking.

alter table public.players
  add column if not exists traffic_source text not null default '',
  add column if not exists first_trades_count integer not null default 0;

create index if not exists idx_players_traffic_source
  on public.players (traffic_source, created_at desc)
  where traffic_source <> '';
