-- Player-founded clans directory (no pre-created artificial clans)

create table if not exists public.clans (
  id bigserial primary key,
  tag text not null unique check (char_length(tag) between 2 and 4),
  name text not null check (char_length(name) between 2 and 20),
  icon text not null default '🐺',
  motto text not null default '',
  founder_user_id bigint not null references public.players(user_id) on delete cascade,
  founder_name text not null default 'CryptoBum',
  created_at timestamptz not null default now()
);

create index if not exists clans_created_idx
  on public.clans (created_at desc);

alter table public.clans enable row level security;

revoke all on public.clans
  from anon, authenticated;

grant all on public.clans
  to service_role;

grant usage, select on sequence public.clans_id_seq
  to service_role;
