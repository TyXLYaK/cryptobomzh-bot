-- One-time Telegram bot deep-link authentication tokens for Android APK & Web login

create table if not exists public.telegram_auth_links (
  code_hash text primary key,
  status text not null default 'pending' check (status in ('pending', 'approved', 'consumed')),
  tg_user_id bigint,
  tg_username text,
  tg_display_name text,
  start_param text not null default '',
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);

create index if not exists telegram_auth_links_expires_idx
  on public.telegram_auth_links (expires_at);

alter table public.telegram_auth_links enable row level security;

revoke all on public.telegram_auth_links from public, anon, authenticated;
grant all on public.telegram_auth_links to service_role;
