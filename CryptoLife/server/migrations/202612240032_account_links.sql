-- Bidirectional account linking: attach Telegram, Google, and Email logins to one primary players.user_id

create table if not exists public.account_links (
  user_id     bigint not null references public.players(user_id) on delete cascade,
  provider    text not null check (provider in ('telegram', 'google', 'email')),
  external_id text not null,
  label       text not null default '',
  created_at  timestamptz not null default now(),
  primary key (provider, external_id),
  unique (user_id, provider)
);

create index if not exists account_links_user_idx
  on public.account_links (user_id);

alter table public.account_links enable row level security;
revoke all on public.account_links from public, anon, authenticated;
grant all on public.account_links to service_role;

-- Distinguish login deep-links (null) from authenticated account-linking deep-links
alter table public.telegram_auth_links
  add column if not exists link_to_user_id bigint references public.players(user_id) on delete cascade;

-- Short-lived server-verified OAuth link requests (works in Telegram Mini App, Android APK, and Web)
create table if not exists public.account_link_requests (
  code_hash    text primary key,
  user_id      bigint not null references public.players(user_id) on delete cascade,
  provider     text not null check (provider in ('google')),
  status       text not null default 'pending' check (status in ('pending', 'linked', 'conflict', 'consumed')),
  error_code   text not null default '',
  linked_label text not null default '',
  created_at   timestamptz not null default now(),
  expires_at   timestamptz not null
);

create index if not exists account_link_requests_user_idx
  on public.account_link_requests (user_id, expires_at desc);

alter table public.account_link_requests enable row level security;
revoke all on public.account_link_requests from public, anon, authenticated;
grant all on public.account_link_requests to service_role;
