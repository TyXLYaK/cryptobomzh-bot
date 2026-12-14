-- Real-time cross-player global & clan chat

create table if not exists public.chat_messages (
  id bigserial primary key,
  channel text not null check (channel in ('global', 'clan')),
  clan_tag text not null default '',
  user_id bigint not null references public.players(user_id) on delete cascade,
  sender_name text not null,
  avatar text not null default '👤',
  role text,
  text text not null check (char_length(text) between 1 and 200),
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_channel_idx
  on public.chat_messages (channel, clan_tag, id desc);

create index if not exists chat_messages_user_recent_idx
  on public.chat_messages (user_id, created_at desc);

alter table public.chat_messages enable row level security;

revoke all on public.chat_messages
  from anon, authenticated;

grant all on public.chat_messages
  to service_role;

grant usage, select on sequence public.chat_messages_id_seq
  to service_role;
