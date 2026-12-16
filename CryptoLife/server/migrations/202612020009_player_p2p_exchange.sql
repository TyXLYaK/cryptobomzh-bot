-- Player-to-Player (P2P) real exchange: orders, server-escrowed deals, deal chat,
-- fair anti-bombing trust reviews, and offline-safe settlements.

alter table public.players
  add column if not exists p2p_trust_score double precision default null,
  add column if not exists p2p_rated_deals integer not null default 0,
  add column if not exists p2p_scam_strikes integer not null default 0,
  add column if not exists p2p_deals_today integer not null default 0,
  add column if not exists p2p_deals_date text not null default '';

create table if not exists public.p2p_orders (
  id bigserial primary key,
  maker_user_id bigint not null references public.players(user_id) on delete cascade,
  side text not null check (side in ('buy', 'sell')),
  coin_id text not null,
  qty double precision not null check (qty > 0),
  rate double precision not null check (rate > 0),
  usd_total double precision not null check (usd_total > 0),
  method text not null check (char_length(method) > 0 and char_length(method) <= 48),
  locked_usd double precision not null default 0 check (locked_usd >= 0),
  locked_coin_qty double precision not null default 0 check (locked_coin_qty >= 0),
  status text not null default 'open' check (status in ('open', 'matched', 'completed', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_p2p_orders_open_board
  on public.p2p_orders (status, coin_id, side, created_at desc);

create index if not exists idx_p2p_orders_maker_status
  on public.p2p_orders (maker_user_id, status, created_at desc);

create table if not exists public.p2p_deals (
  id bigserial primary key,
  order_id bigint not null references public.p2p_orders(id) on delete cascade,
  maker_user_id bigint not null references public.players(user_id) on delete cascade,
  taker_user_id bigint not null references public.players(user_id) on delete cascade,
  buyer_user_id bigint not null references public.players(user_id) on delete cascade,
  seller_user_id bigint not null references public.players(user_id) on delete cascade,
  coin_id text not null,
  qty double precision not null check (qty > 0),
  rate double precision not null check (rate > 0),
  usd_total double precision not null check (usd_total > 0),
  fee_rate double precision not null default 0.015 check (fee_rate >= 0 and fee_rate <= 0.1),
  method text not null,
  maker_escrow_locked boolean not null default true,
  taker_escrow_locked boolean not null default false,
  payer_marked_paid_at timestamptz,
  is_scam_attempt boolean not null default false,
  scam_collateral_usd double precision not null default 0 check (scam_collateral_usd >= 0),
  status text not null default 'active' check (
    status in (
      'active',
      'paid',
      'completed',
      'disputed_scam_caught',
      'completed_scam',
      'cancelled',
      'expired'
    )
  ),
  expires_at timestamptz not null,
  settled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (maker_user_id <> taker_user_id),
  check (buyer_user_id <> seller_user_id)
);

create index if not exists idx_p2p_deals_maker_status
  on public.p2p_deals (maker_user_id, status, created_at desc);

create index if not exists idx_p2p_deals_taker_status
  on public.p2p_deals (taker_user_id, status, created_at desc);

create index if not exists idx_p2p_deals_order
  on public.p2p_deals (order_id);

create table if not exists public.p2p_deal_messages (
  id bigserial primary key,
  deal_id bigint not null references public.p2p_deals(id) on delete cascade,
  sender_user_id bigint not null references public.players(user_id) on delete cascade,
  is_system boolean not null default false,
  text text not null check (char_length(text) > 0 and char_length(text) <= 280),
  created_at timestamptz not null default now()
);

create index if not exists idx_p2p_deal_messages_deal_id
  on public.p2p_deal_messages (deal_id, id asc);

create table if not exists public.p2p_reviews (
  id bigserial primary key,
  deal_id bigint not null references public.p2p_deals(id) on delete cascade,
  reviewer_user_id bigint not null references public.players(user_id) on delete cascade,
  target_user_id bigint not null references public.players(user_id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  is_scam_flag boolean not null default false,
  weight double precision not null default 1 check (weight > 0 and weight <= 2),
  comment text not null default '' check (char_length(comment) <= 200),
  verified_outcome text not null,
  created_at timestamptz not null default now(),
  unique (deal_id, reviewer_user_id),
  check (reviewer_user_id <> target_user_id)
);

create index if not exists idx_p2p_reviews_target
  on public.p2p_reviews (target_user_id, created_at desc);

create table if not exists public.p2p_settlements (
  id bigserial primary key,
  user_id bigint not null references public.players(user_id) on delete cascade,
  deal_id bigint references public.p2p_deals(id) on delete set null,
  order_id bigint references public.p2p_orders(id) on delete set null,
  balance_delta double precision not null default 0,
  coin_id text,
  coin_delta double precision not null default 0,
  deals_count_delta integer not null default 0,
  reason text not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_p2p_settlements_unclaimed
  on public.p2p_settlements (user_id, id asc)
  where claimed_at is null;

alter table public.p2p_orders enable row level security;
alter table public.p2p_deals enable row level security;
alter table public.p2p_deal_messages enable row level security;
alter table public.p2p_reviews enable row level security;
alter table public.p2p_settlements enable row level security;

revoke all on table
  public.p2p_orders,
  public.p2p_deals,
  public.p2p_deal_messages,
  public.p2p_reviews,
  public.p2p_settlements
  from public, anon, authenticated;

grant select, insert, update, delete on table
  public.p2p_orders,
  public.p2p_deals,
  public.p2p_deal_messages,
  public.p2p_reviews,
  public.p2p_settlements
  to service_role;

grant usage, select on sequence
  public.p2p_orders_id_seq,
  public.p2p_deals_id_seq,
  public.p2p_deal_messages_id_seq,
  public.p2p_reviews_id_seq,
  public.p2p_settlements_id_seq
  to service_role;
