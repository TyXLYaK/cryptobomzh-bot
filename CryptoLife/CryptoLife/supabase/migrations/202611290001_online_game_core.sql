create table if not exists public.players (
  user_id bigint primary key check (user_id > 0),
  username text,
  display_name text not null default 'CryptoBum',
  avatar text,
  lang text not null default 'ru' check (lang in ('ru', 'en')),
  balance double precision not null default 0,
  net_worth double precision not null default 0,
  season_points integer not null default 0,
  season_number integer not null default 1 check (season_number > 0),
  league_id text,
  syndicate_tag text,
  score_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists players_season_idx
  on public.players (season_number, season_points desc);

create table if not exists public.saves (
  user_id bigint primary key references public.players(user_id) on delete cascade,
  state jsonb not null,
  coins jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists players_verified_season_idx
  on public.players (season_number, season_points desc, updated_at asc)
  where score_verified = true;

create table if not exists public.market_prices (
  coin_id text primary key check (
    coin_id in (
      'BTC', 'ETH', 'SOL', 'TON', 'PEPE',
      'BNB', 'XRP', 'DOGE', 'ADA', 'AVAX',
      'LINK', 'DOT', 'TRX', 'LTC', 'NEAR',
      'APT', 'SUI', 'ARB', 'SHIB', 'WIF'
    )
  ),
  price numeric(20, 8) not null check (price > 0),
  revision bigint not null default 1,
  updated_at timestamptz not null default now()
);

create table if not exists public.game_commands (
  telegram_id bigint not null references public.players(user_id) on delete cascade,
  command_id uuid not null,
  action text not null,
  request jsonb not null,
  result jsonb,
  status text not null default 'pending' check (status in ('pending', 'applied', 'rejected')),
  created_at timestamptz not null default now(),
  primary key (telegram_id, command_id)
);

create table if not exists public.game_event_log (
  id bigint generated always as identity primary key,
  telegram_id bigint not null references public.players(user_id) on delete cascade,
  command_id uuid not null,
  action text not null,
  payload jsonb not null,
  created_at timestamptz not null default now(),
  unique (telegram_id, command_id)
);

alter table public.players enable row level security;
alter table public.saves enable row level security;
alter table public.market_prices enable row level security;
alter table public.game_commands enable row level security;
alter table public.game_event_log enable row level security;

revoke all on public.players, public.saves,
  public.market_prices, public.game_commands, public.game_event_log
  from anon, authenticated;

grant all on public.players, public.saves,
  public.market_prices, public.game_commands, public.game_event_log
  to service_role;
grant usage, select on sequence public.game_event_log_id_seq to service_role;
