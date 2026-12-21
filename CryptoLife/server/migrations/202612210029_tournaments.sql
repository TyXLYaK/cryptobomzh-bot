-- Tiered Solo and Clan tournaments with anti-smurf brackets, participant caps, and authoritative rewards

create table if not exists public.tournaments (
  id               serial primary key,
  scope            text not null check (scope in ('solo', 'clan')),
  tier             text not null check (tier in ('rookie', 'mid', 'whale')),
  title_ru         text not null,
  title_en         text not null,
  max_participants integer not null check (max_participants >= 2 and max_participants <= 500),
  starts_at        timestamptz not null,
  ends_at          timestamptz not null,
  status           text not null default 'active' check (status in ('open', 'active', 'finished')),
  cycle_key        text not null unique,
  created_at       timestamptz not null default now()
);

create index if not exists tournaments_status_ends_idx
  on public.tournaments (status, ends_at desc);

create table if not exists public.tournament_entries (
  tournament_id      integer not null references public.tournaments(id) on delete cascade,
  user_id            bigint not null references public.players(user_id) on delete cascade,
  start_net_worth    double precision not null default 0 check (start_net_worth >= 0),
  current_net_worth  double precision not null default 0 check (current_net_worth >= 0),
  roi_pct            double precision not null default 0,
  final_rank         integer,
  joined_at          timestamptz not null default now(),
  reward_claimed_at  timestamptz,
  primary key (tournament_id, user_id)
);

create index if not exists tournament_entries_board_idx
  on public.tournament_entries (tournament_id, roi_pct desc, joined_at asc);

create table if not exists public.tournament_clan_entries (
  tournament_id       integer not null references public.tournaments(id) on delete cascade,
  clan_tag            text not null,
  registered_by_user  bigint references public.players(user_id) on delete set null,
  start_total_worth   double precision not null default 0 check (start_total_worth >= 0),
  start_member_count  integer not null default 1 check (start_member_count >= 1),
  current_total_worth double precision not null default 0 check (current_total_worth >= 0),
  roi_pct             double precision not null default 0,
  final_rank          integer,
  joined_at           timestamptz not null default now(),
  treasury_paid_at    timestamptz,
  primary key (tournament_id, clan_tag)
);

create index if not exists tournament_clan_entries_board_idx
  on public.tournament_clan_entries (tournament_id, roi_pct desc, joined_at asc);

create table if not exists public.tournament_clan_reward_claims (
  tournament_id integer not null references public.tournaments(id) on delete cascade,
  clan_tag      text not null,
  user_id       bigint not null references public.players(user_id) on delete cascade,
  claimed_at    timestamptz not null default now(),
  primary key (tournament_id, user_id)
);

alter table public.tournaments enable row level security;
alter table public.tournament_entries enable row level security;
alter table public.tournament_clan_entries enable row level security;
alter table public.tournament_clan_reward_claims enable row level security;

revoke all on table public.tournaments from anon, authenticated;
revoke all on table public.tournament_entries from anon, authenticated;
revoke all on table public.tournament_clan_entries from anon, authenticated;
revoke all on table public.tournament_clan_reward_claims from anon, authenticated;

grant select, insert, update on table public.tournaments to service_role;
grant select, insert, update on table public.tournament_entries to service_role;
grant select, insert, update on table public.tournament_clan_entries to service_role;
grant select, insert, update on table public.tournament_clan_reward_claims to service_role;

grant usage, select on sequence public.tournaments_id_seq to service_role;
