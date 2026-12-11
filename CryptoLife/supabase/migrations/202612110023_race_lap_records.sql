-- Track Best Lap Leaderboard ("Рейтинг лучшего круга") for Ranked & Bot/Practice races
create table if not exists public.race_lap_records (
  user_id     bigint not null references public.players(user_id) on delete cascade,
  track_id    text not null,
  car_class   text not null check (car_class in ('D', 'B', 'S')),
  car_id      text not null,
  best_lap_ms integer not null check (best_lap_ms >= 3500 and best_lap_ms <= 600000),
  mode        text not null default 'practice' check (mode in ('ranked', 'practice')),
  updated_at  timestamptz not null default now(),
  primary key (user_id, track_id, car_class)
);

create index if not exists race_lap_records_board_idx
  on public.race_lap_records (track_id, car_class, best_lap_ms asc, updated_at asc);

alter table public.race_lap_records enable row level security;

revoke all on table public.race_lap_records from public, anon, authenticated;
grant select, insert, update, delete on table public.race_lap_records to service_role;
