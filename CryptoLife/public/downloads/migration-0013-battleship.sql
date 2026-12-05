-- Crypto Battleship ("Морской бой") 1v1 multiplayer rooms & chat
-- Pure social mini-game (zero cash bets or economy impact).
-- Strict fog-of-war board isolation enforced via Edge Function service_role.

create table if not exists public.battleship_rooms (
  id              bigserial primary key,
  code            text not null unique,
  title           text not null,
  host_user_id    bigint not null references public.players(user_id) on delete cascade,
  host_nick       text not null default 'Игрок',
  host_avatar     text not null default '⚓',
  guest_user_id   bigint references public.players(user_id) on delete set null,
  guest_nick      text not null default '',
  guest_avatar    text not null default '',
  is_public       boolean not null default true,
  password_hash   text not null default '',
  status          text not null default 'waiting'
                  check (status in ('waiting', 'placing', 'playing', 'finished')),
  turn_user_id    bigint,
  winner_user_id  bigint,
  phase_ends_at   timestamptz,
  turn_sec        integer not null default 40 check (turn_sec in (25, 40, 60)),
  host_ready      boolean not null default false,
  guest_ready     boolean not null default false,
  host_last_seen  timestamptz not null default now(),
  guest_last_seen timestamptz,
  game_state      jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (guest_user_id is null or guest_user_id <> host_user_id)
);

create table if not exists public.battleship_messages (
  id          bigserial primary key,
  room_id     bigint not null references public.battleship_rooms(id) on delete cascade,
  user_id     bigint references public.players(user_id) on delete set null,
  sender_name text not null default 'Система',
  avatar      text not null default '⚓',
  text        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists battleship_rooms_public_idx
  on public.battleship_rooms (is_public, status, updated_at desc);

create index if not exists battleship_rooms_host_idx
  on public.battleship_rooms (host_user_id, updated_at desc);

create index if not exists battleship_rooms_guest_idx
  on public.battleship_rooms (guest_user_id, updated_at desc);

create index if not exists battleship_messages_room_idx
  on public.battleship_messages (room_id, id desc);

alter table public.battleship_rooms enable row level security;
alter table public.battleship_messages enable row level security;

revoke all on table public.battleship_rooms from public, anon, authenticated;
revoke all on table public.battleship_messages from public, anon, authenticated;

grant select, insert, update, delete on table public.battleship_rooms to service_role;
grant select, insert, update, delete on table public.battleship_messages to service_role;

grant usage, select on sequence public.battleship_rooms_id_seq to service_role;
grant usage, select on sequence public.battleship_messages_id_seq to service_role;
