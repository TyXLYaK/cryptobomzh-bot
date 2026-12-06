-- Player-to-player private direct messages

create table if not exists public.direct_messages (
  id bigserial primary key,
  sender_user_id bigint not null references public.players(user_id) on delete cascade,
  recipient_user_id bigint not null references public.players(user_id) on delete cascade,
  text text not null check (char_length(text) between 1 and 300),
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint direct_messages_no_self check (sender_user_id <> recipient_user_id)
);

create index if not exists dm_pair_idx
  on public.direct_messages (
    least(sender_user_id, recipient_user_id),
    greatest(sender_user_id, recipient_user_id),
    id desc
  );

create index if not exists dm_recipient_unread_idx
  on public.direct_messages (recipient_user_id, read_at, id desc);

create index if not exists dm_sender_recent_idx
  on public.direct_messages (sender_user_id, created_at desc);

alter table public.direct_messages enable row level security;

revoke all on public.direct_messages
  from anon, authenticated;

grant all on public.direct_messages
  to service_role;

grant usage, select on sequence public.direct_messages_id_seq
  to service_role;
