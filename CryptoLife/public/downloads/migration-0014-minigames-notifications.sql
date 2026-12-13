-- Migration 0014: Mini-Games career counters (Mafia & Battleship) and Telegram Bot notification preference.
-- Safe, idempotent, zero-downtime migration for Supabase Postgres & local PGlite.

alter table public.players
  add column if not exists tg_notifications_enabled boolean not null default true;

alter table public.players
  add column if not exists mafia_wins integer not null default 0;

alter table public.players
  add column if not exists mafia_games integer not null default 0;

alter table public.players
  add column if not exists battleship_wins integer not null default 0;

alter table public.players
  add column if not exists battleship_games integer not null default 0;
