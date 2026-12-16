-- Email OTP verification codes for anti-fake-email registration + Android APK push/local notification inbox

create table if not exists public.email_verification_codes (
  email text primary key,
  code_hash text not null,
  attempts integer not null default 0 check (attempts >= 0 and attempts <= 20),
  sent_count integer not null default 1 check (sent_count >= 1),
  last_sent_at timestamptz not null default now(),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists email_verification_codes_expires_idx
  on public.email_verification_codes (expires_at);

alter table public.email_verification_codes enable row level security;
revoke all on table public.email_verification_codes from anon, authenticated;
grant select, insert, update, delete on table public.email_verification_codes to service_role;

-- Fast case-insensitive login-by-nickname lookup
create index if not exists players_display_name_lower_idx
  on public.players (lower(trim(display_name)));

-- Android / mobile push device tokens (one token belongs to one active user at a time)
create table if not exists public.player_device_tokens (
  id bigserial primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  token text not null unique,
  platform text not null default 'android' check (platform in ('android', 'ios', 'web')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists player_device_tokens_user_idx
  on public.player_device_tokens (user_id, updated_at desc);

alter table public.player_device_tokens enable row level security;
revoke all on table public.player_device_tokens from anon, authenticated;
grant select, insert, update, delete on table public.player_device_tokens to service_role;
grant usage, select on sequence public.player_device_tokens_id_seq to service_role;

-- Server-queued notifications for APK / Web / non-Telegram players (P2P deals, DMs, clan events, support)
create table if not exists public.player_notifications (
  id bigserial primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  category text not null default 'general',
  title text not null,
  body text not null,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  delivered_at timestamptz
);

create index if not exists player_notifications_undelivered_idx
  on public.player_notifications (user_id, created_at desc)
  where delivered_at is null;

create index if not exists player_notifications_created_idx
  on public.player_notifications (created_at desc);

alter table public.player_notifications enable row level security;
revoke all on table public.player_notifications from anon, authenticated;
grant select, insert, update, delete on table public.player_notifications to service_role;
grant usage, select on sequence public.player_notifications_id_seq to service_role;
