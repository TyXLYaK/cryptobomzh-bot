import { PGlite } from '@electric-sql/pglite';
import { resolve } from 'node:path';

// PGlite = настоящий Postgres, скомпилированный в WASM.
// Он работает прямо в процессе (без Docker) и хранит данные в папке на диске.
// В облачном Supabase этот же SQL-код пойдёт 1:1.
const DATA_DIR = process.env.PGLITE_DIR || resolve(import.meta.dir, '.data');

export const db = new PGlite(DATA_DIR);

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

const SCHEMA_INDEX = `
  create index if not exists players_season_idx
    on players (season_number, season_points desc);
  drop index if exists players_verified_season_idx;
  create index players_verified_season_idx
    on players (season_number, season_points desc, net_worth desc, updated_at asc)
    where is_banned = false and score_verified = true;
  create index if not exists players_syndicate_active_idx
    on players (syndicate_tag, updated_at desc)
    where syndicate_tag is not null and is_banned = false;
  create index if not exists dm_sender_id_idx
    on direct_messages (sender_user_id, id desc);
  create index if not exists dm_recipient_id_idx
    on direct_messages (recipient_user_id, id desc);
  create index if not exists chat_messages_global_id_idx
    on chat_messages (id desc)
    where channel = 'global';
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
`;

export async function initSchema(): Promise<void> {
  await db.exec(SCHEMA_PLAYERS);
  await db.exec(`alter table players add column if not exists score_verified boolean not null default false;`);
  await db.exec(`alter table players add column if not exists cheat_strikes integer not null default 0;`);
  await db.exec(`alter table players add column if not exists cheat_reason text;`);
  await db.exec(`alter table players add column if not exists is_banned boolean not null default false;`);
  await db.exec(`alter table players add column if not exists last_verified_at timestamptz;`);
  await db.exec(`alter table players add column if not exists referral_code text;`);
  await db.exec(`alter table players add column if not exists message_frame_id text not null default 'msg_default';`);
  await db.exec(`alter table players add column if not exists cosmetic_id text not null default 'cos_default';`);
  await db.exec(`alter table players add column if not exists daily_tournament_pnl double precision not null default 0;`);
  await db.exec(`alter table players add column if not exists clan_contrib_total integer not null default 0;`);
  await db.exec(`alter table players add column if not exists profile_hidden boolean not null default false;`);
  await db.exec(`alter table players add column if not exists trades_count integer not null default 0;`);
  await db.exec(`alter table players add column if not exists copy_profile jsonb not null default '{}'::jsonb;`);
  await db.exec(SCHEMA_SAVES);
  await db.exec(SCHEMA_STAR_PURCHASES);
  await db.exec(SCHEMA_CHAT_MESSAGES);
  await db.exec(`alter table chat_messages add column if not exists message_frame_id text not null default 'msg_default';`);
  await db.exec(SCHEMA_CLANS);
  await db.exec(`alter table clans add column if not exists role_labels jsonb not null default '{}'::jsonb;`);
  await db.exec(`alter table clans add column if not exists member_roles jsonb not null default '{}'::jsonb;`);
  await db.exec(SCHEMA_DIRECT_MESSAGES);
  await db.exec(`alter table direct_messages add column if not exists message_frame_id text not null default 'msg_default';`);
  await db.exec(SCHEMA_CLAN_INVITES);
  await db.exec(SCHEMA_INDEX);
}
