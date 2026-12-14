-- 1) Clan management (roles, custom role labels, invitations) & custom chat message frames

alter table public.clans
  add column if not exists role_labels jsonb not null default '{}'::jsonb;

alter table public.clans
  add column if not exists member_roles jsonb not null default '{}'::jsonb;

alter table public.chat_messages
  add column if not exists message_frame_id text not null default 'msg_default';

alter table public.direct_messages
  add column if not exists message_frame_id text not null default 'msg_default';

create table if not exists public.clan_invites (
  id              bigserial primary key,
  clan_tag        text not null references public.clans(tag) on delete cascade,
  inviter_user_id bigint not null references public.players(user_id) on delete cascade,
  invitee_user_id bigint not null references public.players(user_id) on delete cascade,
  status          text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at      timestamptz not null default now(),
  constraint clan_invites_no_self check (inviter_user_id <> invitee_user_id)
);

create unique index if not exists clan_invites_unique_pending_idx
  on public.clan_invites (clan_tag, invitee_user_id)
  where status = 'pending';

create index if not exists clan_invites_invitee_idx
  on public.clan_invites (invitee_user_id, status, id desc);

alter table public.clan_invites enable row level security;

revoke all on table public.clan_invites from anon, authenticated;
grant all on table public.clan_invites to service_role;
grant usage, select on sequence public.clan_invites_id_seq to service_role;

-- 2) Anti-cheat hardening: server-verified flags, strike tracking, ban enforcement, and verified leaderboard index

alter table public.players
  add column if not exists cheat_strikes integer not null default 0,
  add column if not exists cheat_reason text,
  add column if not exists is_banned boolean not null default false,
  add column if not exists last_verified_at timestamptz;

create index if not exists players_verified_season_idx
  on public.players (season_number, is_banned, score_verified, season_points desc);

update public.players
set score_verified = true
where is_banned = false
  and cheat_strikes = 0
  and net_worth <= 500000
  and score_verified = false;
