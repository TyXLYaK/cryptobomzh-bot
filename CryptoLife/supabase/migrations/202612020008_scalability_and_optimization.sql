-- Migration 0008: Scalability, index fixes, denormalized social metadata & atomic SQL RPCs
-- Fully idempotent: safe to re-run in Supabase SQL Editor.

-- 1. Denormalized lightweight social/trading metadata on public.players
--    Eliminates fetching 500x full saves.state JSONB blobs in /clans, /clan-roster, /copy-traders, /chat, /dm.
alter table public.players
  add column if not exists message_frame_id text not null default 'msg_default',
  add column if not exists daily_tournament_pnl double precision not null default 0,
  add column if not exists clan_contrib_total integer not null default 0,
  add column if not exists profile_hidden boolean not null default false,
  add column if not exists trades_count integer not null default 0,
  add column if not exists cosmetic_id text not null default 'cos_default',
  add column if not exists copy_profile jsonb not null default '{}'::jsonb;

-- One-time safe backfill from existing saves so live players immediately populate new columns
update public.players p
set
  message_frame_id = coalesce(nullif(s.state->>'equippedMessageFrameId', ''), p.message_frame_id, 'msg_default'),
  cosmetic_id = coalesce(nullif(s.state->>'equippedCosmeticId', ''), p.cosmetic_id, 'cos_default'),
  daily_tournament_pnl = case
    when (s.state->>'dailyTournamentPnl') ~ '^-?[0-9]+(\.[0-9]+)?$'
    then (s.state->>'dailyTournamentPnl')::double precision
    else p.daily_tournament_pnl
  end,
  clan_contrib_total = case
    when (s.state->>'clanContribTotal') ~ '^[0-9]+(\.[0-9]+)?$'
    then greatest(0, floor((s.state->>'clanContribTotal')::numeric)::integer)
    else p.clan_contrib_total
  end,
  profile_hidden = coalesce((s.state->>'profileHidden')::boolean, false),
  trades_count = case
    when (s.state->'stats'->>'tradesCount') ~ '^[0-9]+(\.[0-9]+)?$'
    then greatest(0, floor((s.state->'stats'->>'tradesCount')::numeric)::integer)
    else p.trades_count
  end
from public.saves s
where s.user_id = p.user_id;

-- 2. Fix silent bug from migration 0007 where players_verified_season_idx was skipped due to IF NOT EXISTS
drop index if exists public.players_verified_season_idx;
create index players_verified_season_idx
  on public.players (season_number, season_points desc, net_worth desc, updated_at asc)
  where is_banned = false and score_verified = true;

-- 3. Add missing hot indexes to eliminate Seq Scans on clans, DM threads, and global chat
create index if not exists players_syndicate_active_idx
  on public.players (syndicate_tag, updated_at desc)
  where syndicate_tag is not null and is_banned = false;

create index if not exists dm_sender_id_idx
  on public.direct_messages (sender_user_id, id desc);

create index if not exists dm_recipient_id_idx
  on public.direct_messages (recipient_user_id, id desc);

create index if not exists chat_messages_global_id_idx
  on public.chat_messages (id desc)
  where channel = 'global';

