-- Friends system: bilateral friendships with unique pair constraint & RLS

create table if not exists public.friendships (
  id bigserial primary key,
  requester_user_id bigint not null references public.players(user_id) on delete cascade,
  addressee_user_id bigint not null references public.players(user_id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_user_id <> addressee_user_id)
);

create unique index if not exists friendships_pair_uidx
  on public.friendships (least(requester_user_id, addressee_user_id), greatest(requester_user_id, addressee_user_id));

create index if not exists friendships_requester_idx
  on public.friendships (requester_user_id, status, updated_at desc);

create index if not exists friendships_addressee_idx
  on public.friendships (addressee_user_id, status, updated_at desc);

alter table public.friendships enable row level security;

revoke all on table public.friendships from anon, authenticated;
grant all on table public.friendships to service_role;
grant usage, select on sequence public.friendships_id_seq to service_role;
