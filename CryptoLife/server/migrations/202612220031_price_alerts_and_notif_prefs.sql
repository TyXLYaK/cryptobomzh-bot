-- Server-side price alerts (with closed-app FCM/TG push) & granular notification preferences

alter table public.players
  add column if not exists tg_notif_prefs jsonb not null default '{"trading":true,"social":true,"retention":true}'::jsonb;

create table if not exists public.player_price_alerts (
  id text primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  coin_id text not null,
  direction text not null check (direction in ('above', 'below')),
  target_price double precision not null check (target_price > 0),
  created_at timestamptz not null default now()
);

create index if not exists player_price_alerts_user_idx
  on public.player_price_alerts (user_id, created_at desc);

alter table public.player_price_alerts enable row level security;

drop policy if exists "price_alerts_select_own" on public.player_price_alerts;
create policy "price_alerts_select_own"
  on public.player_price_alerts for select
  using (auth.uid()::text = user_id::text);

drop policy if exists "price_alerts_write_deny" on public.player_price_alerts;
create policy "price_alerts_write_deny"
  on public.player_price_alerts for all
  using (false)
  with check (false);
