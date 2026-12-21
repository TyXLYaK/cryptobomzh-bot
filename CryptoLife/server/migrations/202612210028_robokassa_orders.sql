-- Authoritative order tracking table for Robokassa RUB payments (maps integer InvId to user_id & sku_id)
create table if not exists public.robokassa_orders (
  inv_id      serial primary key,
  user_id     bigint not null references public.players(user_id) on delete cascade,
  sku_id      text not null,
  amount_rub  numeric(10, 2) not null check (amount_rub > 0),
  status      text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
  is_test     boolean not null default false,
  created_at  timestamptz not null default now(),
  paid_at     timestamptz
);

create index if not exists robokassa_orders_user_idx
  on public.robokassa_orders (user_id, created_at desc);

alter table public.robokassa_orders enable row level security;

revoke all on table public.robokassa_orders from anon, authenticated;
grant select, insert, update on table public.robokassa_orders to service_role;
grant usage, select on sequence public.robokassa_orders_inv_id_seq to service_role;
