-- Standalone Android APK / Web email accounts + Paddle international payments ledger

create sequence if not exists public.web_user_id_seq
  start with 9000000000001
  increment by 1;

create table if not exists public.web_accounts (
  user_id bigint primary key references public.players(user_id) on delete cascade,
  email text not null unique,
  password_hash text not null,
  created_at timestamptz not null default now(),
  last_login_at timestamptz not null default now()
);

create index if not exists web_accounts_email_idx
  on public.web_accounts (lower(email));

create or replace function public.allocate_web_user_id()
returns bigint
language sql
security definer
set search_path = public
as $$
  select nextval('public.web_user_id_seq');
$$;

alter table public.web_accounts enable row level security;

revoke all on public.web_accounts from anon, authenticated;
grant all on public.web_accounts to service_role;

revoke all on sequence public.web_user_id_seq from public, anon, authenticated;
grant usage, select on sequence public.web_user_id_seq to service_role;

revoke all on function public.allocate_web_user_id() from public, anon, authenticated;
grant execute on function public.allocate_web_user_id() to service_role;

-- Extend purchase ledger to track both Telegram Stars (XTR) and Paddle (USD)
alter table public.star_purchases
  add column if not exists provider text not null default 'telegram_stars';

alter table public.star_purchases
  add column if not exists currency text not null default 'XTR';

alter table public.star_purchases
  add column if not exists amount_cents integer;
