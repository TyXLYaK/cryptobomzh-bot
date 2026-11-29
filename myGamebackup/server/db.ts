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

const SCHEMA_INDEX = `
  create index if not exists players_season_idx
    on players (season_number, season_points desc);
`;

export async function initSchema(): Promise<void> {
  await db.exec(SCHEMA_PLAYERS);
  await db.exec(`alter table players add column if not exists score_verified boolean not null default false;`);
  await db.exec(SCHEMA_SAVES);
  await db.exec(SCHEMA_INDEX);
}
