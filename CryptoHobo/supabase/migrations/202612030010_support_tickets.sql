-- Player support tickets: 4-category support inbox with email delivery & Telegram admin alerts.

create table if not exists public.support_tickets (
  id bigserial primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  username text not null default '',
  display_name text not null default 'CryptoBum',
  category text not null check (category in ('bug', 'idea', 'partner', 'report')),
  message text not null check (char_length(message) >= 10 and char_length(message) <= 1500),
  player_day integer not null default 1,
  player_balance double precision not null default 0,
  player_net_worth double precision not null default 0,
  status text not null default 'new' check (status in ('new', 'in_progress', 'resolved', 'closed')),
  admin_note text not null default '',
  email_sent boolean not null default false,
  email_target text not null default '',
  email_error text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_support_tickets_user_created
  on public.support_tickets (user_id, created_at desc);

create index if not exists idx_support_tickets_cat_status_created
  on public.support_tickets (category, status, created_at desc);

create index if not exists idx_support_tickets_status_created
  on public.support_tickets (status, created_at desc);

alter table public.support_tickets enable row level security;

revoke all on table public.support_tickets from public, anon, authenticated;
grant select, insert, update, delete on table public.support_tickets to service_role;
grant usage, select on sequence public.support_tickets_id_seq to service_role;
