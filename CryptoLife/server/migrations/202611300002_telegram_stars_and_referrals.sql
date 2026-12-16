-- Telegram Stars idempotency ledger + real cross-user referral tracking

alter table public.players
  add column if not exists referral_code text;

create unique index if not exists players_referral_code_uidx
  on public.players (referral_code)
  where referral_code is not null;

create table if not exists public.star_purchases (
  charge_id text primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  sku_id text not null,
  stars_amount integer not null check (stars_amount > 0),
  created_at timestamptz not null default now()
);

create index if not exists star_purchases_user_idx
  on public.star_purchases (user_id, created_at desc);

create table if not exists public.referrals (
  invitee_user_id bigint primary key references public.players(user_id) on delete cascade,
  inviter_user_id bigint not null references public.players(user_id) on delete cascade,
  referral_code text not null,
  qualified boolean not null default false,
  qualified_at timestamptz,
  inviter_reward_claimed boolean not null default false,
  invitee_reward_claimed boolean not null default false,
  created_at timestamptz not null default now(),
  constraint referrals_no_self_ref check (invitee_user_id <> inviter_user_id)
);

create index if not exists referrals_inviter_idx
  on public.referrals (inviter_user_id, created_at desc);

alter table public.star_purchases enable row level security;
alter table public.referrals enable row level security;

revoke all on public.star_purchases, public.referrals
  from anon, authenticated;

grant all on public.star_purchases, public.referrals
  to service_role;
