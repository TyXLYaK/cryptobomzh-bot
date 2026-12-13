-- Crypto Grand Prix ("Пит-Уолл / Гран-При") 2-4 player Motorsport Manager mini-game
-- Includes driver MMR rating, garage racing upgrades, daily reward caps, rooms & room chat.

alter table public.players
  add column if not exists race_mmr integer not null default 1000,
  add column if not exists race_wins integer not null default 0,
  add column if not exists race_podiums integer not null default 0,
  add column if not exists race_games integer not null default 0,
  add column if not exists race_favorite_car text not null default 'car_none',
  add column if not exists race_upgrades jsonb not null default '{}'::jsonb,
  add column if not exists race_rewards_today integer not null default 0,
  add column if not exists race_reward_day text not null default '';

create table if not exists public.race_rooms (
  id              bigserial primary key,
  code            text not null unique,
  title           text not null,
  host_user_id    bigint not null references public.players(user_id) on delete cascade,
  host_nick       text not null default 'Гонщик',
  host_avatar     text not null default '🏎️',
  is_public       boolean not null default true,
  password_hash   text not null default '',
  status          text not null default 'waiting'
                  check (status in ('waiting', 'setup', 'racing', 'finished')),
  track_id        text not null default 'avenue',
  car_class       text not null default 'all',
  mode            text not null default 'ranked'
                  check (mode in ('ranked', 'practice')),
  fill_bots       boolean not null default true,
  entry_fee_usd   integer not null default 25,
  max_players     integer not null default 4 check (max_players between 2 and 4),
  participant_ids bigint[] not null default '{}'::bigint[],
  phase_ends_at   timestamptz,
  game_state      jsonb not null default '{}'::jsonb,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table if not exists public.race_messages (
  id          bigserial primary key,
  room_id     bigint not null references public.race_rooms(id) on delete cascade,
  user_id     bigint references public.players(user_id) on delete set null,
  sender_name text not null default 'Пит-Уолл',
  avatar      text not null default '🏎️',
  text        text not null,
  created_at  timestamptz not null default now()
);

create index if not exists players_race_mmr_idx
  on public.players (is_banned, race_games, race_mmr desc, race_wins desc);

create index if not exists race_rooms_public_idx
  on public.race_rooms (is_public, status, updated_at desc);

create index if not exists race_rooms_participants_idx
  on public.race_rooms using gin (participant_ids);

create index if not exists race_messages_room_idx
  on public.race_messages (room_id, id desc);

alter table public.race_rooms enable row level security;
alter table public.race_messages enable row level security;

revoke all on table public.race_rooms from public, anon, authenticated;
revoke all on table public.race_messages from public, anon, authenticated;

grant select, insert, update, delete on table public.race_rooms to service_role;
grant select, insert, update, delete on table public.race_messages to service_role;

grant usage, select on sequence public.race_rooms_id_seq to service_role;
grant usage, select on sequence public.race_messages_id_seq to service_role;
