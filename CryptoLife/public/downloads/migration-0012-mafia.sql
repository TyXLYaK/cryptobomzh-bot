-- Crypto Mafia multiplayer rooms, player seats, and isolated chat channels (public, mafia, ghost, system).

create table if not exists public.mafia_rooms (
  id bigserial primary key,
  code text not null unique check (char_length(code) >= 4 and char_length(code) <= 8),
  title text not null check (char_length(title) >= 2 and char_length(title) <= 40),
  host_user_id bigint not null references public.players(user_id) on delete cascade,
  is_public boolean not null default true,
  password_hash text not null default '',
  max_players integer not null default 8 check (max_players >= 5 and max_players <= 10),
  status text not null default 'lobby'
    check (status in ('lobby', 'role_reveal', 'night', 'day_discuss', 'day_vote', 'finished')),
  round_num integer not null default 0,
  phase_ends_at timestamptz,
  winner text not null default '' check (winner in ('', 'town', 'mafia')),
  config jsonb not null default '{"discussSec":60,"nightSec":30,"revealRoleOnDeath":true}'::jsonb,
  game_state jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.mafia_room_players (
  room_id bigint not null references public.mafia_rooms(id) on delete cascade,
  user_id bigint not null references public.players(user_id) on delete cascade,
  seat integer not null default 1 check (seat >= 1 and seat <= 10),
  nick text not null default 'CryptoBum',
  avatar text not null default '👤',
  is_ready boolean not null default false,
  alive boolean not null default true,
  role text not null default ''
    check (role in ('', 'citizen', 'scammer', 'don', 'sheriff', 'doctor', 'blocker')),
  voted_for_user_id bigint,
  last_seen_at timestamptz not null default now(),
  joined_at timestamptz not null default now(),
  primary key (room_id, user_id)
);

create table if not exists public.mafia_messages (
  id bigserial primary key,
  room_id bigint not null references public.mafia_rooms(id) on delete cascade,
  channel text not null check (channel in ('public', 'mafia', 'ghost', 'system')),
  user_id bigint references public.players(user_id) on delete set null,
  sender_name text not null default 'Система',
  avatar text not null default '🎭',
  text text not null check (char_length(text) >= 1 and char_length(text) <= 320),
  created_at timestamptz not null default now()
);

create index if not exists idx_mafia_rooms_public_updated
  on public.mafia_rooms (is_public, status, updated_at desc);

create index if not exists idx_mafia_room_players_user
  on public.mafia_room_players (user_id, room_id);

create index if not exists idx_mafia_messages_room_id
  on public.mafia_messages (room_id, id desc);

alter table public.mafia_rooms enable row level security;
alter table public.mafia_room_players enable row level security;
alter table public.mafia_messages enable row level security;

revoke all on table public.mafia_rooms from public, anon, authenticated;
revoke all on table public.mafia_room_players from public, anon, authenticated;
revoke all on table public.mafia_messages from public, anon, authenticated;

grant select, insert, update, delete on table public.mafia_rooms to service_role;
grant select, insert, update, delete on table public.mafia_room_players to service_role;
grant select, insert, update, delete on table public.mafia_messages to service_role;

grant usage, select on sequence public.mafia_rooms_id_seq to service_role;
grant usage, select on sequence public.mafia_messages_id_seq to service_role;