-- 4. Atomic SQL RPC: update/remove a member role in clans.member_roles without JSONB lost-update race
create or replace function public.atomic_update_clan_member_role(
  p_clan_tag text,
  p_target_user_id text,
  p_role text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_roles jsonb;
begin
  if p_role is null or btrim(p_role) = '' or p_role in ('member', 'rookie') then
    update public.clans
    set member_roles = coalesce(member_roles, '{}'::jsonb) - p_target_user_id
    where tag = upper(btrim(p_clan_tag))
    returning member_roles into v_roles;
  else
    update public.clans
    set member_roles = jsonb_set(
      coalesce(member_roles, '{}'::jsonb),
      array[p_target_user_id],
      to_jsonb(p_role),
      true
    )
    where tag = upper(btrim(p_clan_tag))
    returning member_roles into v_roles;
  end if;

  return coalesce(v_roles, '{}'::jsonb);
end;
$$;

-- 5. Atomic SQL RPC: idempotent Telegram Stars purchase + locked saves upsert in one transaction
create or replace function public.atomic_apply_star_save(
  p_user_id bigint,
  p_charge_id text,
  p_sku_id text,
  p_stars_amount integer,
  p_next_state jsonb,
  p_next_coins jsonb
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inserted integer := 0;
begin
  -- Serialize against concurrent saves writes for this player
  perform 1 from public.players where user_id = p_user_id for update;

  insert into public.star_purchases (charge_id, user_id, sku_id, stars_amount)
  values (p_charge_id, p_user_id, p_sku_id, p_stars_amount)
  on conflict (charge_id) do nothing;

  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then
    return false;
  end if;

  insert into public.saves (user_id, state, coins, updated_at)
  values (p_user_id, p_next_state, coalesce(p_next_coins, '[]'::jsonb), now())
  on conflict (user_id) do update
  set state = excluded.state,
      coins = excluded.coins,
      updated_at = now();

  return true;
end;
$$;

-- 6. Fast SQL RPC: get paginated DM threads using sender/recipient indexes (no 300-row JS scan)
create or replace function public.get_dm_threads(
  p_user_id bigint,
  p_limit integer default 40
)
returns table (
  peer_id bigint,
  last_msg_id bigint,
  last_text text,
  last_at timestamptz,
  last_from_self boolean,
  unread_count bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with user_msgs as (
    select
      id,
      recipient_user_id as peer_id,
      text,
      created_at,
      true as from_self,
      read_at
    from public.direct_messages
    where sender_user_id = p_user_id
    union all
    select
      id,
      sender_user_id as peer_id,
      text,
      created_at,
      false as from_self,
      read_at
    from public.direct_messages
    where recipient_user_id = p_user_id
  ),
  latest_per_peer as (
    select distinct on (peer_id)
      peer_id,
      id as last_msg_id,
      text as last_text,
      created_at as last_at,
      from_self as last_from_self
    from user_msgs
    order by peer_id, id desc
  ),
  unread_per_peer as (
    select
      sender_user_id as peer_id,
      count(*)::bigint as unread_count
    from public.direct_messages
    where recipient_user_id = p_user_id
      and read_at is null
    group by sender_user_id
  )
  select
    l.peer_id,
    l.last_msg_id,
    l.last_text,
    l.last_at,
    l.last_from_self,
    coalesce(u.unread_count, 0)::bigint as unread_count
  from latest_per_peer l
  left join unread_per_peer u on u.peer_id = l.peer_id
  order by l.last_msg_id desc
  limit greatest(1, least(coalesce(p_limit, 40), 100));
$$;

-- 7. Single-round-trip Pulse RPC: replaces 3-4 separate background polling calls when chat is closed
create or replace function public.get_pulse_badges(
  p_user_id bigint,
  p_clan_tag text default ''
)
returns table (
  unread_dm_count bigint,
  pending_invites_count bigint,
  latest_global_id bigint,
  latest_global_user_id bigint,
  latest_clan_id bigint,
  latest_clan_user_id bigint
)
language sql
stable
security definer
set search_path = public
as $$
  select
    (
      select count(*)::bigint
      from public.direct_messages
      where recipient_user_id = p_user_id and read_at is null
    ) as unread_dm_count,
    (
      select count(*)::bigint
      from public.clan_invites
      where invitee_user_id = p_user_id and status = 'pending'
    ) as pending_invites_count,
    (
      select id from public.chat_messages
      where channel = 'global'
      order by id desc limit 1
    ) as latest_global_id,
    (
      select user_id from public.chat_messages
      where channel = 'global'
      order by id desc limit 1
    ) as latest_global_user_id,
    case when coalesce(btrim(p_clan_tag), '') <> '' then (
      select id from public.chat_messages
      where channel = 'clan' and clan_tag = upper(btrim(p_clan_tag))
      order by id desc limit 1
    ) else null end as latest_clan_id,
    case when coalesce(btrim(p_clan_tag), '') <> '' then (
      select user_id from public.chat_messages
      where channel = 'clan' and clan_tag = upper(btrim(p_clan_tag))
      order by id desc limit 1
    ) else null end as latest_clan_user_id;
$$;

-- 8. Lock down all new RPC functions to service_role only (zero direct anon/authenticated access)
revoke all on function public.atomic_update_clan_member_role(text, text, text) from public, anon, authenticated;
grant execute on function public.atomic_update_clan_member_role(text, text, text) to service_role;

revoke all on function public.atomic_apply_star_save(bigint, text, text, integer, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.atomic_apply_star_save(bigint, text, text, integer, jsonb, jsonb) to service_role;

revoke all on function public.get_dm_threads(bigint, integer) from public, anon, authenticated;
grant execute on function public.get_dm_threads(bigint, integer) to service_role;

revoke all on function public.get_pulse_badges(bigint, text) from public, anon, authenticated;
grant execute on function public.get_pulse_badges(bigint, text) to service_role;
