import type { PGlite } from '@electric-sql/pglite';
import { Pool } from 'pg';
import { resolve } from 'node:path';

export interface DbQueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount?: number | null;
}

export interface DbAdapter {
  query<T = Record<string, any>>(text: string, params?: unknown[]): Promise<DbQueryResult<T>>;
  exec(sql: string): Promise<void>;
}

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
export const IS_EXTERNAL_POSTGRES = Boolean(DATABASE_URL);

let pgPool: Pool | null = null;
let pglitePromise: Promise<PGlite> | null = null;

let pgliteTxChain: Promise<void> = Promise.resolve();

if (DATABASE_URL) {
  pgPool = new Pool({
    connectionString: DATABASE_URL,
    max: Math.max(4, Math.min(50, Number(process.env.PG_POOL_MAX) || 20)),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    statement_timeout: 15_000,
    idle_in_transaction_session_timeout: 15_000,
    query_timeout: 15_000,
  });
  pgPool.on('error', (err) => {
    console.error('[db] unexpected pool error', err);
  });
}

async function getPgliteClient(): Promise<PGlite> {
  if (!pglitePromise) {
    pglitePromise = import('@electric-sql/pglite').then(({ PGlite: PGliteCtor }) => {
      const DATA_DIR = process.env.PGLITE_DIR || resolve(import.meta.dir, '.data');
      return new PGliteCtor(DATA_DIR);
    });
  }
  return pglitePromise;
}

export const db: DbAdapter = {
  async query<T = Record<string, any>>(
    text: string,
    params?: unknown[]
  ): Promise<DbQueryResult<T>> {
    if (pgPool) {
      const res = await pgPool.query(text, params as any[] | undefined);
      return { rows: res.rows as T[], rowCount: res.rowCount };
    }
    const client = await getPgliteClient();
    const res = await client.query<T>(text, params);
    return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
  },
  async exec(sql: string): Promise<void> {
    if (pgPool) {
      await pgPool.query(sql);
      return;
    }
    const client = await getPgliteClient();
    await client.exec(sql);
  },
};

