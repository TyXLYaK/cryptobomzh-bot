-- P2P v2: Seasonal objective telemetry trust (completion + response speed),
-- 2-stage 2-hour auto-expiry attribution, configurable auto-sleep for open orders,
-- and cosmetic like/dislike review counters.

alter table public.players
  add column if not exists p2p_completion_pct double precision default null,
  add column if not exists p2p_avg_response_sec integer default null,
  add column if not exists p2p_speed_pct double precision default null,
  add column if not exists p2p_trust_season integer not null default 0,
  add column if not exists p2p_prev_season_rating double precision default null,
  add column if not exists p2p_auto_sleep_min integer not null default 120,
  add column if not exists p2p_manual_offline boolean not null default false,
  add column if not exists p2p_likes integer not null default 0,
  add column if not exists p2p_dislikes integer not null default 0;

alter table public.p2p_deals
  add column if not exists expired_fault text not null default '';

create index if not exists idx_p2p_deals_active_paid_expires
  on public.p2p_deals (status, expires_at)
  where status in ('active', 'paid');
