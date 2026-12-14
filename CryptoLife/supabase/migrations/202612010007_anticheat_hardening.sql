-- Anti-cheat hardening: server-verified flags, strike tracking, ban enforcement, and verified leaderboard index

alter table public.players
  add column if not exists cheat_strikes integer not null default 0,
  add column if not exists cheat_reason text,
  add column if not exists is_banned boolean not null default false,
  add column if not exists last_verified_at timestamptz;

create index if not exists players_verified_season_idx
  on public.players (season_number, is_banned, score_verified, season_points desc);

-- Mark clean existing players with reasonable balances as verified so active leaderboards remain populated
update public.players
set score_verified = true
where is_banned = false
  and cheat_strikes = 0
  and net_worth <= 500000
  and score_verified = false;
