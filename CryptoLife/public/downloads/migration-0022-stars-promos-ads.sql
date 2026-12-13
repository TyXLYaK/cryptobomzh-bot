-- 202612100022: In-game Premium Stars wallet, daily-capped Rewarded Ads, and Promo Codes
-- Works identically across Google Play (free policy-clean build), RuStore/APK, Web, and Telegram Mini App.

alter table public.players
  add column if not exists stars_balance integer not null default 0 check (stars_balance >= 0),
  add column if not exists daily_ads_date text not null default '',
  add column if not exists daily_ads_count integer not null default 0 check (daily_ads_count >= 0),
  add column if not exists last_ad_reward_at timestamptz;

create table if not exists public.promo_codes (
  code text primary key,
  reward_stars integer not null default 0 check (reward_stars >= 0 and reward_stars <= 5000),
  reward_cash double precision not null default 0 check (reward_cash >= 0 and reward_cash <= 100000),
  max_uses integer not null default 100 check (max_uses >= 1 and max_uses <= 1000000),
  used_count integer not null default 0 check (used_count >= 0),
  active boolean not null default true,
  note text not null default '',
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists promo_codes_active_idx
  on public.promo_codes (active, created_at desc);

create table if not exists public.promo_redemptions (
  code text not null references public.promo_codes(code) on delete cascade,
  user_id bigint not null references public.players(user_id) on delete cascade,
  reward_stars integer not null default 0,
  reward_cash double precision not null default 0,
  redeemed_at timestamptz not null default now(),
  primary key (code, user_id)
);

create index if not exists promo_redemptions_user_idx
  on public.promo_redemptions (user_id, redeemed_at desc);

alter table public.promo_codes enable row level security;
alter table public.promo_redemptions enable row level security;

revoke all on public.promo_codes from anon, authenticated;
revoke all on public.promo_redemptions from anon, authenticated;

grant select, insert, update, delete on public.promo_codes to service_role;
grant select, insert, update, delete on public.promo_redemptions to service_role;