export async function withTransaction<T>(fn: (tx: DbAdapter) => Promise<T>): Promise<T> {
  if (pgPool) {
    const client = await pgPool.connect();
    const tx: DbAdapter = {
      async query<R = Record<string, any>>(
        text: string,
        params?: unknown[]
      ): Promise<DbQueryResult<R>> {
        const res = await client.query(text, params as any[] | undefined);
        return { rows: res.rows as R[], rowCount: res.rowCount };
      },
      async exec(sql: string): Promise<void> {
        await client.query(sql);
      },
    };
    try {
      await client.query('begin');
      const out = await fn(tx);
      await client.query('commit');
      return out;
    } catch (err) {
      await client.query('rollback').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }

  let releaseMutex!: () => void;
  const prevLock = pgliteTxChain;
  pgliteTxChain = new Promise<void>((resolveLock) => {
    releaseMutex = resolveLock;
  });
  await prevLock;

  const client = await getPgliteClient();
  const tx: DbAdapter = {
    async query<R = Record<string, any>>(
      text: string,
      params?: unknown[]
    ): Promise<DbQueryResult<R>> {
      const res = await client.query<R>(text, params);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    },
    async exec(sql: string): Promise<void> {
      await client.exec(sql);
    },
  };
  try {
    await client.query('begin');
    const out = await fn(tx);
    await client.query('commit');
    return out;
  } catch (err) {
    await client.query('rollback').catch(() => {});
    throw err;
  } finally {
    releaseMutex();
  }
}

export async function healthCheckDb(timeoutMs = 2500): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    const ok = await Promise.race<boolean>([
      db.query('select 1 as ok').then(() => true),
      new Promise<boolean>((resolveCheck) => {
        timer = setTimeout(() => resolveCheck(false), timeoutMs);
      }),
    ]);
    return ok;
  } catch {
    return false;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

export async function closeDb(): Promise<void> {
  if (pgPool) {
    const pool = pgPool;
    pgPool = null;
    await pool.end().catch(() => {});
  }
  if (pglitePromise) {
    const p = pglitePromise;
    pglitePromise = null;
    try {
      const client = await p;
      await client.close();
    } catch {
      // ignore close errors
    }
  }
}

// identity + агрегаты для лидерборда
const SCHEMA_PLAYERS = `
  create table if not exists players (
    user_id        bigint primary key,
    username       text,
    display_name   text not null default 'CryptoBum',
    avatar         text,
    lang           text not null default 'ru',
    balance        double precision not null default 0,
    net_worth      double precision not null default 0,
    season_points  integer not null default 0,
    season_number  integer not null default 1,
    league_id      text,
    syndicate_tag  text,
    score_verified boolean not null default false,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now()
  );
`;

// полный снимок состояния игрока (для реального серверного сохранения)
const SCHEMA_SAVES = `
  create table if not exists saves (
    user_id    bigint primary key references players(user_id) on delete cascade,
    state      jsonb not null,
    coins      jsonb,
    updated_at timestamptz not null default now()
  );
`;

const SCHEMA_STAR_PURCHASES = `
  create table if not exists star_purchases (
    charge_id     text primary key,
    user_id       bigint not null references players(user_id) on delete cascade,
    sku_id        text not null,
    stars_amount  integer not null,
    created_at    timestamptz not null default now()
  );
`;

const SCHEMA_REFERRALS = `
  create table if not exists referrals (
    invitee_user_id        bigint primary key references players(user_id) on delete cascade,
    inviter_user_id        bigint not null references players(user_id) on delete cascade,
    referral_code          text not null,
    qualified              boolean not null default false,
    qualified_at           timestamptz,
    inviter_reward_claimed boolean not null default false,
    invitee_reward_claimed boolean not null default false,
    created_at             timestamptz not null default now(),
    constraint referrals_no_self_ref check (invitee_user_id <> inviter_user_id)
  );
`;

const SCHEMA_CHAT_MESSAGES = `
  create table if not exists chat_messages (
    id          serial primary key,
    channel     text not null check (channel in ('global', 'clan')),
    clan_tag    text not null default '',
    user_id     bigint not null references players(user_id) on delete cascade,
    sender_name text not null,
    avatar      text not null default '👤',
    role        text,
    text        text not null,
    created_at  timestamptz not null default now()
  );
`;

const SCHEMA_CLANS = `
  create table if not exists clans (
    id              serial primary key,
    tag             text not null unique,
    name            text not null,
    icon            text not null default '🐺',
    motto           text not null default '',
    founder_user_id bigint not null references players(user_id) on delete cascade,
    founder_name    text not null default 'CryptoBum',
    created_at      timestamptz not null default now()
  );
`;

const SCHEMA_DIRECT_MESSAGES = `
  create table if not exists direct_messages (
    id                serial primary key,
    sender_user_id    bigint not null references players(user_id) on delete cascade,
    recipient_user_id bigint not null references players(user_id) on delete cascade,
    text              text not null,
    read_at           timestamptz,
    created_at        timestamptz not null default now(),
    constraint direct_messages_no_self check (sender_user_id <> recipient_user_id)
  );
`;

const SCHEMA_FRIENDSHIPS = `
  create table if not exists friendships (
    id                bigserial primary key,
    requester_user_id bigint not null references players(user_id) on delete cascade,
    addressee_user_id bigint not null references players(user_id) on delete cascade,
    status            text not null default 'pending' check (status in ('pending', 'accepted')),
    created_at        timestamptz not null default now(),
    updated_at        timestamptz not null default now(),
    constraint friendships_no_self check (requester_user_id <> addressee_user_id)
  );
  create unique index if not exists friendships_pair_uidx
    on friendships (least(requester_user_id, addressee_user_id), greatest(requester_user_id, addressee_user_id));
  create index if not exists friendships_requester_idx
    on friendships (requester_user_id, status, updated_at desc);
  create index if not exists friendships_addressee_idx
    on friendships (addressee_user_id, status, updated_at desc);
`;

const SCHEMA_CLAN_INVITES = `
  create table if not exists clan_invites (
    id              serial primary key,
    clan_tag        text not null references clans(tag) on delete cascade,
    inviter_user_id bigint not null references players(user_id) on delete cascade,
    invitee_user_id bigint not null references players(user_id) on delete cascade,
    status          text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
    created_at      timestamptz not null default now(),
    constraint clan_invites_no_self check (inviter_user_id <> invitee_user_id)
  );
`;

const SCHEMA_SUPPORT_TICKETS = `
  create table if not exists support_tickets (
    id               serial primary key,
    user_id          bigint not null references players(user_id) on delete cascade,
    username         text not null default '',
    display_name     text not null default 'CryptoBum',
    category         text not null check (category in ('bug', 'idea', 'partner', 'report')),
    message          text not null check (char_length(message) >= 10 and char_length(message) <= 1500),
    player_day       integer not null default 1,
    player_balance   double precision not null default 0,
    player_net_worth double precision not null default 0,
    status           text not null default 'new' check (status in ('new', 'in_progress', 'resolved', 'closed')),
    admin_note       text not null default '',
    email_sent       boolean not null default false,
    email_target     text not null default '',
    email_error      text not null default '',
    created_at       timestamptz not null default now(),
    updated_at       timestamptz not null default now()
  );
`;

const SCHEMA_P2P_ORDERS = `
  create table if not exists p2p_orders (
    id              bigserial primary key,
    maker_user_id   bigint not null references players(user_id) on delete cascade,
    side            text not null check (side in ('buy', 'sell')),
    coin_id         text not null,
    qty             double precision not null check (qty > 0),
    rate            double precision not null check (rate > 0),
    usd_total       double precision not null check (usd_total > 0),
    method          text not null check (char_length(method) > 0 and char_length(method) <= 48),
    locked_usd      double precision not null default 0 check (locked_usd >= 0),
    locked_coin_qty double precision not null default 0 check (locked_coin_qty >= 0),
    status          text not null default 'open' check (status in ('open', 'matched', 'completed', 'cancelled')),
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now()
  );
`;

const SCHEMA_P2P_DEALS = `
  create table if not exists p2p_deals (
    id                    bigserial primary key,
    order_id              bigint not null references p2p_orders(id) on delete cascade,
    maker_user_id         bigint not null references players(user_id) on delete cascade,
    taker_user_id         bigint not null references players(user_id) on delete cascade,
    buyer_user_id         bigint not null references players(user_id) on delete cascade,
    seller_user_id        bigint not null references players(user_id) on delete cascade,
    coin_id               text not null,
    qty                   double precision not null check (qty > 0),
    rate                  double precision not null check (rate > 0),
    usd_total             double precision not null check (usd_total > 0),
    fee_rate              double precision not null default 0.015 check (fee_rate >= 0 and fee_rate <= 0.1),
    method                text not null,
    maker_escrow_locked   boolean not null default true,
    taker_escrow_locked   boolean not null default false,
    payer_marked_paid_at  timestamptz,
    is_scam_attempt       boolean not null default false,
    scam_collateral_usd   double precision not null default 0 check (scam_collateral_usd >= 0),
    status                text not null default 'active' check (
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
    expires_at            timestamptz not null,
    settled_at            timestamptz,
    created_at            timestamptz not null default now(),
    updated_at            timestamptz not null default now(),
    check (maker_user_id <> taker_user_id),
    check (buyer_user_id <> seller_user_id)
  );
`;

const SCHEMA_P2P_DEAL_MESSAGES = `
  create table if not exists p2p_deal_messages (
    id             bigserial primary key,
    deal_id        bigint not null references p2p_deals(id) on delete cascade,
    sender_user_id bigint not null references players(user_id) on delete cascade,
    is_system      boolean not null default false,
    text           text not null check (char_length(text) > 0 and char_length(text) <= 280),
    created_at     timestamptz not null default now()
  );
`;

const SCHEMA_P2P_REVIEWS = `
  create table if not exists p2p_reviews (
    id               bigserial primary key,
    deal_id          bigint not null references p2p_deals(id) on delete cascade,
    reviewer_user_id bigint not null references players(user_id) on delete cascade,
    target_user_id   bigint not null references players(user_id) on delete cascade,
    rating           integer not null check (rating between 1 and 5),
    is_scam_flag     boolean not null default false,
    weight           double precision not null default 1 check (weight > 0 and weight <= 2),
    comment          text not null default '' check (char_length(comment) <= 200),
    verified_outcome text not null,
    created_at       timestamptz not null default now(),
    unique (deal_id, reviewer_user_id),
    check (reviewer_user_id <> target_user_id)
  );
`;

const SCHEMA_P2P_SETTLEMENTS = `
  create table if not exists p2p_settlements (
    id                bigserial primary key,
    user_id           bigint not null references players(user_id) on delete cascade,
    deal_id           bigint references p2p_deals(id) on delete set null,
    order_id          bigint references p2p_orders(id) on delete set null,
    balance_delta     double precision not null default 0,
    coin_id           text,
    coin_delta        double precision not null default 0,
    deals_count_delta integer not null default 0,
    reason            text not null,
    claimed_at        timestamptz,
    created_at        timestamptz not null default now()
  );
`;

const SCHEMA_MAFIA_ROOMS = `
  create table if not exists mafia_rooms (
    id            serial primary key,
    code          text not null unique,
    title         text not null,
    host_user_id  bigint not null references players(user_id) on delete cascade,
    is_public     boolean not null default true,
    password_hash text not null default '',
    max_players   integer not null default 8 check (max_players >= 5 and max_players <= 10),
    status        text not null default 'lobby' check (status in ('lobby', 'role_reveal', 'night', 'day_discuss', 'day_vote', 'finished')),
    round_num     integer not null default 0,
    phase_ends_at timestamptz,
    winner        text not null default '' check (winner in ('', 'town', 'mafia')),
    config        jsonb not null default '{"discussSec":60,"nightSec":30,"revealRoleOnDeath":true}'::jsonb,
    game_state    jsonb not null default '{}'::jsonb,
    created_at    timestamptz not null default now(),
    updated_at    timestamptz not null default now()
  );
`;

const SCHEMA_MAFIA_ROOM_PLAYERS = `
  create table if not exists mafia_room_players (
    room_id           integer not null references mafia_rooms(id) on delete cascade,
    user_id           bigint not null references players(user_id) on delete cascade,
    seat              integer not null default 1,
    nick              text not null default 'CryptoBum',
    avatar            text not null default '👤',
    is_ready          boolean not null default false,
    alive             boolean not null default true,
    role              text not null default '',
    voted_for_user_id bigint,
    last_seen_at      timestamptz not null default now(),
    joined_at         timestamptz not null default now(),
    primary key (room_id, user_id)
  );
`;

const SCHEMA_MAFIA_MESSAGES = `
  create table if not exists mafia_messages (
    id          serial primary key,
    room_id     integer not null references mafia_rooms(id) on delete cascade,
    channel     text not null check (channel in ('public', 'mafia', 'ghost', 'system')),
    user_id     bigint references players(user_id) on delete set null,
    sender_name text not null default 'Система',
    avatar      text not null default '🎭',
    text        text not null,
    created_at  timestamptz not null default now()
  );
`;

const SCHEMA_BATTLESHIP_ROOMS = `
  create table if not exists battleship_rooms (
    id              serial primary key,
    code            text not null unique,
    title           text not null,
    host_user_id    bigint not null references players(user_id) on delete cascade,
    host_nick       text not null default 'Игрок',
    host_avatar     text not null default '⚓',
    guest_user_id   bigint references players(user_id) on delete set null,
    guest_nick      text not null default '',
    guest_avatar    text not null default '',
    is_public       boolean not null default true,
    password_hash   text not null default '',
    status          text not null default 'waiting'
                    check (status in ('waiting', 'placing', 'playing', 'finished')),
    turn_user_id    bigint,
    winner_user_id  bigint,
    phase_ends_at   timestamptz,
    turn_sec        integer not null default 40 check (turn_sec in (25, 40, 60)),
    host_ready      boolean not null default false,
    guest_ready     boolean not null default false,
    host_last_seen  timestamptz not null default now(),
    guest_last_seen timestamptz,
    game_state      jsonb not null default '{}'::jsonb,
    created_at      timestamptz not null default now(),
    updated_at      timestamptz not null default now(),
    check (guest_user_id is null or guest_user_id <> host_user_id)
  );
`;

const SCHEMA_BATTLESHIP_MESSAGES = `
  create table if not exists battleship_messages (
    id          serial primary key,
    room_id     integer not null references battleship_rooms(id) on delete cascade,
    user_id     bigint references players(user_id) on delete set null,
    sender_name text not null default 'Система',
    avatar      text not null default '⚓',
    text        text not null,
    created_at  timestamptz not null default now()
  );
`;

const SCHEMA_WEB_ACCOUNTS = `
  create sequence if not exists web_user_id_seq start with 9000000000001 increment by 1;
  create table if not exists web_accounts (
    user_id       bigint primary key references players(user_id) on delete cascade,
    email         text not null unique,
    password_hash text not null,
    created_at    timestamptz not null default now(),
    last_login_at timestamptz not null default now()
  );
  create index if not exists web_accounts_email_idx
    on web_accounts (lower(email));
`;

const SCHEMA_TELEGRAM_AUTH_LINKS = `
  create table if not exists telegram_auth_links (
    code_hash       text primary key,
    status          text not null default 'pending' check (status in ('pending', 'approved', 'consumed')),
    tg_user_id      bigint,
    tg_username     text,
    tg_display_name text,
    start_param     text not null default '',
    created_at      timestamptz not null default now(),
    expires_at      timestamptz not null
  );
`;

const SCHEMA_INDEX = `
  create index if not exists players_season_idx
    on players (season_number, season_points desc);
  create index if not exists players_verified_season_idx
    on players (season_number, is_banned, score_verified, season_points desc);
  create unique index if not exists players_referral_code_uidx
    on players (referral_code)
    where referral_code is not null;
  create index if not exists referrals_inviter_idx
    on referrals (inviter_user_id, created_at desc);
  create index if not exists star_purchases_user_idx
    on star_purchases (user_id, created_at desc);
  create index if not exists chat_messages_channel_idx
    on chat_messages (channel, clan_tag, id desc);
  create index if not exists clans_created_idx
    on clans (created_at desc);
  create index if not exists dm_pair_idx
    on direct_messages (least(sender_user_id, recipient_user_id), greatest(sender_user_id, recipient_user_id), id desc);
  create index if not exists dm_recipient_unread_idx
    on direct_messages (recipient_user_id, read_at, id desc);
  create unique index if not exists clan_invites_unique_pending_idx
    on clan_invites (clan_tag, invitee_user_id)
    where status = 'pending';
  create index if not exists clan_invites_invitee_idx
    on clan_invites (invitee_user_id, status, id desc);
  create index if not exists support_tickets_user_idx
    on support_tickets (user_id, created_at desc);
  create index if not exists support_tickets_cat_status_idx
    on support_tickets (category, status, created_at desc);
  create index if not exists idx_p2p_orders_open_board
    on p2p_orders (status, coin_id, side, created_at desc);
  create index if not exists idx_p2p_orders_maker_status
    on p2p_orders (maker_user_id, status, created_at desc);
  create index if not exists idx_p2p_deals_maker_status
    on p2p_deals (maker_user_id, status, created_at desc);
  create index if not exists idx_p2p_deals_taker_status
    on p2p_deals (taker_user_id, status, created_at desc);
  create index if not exists idx_p2p_deals_order
    on p2p_deals (order_id);
  create index if not exists idx_p2p_deal_messages_deal_id
    on p2p_deal_messages (deal_id, id asc);
  create index if not exists idx_p2p_reviews_target
    on p2p_reviews (target_user_id, created_at desc);
  create index if not exists idx_p2p_settlements_unclaimed
    on p2p_settlements (user_id, id asc)
    where claimed_at is null;
  create index if not exists mafia_rooms_public_idx
    on mafia_rooms (is_public, status, updated_at desc);
  create index if not exists mafia_room_players_user_idx
    on mafia_room_players (user_id, room_id);
  create index if not exists mafia_messages_room_idx
    on mafia_messages (room_id, id desc);
  create index if not exists battleship_rooms_public_idx
    on battleship_rooms (is_public, status, updated_at desc);
  create index if not exists battleship_rooms_host_idx
    on battleship_rooms (host_user_id, updated_at desc);
  create index if not exists battleship_rooms_guest_idx
    on battleship_rooms (guest_user_id, updated_at desc);
  create index if not exists battleship_messages_room_idx
    on battleship_messages (room_id, id desc);
  create index if not exists telegram_auth_links_expires_idx
    on telegram_auth_links (expires_at);
`;

export async function initSchema(): Promise<void> {
  await db.exec(SCHEMA_PLAYERS);
  await db.exec(`alter table players add column if not exists score_verified boolean not null default false;`);
  await db.exec(`alter table players add column if not exists cheat_strikes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists cheat_reason text;`);
  await db.exec(`alter table players add column if not exists is_banned boolean not null default false;`);
  await db.exec(`alter table players add column if not exists last_verified_at timestamptz;`);
  await db.exec(`alter table players add column if not exists referral_code text;`);
  await db.exec(`alter table players add column if not exists traffic_source text not null default '';`);
  await db.exec(`alter table players add column if not exists first_trades_count integer not null default 0;`);
  await db.exec(`alter table players add column if not exists tg_notifications_enabled boolean not null default true;`);
  await db.exec(`alter table players add column if not exists tg_notif_prefs jsonb not null default '{"trading":true,"social":true,"retention":true}'::jsonb;`);
  await db.exec(`
    create table if not exists player_price_alerts (
      id text primary key,
      user_id bigint not null references players(user_id) on delete cascade,
      coin_id text not null,
      direction text not null check (direction in ('above', 'below')),
      target_price double precision not null check (target_price > 0),
      created_at timestamptz not null default now()
    );
    create index if not exists player_price_alerts_user_idx
      on player_price_alerts (user_id, created_at desc);
  `);
  await db.exec(`alter table players add column if not exists mafia_wins integer not null default 0;`);
  await db.exec(`alter table players add column if not exists mafia_games integer not null default 0;`);
  await db.exec(`alter table players add column if not exists battleship_wins integer not null default 0;`);
  await db.exec(`alter table players add column if not exists battleship_games integer not null default 0;`);
  await db.exec(`alter table players add column if not exists nickname_changes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists nickname_changed_at timestamptz;`);
  await db.exec(`alter table players add column if not exists p2p_trust_score double precision default null;`);
  await db.exec(`alter table players add column if not exists p2p_rated_deals integer not null default 0;`);
  await db.exec(`alter table players add column if not exists p2p_scam_strikes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists p2p_deals_today integer not null default 0;`);
  await db.exec(`alter table players add column if not exists p2p_deals_date text not null default '';`);
  await db.exec(`alter table players add column if not exists p2p_completion_pct double precision default null;`);
  await db.exec(`alter table players add column if not exists p2p_avg_response_sec integer default null;`);
  await db.exec(`alter table players add column if not exists p2p_speed_pct double precision default null;`);
  await db.exec(`alter table players add column if not exists p2p_trust_season integer not null default 0;`);
  await db.exec(`alter table players add column if not exists p2p_prev_season_rating double precision default null;`);
  await db.exec(`alter table players add column if not exists p2p_auto_sleep_min integer not null default 120;`);
  await db.exec(`alter table players add column if not exists p2p_manual_offline boolean not null default false;`);
  await db.exec(`alter table players add column if not exists p2p_likes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists p2p_dislikes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists clan_joined_at timestamptz;`);
  await db.exec(`alter table players add column if not exists migrated_from_region text;`);
  await db.exec(`alter table players add column if not exists exported_to_region text;`);
  await db.exec(`alter table players add column if not exists migrated_at timestamptz;`);
  await db.exec(`alter table players add column if not exists name_style_id text not null default 'name_default';`);
  await db.exec(SCHEMA_WEB_ACCOUNTS);
  await db.exec(SCHEMA_TELEGRAM_AUTH_LINKS);
  await db.exec(SCHEMA_SAVES);
  await db.exec(SCHEMA_REFERRALS);
  await db.exec(SCHEMA_STAR_PURCHASES);
  await db.exec(`alter table star_purchases add column if not exists provider text not null default 'telegram_stars';`);
  await db.exec(`alter table star_purchases add column if not exists currency text not null default 'XTR';`);
  await db.exec(`alter table star_purchases add column if not exists amount_cents integer;`);
  await db.exec(SCHEMA_CHAT_MESSAGES);
  await db.exec(`alter table chat_messages add column if not exists message_frame_id text not null default 'msg_default';`);
  await db.exec(`alter table chat_messages add column if not exists name_style_id text not null default 'name_default';`);
  await db.exec(SCHEMA_CLANS);
  await db.exec(`alter table clans add column if not exists role_labels jsonb not null default '{}'::jsonb;`);
  await db.exec(`alter table clans add column if not exists member_roles jsonb not null default '{}'::jsonb;`);
  await db.exec(`alter table clans add column if not exists clan_xp integer not null default 100;`);
  await db.exec(`alter table clans add column if not exists treasury_usd double precision not null default 50;`);
  await db.exec(`alter table clans add column if not exists weekly_contracts jsonb not null default '{}'::jsonb;`);
  await db.exec(`
    create table if not exists clan_contract_claims (
      id bigserial primary key,
      clan_tag text not null,
      user_id bigint not null references players(user_id) on delete cascade,
      week_key text not null,
      contract_id text not null,
      claimed_at timestamptz not null default now(),
      unique (user_id, week_key, contract_id)
    );
    create index if not exists clan_contract_claims_clan_week_idx
      on clan_contract_claims (clan_tag, week_key);
  `);
  await db.exec(`
    update players
    set clan_joined_at = coalesce(clan_joined_at, created_at, now())
    where syndicate_tag is not null and btrim(syndicate_tag) <> '' and clan_joined_at is null;
  `);
  await db.exec(`
    update clans c
    set clan_xp = greatest(
          coalesce(c.clan_xp, 100),
          coalesce((
            select max(greatest(0, coalesce((s.state->>'clanXp')::int, 0)))
            from players p
            left join saves s on s.user_id = p.user_id
            where upper(btrim(coalesce(p.syndicate_tag, ''))) = upper(c.tag) and p.is_banned = false
          ), 100)
        ),
        treasury_usd = greatest(
          coalesce(c.treasury_usd, 50),
          coalesce((
            select max(greatest(0, coalesce((s.state->>'clanTreasury')::double precision, 0)))
            from players p
            left join saves s on s.user_id = p.user_id
            where upper(btrim(coalesce(p.syndicate_tag, ''))) = upper(c.tag) and p.is_banned = false
          ), 50)
        );
  `);
  await db.exec(SCHEMA_DIRECT_MESSAGES);
  await db.exec(`alter table direct_messages add column if not exists message_frame_id text not null default 'msg_default';`);
  await db.exec(SCHEMA_FRIENDSHIPS);
  await db.exec(SCHEMA_CLAN_INVITES);
  await db.exec(SCHEMA_SUPPORT_TICKETS);
  await db.exec(SCHEMA_P2P_ORDERS);
  await db.exec(SCHEMA_P2P_DEALS);
  await db.exec(`alter table p2p_deals add column if not exists expired_fault text not null default '';`);
  await db.exec(SCHEMA_P2P_DEAL_MESSAGES);
  await db.exec(SCHEMA_P2P_REVIEWS);
  await db.exec(SCHEMA_P2P_SETTLEMENTS);
  await db.exec(SCHEMA_MAFIA_ROOMS);
  await db.exec(SCHEMA_MAFIA_ROOM_PLAYERS);
  await db.exec(SCHEMA_MAFIA_MESSAGES);
  await db.exec(SCHEMA_BATTLESHIP_ROOMS);
  await db.exec(SCHEMA_BATTLESHIP_MESSAGES);
  await db.exec(`
    create table if not exists email_verification_codes (
      email text primary key,
      code_hash text not null,
      attempts integer not null default 0 check (attempts >= 0 and attempts <= 20),
      sent_count integer not null default 1 check (sent_count >= 1),
      last_sent_at timestamptz not null default now(),
      expires_at timestamptz not null,
      created_at timestamptz not null default now()
    );
    create index if not exists email_verification_codes_expires_idx
      on email_verification_codes (expires_at);
    create index if not exists players_display_name_lower_idx
      on players (lower(trim(display_name)));
    create table if not exists player_device_tokens (
      id bigserial primary key,
      user_id bigint not null references players(user_id) on delete cascade,
      token text not null unique,
      platform text not null default 'android' check (platform in ('android', 'ios', 'web')),
      created_at timestamptz not null default now(),
      updated_at timestamptz not null default now()
    );
    create index if not exists player_device_tokens_user_idx
      on player_device_tokens (user_id, updated_at desc);
    create table if not exists player_notifications (
      id bigserial primary key,
      user_id bigint not null references players(user_id) on delete cascade,
      category text not null default 'general',
      title text not null,
      body text not null,
      payload jsonb not null default '{}'::jsonb,
      created_at timestamptz not null default now(),
      delivered_at timestamptz
    );
    create index if not exists player_notifications_undelivered_idx
      on player_notifications (user_id, created_at desc)
      where delivered_at is null;
    create index if not exists player_notifications_created_idx
      on player_notifications (created_at desc);
    alter table players
      add column if not exists stars_balance integer not null default 0 check (stars_balance >= 0),
      add column if not exists daily_ads_date text not null default '',
      add column if not exists daily_ads_count integer not null default 0 check (daily_ads_count >= 0),
      add column if not exists last_ad_reward_at timestamptz;
    create table if not exists promo_codes (
      code text primary key,
      reward_stars integer not null default 0 check (reward_stars >= 0 and reward_stars <= 5000),
      reward_cash double precision not null default 0 check (reward_cash >= 0 and reward_cash <= 100000),
      max_uses integer not null default 100 check (max_uses >= 1 and max_uses <= 1000000),
      used_count integer not null default 0 check (used_count >= 0),
      active boolean not null default true,
      note text not null default '',
      expires_at timestamptz,
      created_at timestamptz not null default now()
    );
    create index if not exists promo_codes_active_idx
      on promo_codes (active, created_at desc);
    create table if not exists promo_redemptions (
      code text not null references promo_codes(code) on delete cascade,
      user_id bigint not null references players(user_id) on delete cascade,
      reward_stars integer not null default 0,
      reward_cash double precision not null default 0,
      redeemed_at timestamptz not null default now(),
      primary key (code, user_id)
    );
    create index if not exists promo_redemptions_user_idx
      on promo_redemptions (user_id, redeemed_at desc);
    alter table players
      add column if not exists race_mmr integer not null default 1000,
      add column if not exists race_wins integer not null default 0,
      add column if not exists race_podiums integer not null default 0,
      add column if not exists race_games integer not null default 0,
      add column if not exists race_favorite_car text not null default 'car_none',
      add column if not exists race_upgrades jsonb not null default '{}'::jsonb,
      add column if not exists race_rewards_today integer not null default 0,
      add column if not exists race_reward_day text not null default '';
    create table if not exists race_rooms (
      id              serial primary key,
      code            text not null unique,
      title           text not null,
      host_user_id    bigint not null references players(user_id) on delete cascade,
      host_nick       text not null default 'Гонщик',
      host_avatar     text not null default '🏎️',
      is_public       boolean not null default true,
      password_hash   text not null default '',
      status          text not null default 'waiting'
                      check (status in ('waiting', 'setup', 'racing', 'finished')),
      track_id        text not null default 'avenue',
      car_class       text not null default 'all',
      mode            text not null default 'ranked'
                      check (mode in ('ranked', 'practice')),
      fill_bots       boolean not null default true,
      entry_fee_usd   integer not null default 25,
      max_players     integer not null default 4 check (max_players between 2 and 4),
      participant_ids bigint[] not null default '{}'::bigint[],
      phase_ends_at   timestamptz,
      game_state      jsonb not null default '{}'::jsonb,
      created_at      timestamptz not null default now(),
      updated_at      timestamptz not null default now()
    );
    create table if not exists race_messages (
      id          serial primary key,
      room_id     integer not null references race_rooms(id) on delete cascade,
      user_id     bigint references players(user_id) on delete set null,
      sender_name text not null default 'Пит-Уолл',
      avatar      text not null default '🏎️',
      text        text not null,
      created_at  timestamptz not null default now()
    );
    create table if not exists race_lap_records (
      user_id     bigint not null references players(user_id) on delete cascade,
      track_id    text not null,
      car_class   text not null check (car_class in ('D', 'B', 'S')),
      car_id      text not null,
      best_lap_ms integer not null check (best_lap_ms >= 3500 and best_lap_ms <= 600000),
      mode        text not null default 'practice' check (mode in ('ranked', 'practice')),
      updated_at  timestamptz not null default now(),
      primary key (user_id, track_id, car_class)
    );
    create index if not exists players_race_mmr_idx
      on players (is_banned, race_games, race_mmr desc, race_wins desc);
    create index if not exists race_rooms_public_idx
      on race_rooms (is_public, status, updated_at desc);
    create index if not exists race_messages_room_idx
      on race_messages (room_id, id desc);
    create index if not exists race_lap_records_board_idx
      on race_lap_records (track_id, car_class, best_lap_ms asc, updated_at asc);
    create table if not exists ad_reward_receipts (
      tx_id       text primary key,
      user_id     bigint not null references players(user_id) on delete cascade,
      created_at  timestamptz not null default now()
    );
    create index if not exists ad_reward_receipts_user_idx
      on ad_reward_receipts (user_id, created_at desc);
    create table if not exists robokassa_orders (
      inv_id      serial primary key,
      user_id     bigint not null references players(user_id) on delete cascade,
      sku_id      text not null,
      amount_rub  numeric(10, 2) not null check (amount_rub > 0),
      status      text not null default 'pending' check (status in ('pending', 'paid', 'failed')),
      is_test     boolean not null default false,
      created_at  timestamptz not null default now(),
      paid_at     timestamptz
    );
    create index if not exists robokassa_orders_user_idx
      on robokassa_orders (user_id, created_at desc);
    create table if not exists tournaments (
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
      on tournaments (status, ends_at desc);
    create table if not exists tournament_entries (
      tournament_id      integer not null references tournaments(id) on delete cascade,
      user_id            bigint not null references players(user_id) on delete cascade,
      start_net_worth    double precision not null default 0 check (start_net_worth >= 0),
      current_net_worth  double precision not null default 0 check (current_net_worth >= 0),
      roi_pct            double precision not null default 0,
      final_rank         integer,
      joined_at          timestamptz not null default now(),
      reward_claimed_at  timestamptz,
      primary key (tournament_id, user_id)
    );
    create index if not exists tournament_entries_board_idx
      on tournament_entries (tournament_id, roi_pct desc, joined_at asc);
    create table if not exists tournament_clan_entries (
      tournament_id       integer not null references tournaments(id) on delete cascade,
      clan_tag            text not null,
      registered_by_user  bigint references players(user_id) on delete set null,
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
      on tournament_clan_entries (tournament_id, roi_pct desc, joined_at asc);
    create table if not exists tournament_clan_reward_claims (
      tournament_id integer not null references tournaments(id) on delete cascade,
      clan_tag      text not null,
      user_id       bigint not null references players(user_id) on delete cascade,
      claimed_at    timestamptz not null default now(),
      primary key (tournament_id, user_id)
    );
    alter table tournament_entries
      add column if not exists start_exchange_profit   double precision not null default 0,
      add column if not exists current_exchange_profit double precision not null default 0;
    alter table tournament_clan_entries
      add column if not exists member_baselines        jsonb not null default '{}'::jsonb,
      add column if not exists current_exchange_profit double precision not null default 0;
    create table if not exists account_links (
      user_id     bigint not null references players(user_id) on delete cascade,
      provider    text not null check (provider in ('telegram', 'google', 'email')),
      external_id text not null,
      label       text not null default '',
      created_at  timestamptz not null default now(),
      primary key (provider, external_id),
      unique (user_id, provider)
    );
    create index if not exists account_links_user_idx
      on account_links (user_id);
    alter table telegram_auth_links
      add column if not exists link_to_user_id bigint references players(user_id) on delete cascade;
    create table if not exists account_link_requests (
      code_hash    text primary key,
      user_id      bigint not null references players(user_id) on delete cascade,
      provider     text not null check (provider in ('google')),
      status       text not null default 'pending' check (status in ('pending', 'linked', 'conflict', 'consumed')),
      error_code   text not null default '',
      linked_label text not null default '',
      created_at   timestamptz not null default now(),
      expires_at   timestamptz not null
    );
    create index if not exists account_link_requests_user_idx
      on account_link_requests (user_id, expires_at desc);
  `);
  await db.exec(SCHEMA_INDEX);
  await db.exec(`create index if not exists players_clan_joined_idx on players (syndicate_tag, clan_joined_at asc) where syndicate_tag is not null;`);
}
