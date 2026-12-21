-- Replay-protected receipts for Server-Side Verification (SSV) of rewarded ads
create table if not exists public.ad_reward_receipts (
  tx_id       text primary key,
  user_id     bigint not null references public.players(user_id) on delete cascade,
  created_at  timestamptz not null default now()
);

create index if not exists ad_reward_receipts_user_idx
  on public.ad_reward_receipts (user_id, created_at desc);

alter table public.ad_reward_receipts enable row level security;

revoke all on table public.ad_reward_receipts from anon, authenticated;
grant select, insert, delete on table public.ad_reward_receipts to service_role;
